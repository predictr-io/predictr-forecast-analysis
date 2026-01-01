import * as core from '@actions/core';
import {
  PredictrClient,
  ForecastConfig,
  TableFilter,
  buildWorkflowConfig,
} from './predictr';

function parseJsonInput(input: string | undefined, name: string): unknown {
  if (!input || input.trim() === '') {
    return undefined;
  }

  try {
    return JSON.parse(input);
  } catch (error) {
    throw new Error(`Invalid JSON for ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function parseNumberInput(input: string, name: string, defaultValue?: number): number {
  if (!input || input.trim() === '') {
    if (defaultValue !== undefined) {
      return defaultValue;
    }
    throw new Error(`${name} is required`);
  }

  const value = parseInt(input, 10);
  if (isNaN(value)) {
    throw new Error(`Invalid number for ${name}: "${input}"`);
  }

  return value;
}

function parseBooleanInput(input: string): boolean {
  return input.toLowerCase() === 'true';
}

async function run(): Promise<void> {
  try {
    // Get required inputs
    const apiKey = core.getInput('api-key', { required: true });
    const apiUrl = core.getInput('api-url', { required: true });
    const analysisName = core.getInput('analysis-name', { required: true });
    const connectionId = core.getInput('connection-id', { required: true });
    const tableName = core.getInput('table-name', { required: true });
    const dateColumn = core.getInput('date-column', { required: true });
    const valueColumn = core.getInput('value-column', { required: true });
    const frequency = core.getInput('frequency', { required: true });

    // Get optional analysis parameters
    const schemaName = core.getInput('schema-name') || undefined;
    const tableFilterInput = core.getInput('table-filter') || undefined;
    const regressorsInput = core.getInput('regressors') || undefined;
    const holidays = core.getInput('holidays') || undefined;
    const holidaySubdivision = core.getInput('holiday-subdivision') || undefined;

    const validationHorizon = parseNumberInput(core.getInput('validation-horizon'), 'validation-horizon', 14);
    const validationPeriod = parseNumberInput(core.getInput('validation-period'), 'validation-period', 14);
    const validationInitial = parseNumberInput(core.getInput('validation-initial'), 'validation-initial', 90);

    // Get behavior parameters
    const failIfExists = parseBooleanInput(core.getInput('fail-if-exists') || 'false');
    const fitModel = parseBooleanInput(core.getInput('fit-model') || 'true');
    const modelBuildInfra = core.getInput('model-build-infra') || 's';
    const createWorkflow = parseBooleanInput(core.getInput('create-workflow') || 'false');

    // Get workflow parameters
    const workflowEnabled = parseBooleanInput(core.getInput('workflow-enabled') || 'false');
    const forecastPeriods = parseNumberInput(core.getInput('forecast-periods'), 'forecast-periods', 14);
    const targetSchema = core.getInput('target-schema') || undefined;
    const targetTable = core.getInput('target-table') || undefined;
    const includeHistory = parseBooleanInput(core.getInput('include-history') || 'true');
    const workflowConstantsInput = core.getInput('workflow-constants') || undefined;
    const columnMappingInput = core.getInput('column-mapping') || undefined;

    // Validate frequency
    if (frequency !== 'D' && frequency !== 'h') {
      throw new Error(`Invalid frequency: "${frequency}". Must be "D" (daily) or "h" (hourly)`);
    }

    // Validate model build infra
    if (modelBuildInfra !== 's' && modelBuildInfra !== 'l') {
      throw new Error(`Invalid model-build-infra: "${modelBuildInfra}". Must be "s" (small) or "l" (large)`);
    }

    // Parse JSON inputs
    const tableFilter = parseJsonInput(tableFilterInput, 'table-filter') as TableFilter[] | undefined;
    const workflowConstants = parseJsonInput(workflowConstantsInput, 'workflow-constants') as Record<string, string> | undefined;
    const columnMapping = parseJsonInput(columnMappingInput, 'column-mapping') as Record<string, string> | undefined;

    // Parse regressors (comma-separated string)
    const regressors = regressorsInput
      ? regressorsInput.split(',').map((r) => r.trim()).filter((r) => r !== '')
      : undefined;

    core.info('='.repeat(60));
    core.info('Predictr Forecast Analysis');
    core.info('='.repeat(60));
    core.info(`Analysis Name: ${analysisName}`);
    core.info(`API URL: ${apiUrl}`);
    core.info(`Table: ${schemaName ? `${schemaName}.` : ''}${tableName}`);
    core.info(`Date Column: ${dateColumn}`);
    core.info(`Value Column: ${valueColumn}`);
    core.info(`Frequency: ${frequency}`);
    core.info('');

    // Create Predictr client
    const client = new PredictrClient(apiUrl, apiKey);

    // Check if analysis already exists
    core.info('Checking for existing analysis...');
    const existingAnalyses = await client.getAllAnalyses();
    const existingAnalysisId = existingAnalyses.get(analysisName);

    let analysisId: string;
    let analysisExists = false;
    let modelId: string | undefined;

    if (existingAnalysisId) {
      analysisExists = true;
      analysisId = existingAnalysisId;

      core.info(`Analysis "${analysisName}" already exists (ID: ${analysisId})`);

      if (failIfExists) {
        throw new Error(`Analysis "${analysisName}" already exists and fail-if-exists is true`);
      }

      core.info('Proceeding with existing analysis...');
    } else {
      // Create new analysis
      core.info(`Creating new analysis "${analysisName}"...`);

      const forecastConfig: ForecastConfig = {
        name: analysisName,
        connection_id: connectionId,
        table_name: tableName,
        date_column: dateColumn,
        value_column: valueColumn,
        frequency,
        schema_name: schemaName,
        table_filter: tableFilter,
        regressors,
        holidays,
        holiday_subdivision: holidaySubdivision,
        validation_horizon: validationHorizon,
        validation_period: validationPeriod,
        validation_initial: validationInitial,
      };

      const analysis = await client.createAnalysis(forecastConfig, false, modelBuildInfra);
      analysisId = analysis.analysis_id;

      core.info(`Analysis created successfully (ID: ${analysisId})`);
    }

    // Fit model if requested (always fit for existing or new analyses)
    if (fitModel) {
      core.info('');
      core.info('Fitting model for analysis...');

      const modelResult = await client.fitModel(analysisId, modelBuildInfra);
      modelId = modelResult.model_id || modelResult.new_model_id;

      if (modelId) {
        core.info(`Model fitted successfully (ID: ${modelId})`);
      }
    }

    // Create workflow if requested
    let workflowId: string | undefined;
    if (createWorkflow) {
      core.info('');
      core.info('Creating workflow...');

      // Check if workflow already exists
      const existingWorkflows = await client.getAllWorkflows();
      const existingWorkflowId = existingWorkflows.get(analysisName);

      if (existingWorkflowId) {
        workflowId = existingWorkflowId;
        core.info(`Workflow "${analysisName}" already exists (ID: ${workflowId})`);
        core.info('Skipping workflow creation...');
      } else {
        // Validate workflow parameters
        if (!targetSchema || !targetTable) {
          core.warning('target-schema and target-table are required for workflow creation with prediction task');
          core.info('Creating workflow without prediction task...');
        }

        const workflowConfig = buildWorkflowConfig(
          analysisId,
          analysisName,
          modelId,
          workflowEnabled,
          forecastPeriods,
          targetSchema,
          targetTable,
          includeHistory,
          workflowConstants,
          columnMapping
        );

        const workflow = await client.createWorkflow(workflowConfig);
        workflowId = workflow.workflow_id;

        core.info(`Workflow created successfully (ID: ${workflowId})`);
        core.info(`Workflow enabled: ${workflowEnabled}`);
      }
    }

    // Set outputs
    core.setOutput('analysis-id', analysisId);
    core.setOutput('analysis-exists', analysisExists.toString());

    if (modelId) {
      core.setOutput('model-id', modelId);
    }

    if (workflowId) {
      core.setOutput('workflow-id', workflowId);
    }

    // Summary
    core.info('');
    core.info('='.repeat(60));
    core.info('Summary');
    core.info('='.repeat(60));
    core.info(`Analysis ID: ${analysisId}`);
    core.info(`Analysis Exists: ${analysisExists}`);
    if (modelId) {
      core.info(`Model ID: ${modelId}`);
    }
    if (workflowId) {
      core.info(`Workflow ID: ${workflowId}`);
    }
    core.info('='.repeat(60));
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    core.setFailed(errorMessage);
  }
}

run();
