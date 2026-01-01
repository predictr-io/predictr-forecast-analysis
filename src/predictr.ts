import axios, { AxiosInstance } from 'axios';
import * as core from '@actions/core';

export interface TableFilter {
  feature: string;
  operator: string;
  value: string;
}

export interface RegressorSource {
  table_name: string;
  date_column: string;
  schema_name?: string;
}

export interface EventDate {
  ds: string;
  duration: number;
}

export interface Event {
  event: string;
  schedule: EventDate[];
}

export interface ForecastConfig {
  name: string;
  connection_id: string;
  table_name: string;
  date_column: string;
  value_column: string;
  frequency: string;
  table_filter?: TableFilter[];
  schema_name?: string;
  regressors?: string[];
  regressors_future_data?: RegressorSource;
  seasonality?: string;
  holidays?: string;
  holiday_subdivision?: string;
  observed?: boolean;
  events?: Event[];
  validation_horizon?: number;
  validation_period?: number;
  validation_initial?: number;
}

export interface WorkflowConfig {
  name: string;
  enabled: boolean;
  tasks: WorkflowTask[];
}

export interface WorkflowTask {
  task: {
    task_type: string;
    analysis_id?: string;
    model_id?: string;
    target_table?: string;
    target_schema?: string;
    column_mapping?: Record<string, string>;
    periods?: number;
    include_history?: boolean;
    constants?: Record<string, string>;
  };
}

export interface AnalysisResult {
  analysis_id: string;
  name: string;
  [key: string]: unknown;
}

export interface ModelResult {
  model_id: string;
  new_model_id?: string;
  [key: string]: unknown;
}

export interface WorkflowResult {
  workflow_id: string;
  name: string;
  [key: string]: unknown;
}

export class PredictrClient {
  private client: AxiosInstance;
  private apiUrl: string;

  constructor(apiEndpoint: string, organisation: string, apiKey: string) {
    // Build full API URL from endpoint and organisation
    this.apiUrl = `https://${apiEndpoint}/${organisation}`;

    this.client = axios.create({
      headers: {
        'x-api-key': apiKey,
      },
    });

    // Add response interceptor to handle errors
    this.client.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response) {
          const message = `API request failed: ${error.response.status} ${error.response.statusText}`;
          core.error(message);
          if (error.response.data) {
            core.error(`Response data: ${JSON.stringify(error.response.data)}`);
          }
          throw new Error(message);
        }
        throw error;
      }
    );
  }

  async getAllAnalyses(): Promise<Map<string, string>> {
    const allAnalyses = new Map<string, string>();
    let pageToken: string | null = null;

    do {
      const params: Record<string, string> = pageToken ? { 'x-page-token': pageToken } : {};
      const response = await this.client.get<AnalysisResult[]>(
        `${this.apiUrl}/analysis/salesforecast`,
        { params }
      );

      for (const item of response.data) {
        allAnalyses.set(item.name, item.analysis_id);
      }

      pageToken = response.headers['x-next-page'] || null;
    } while (pageToken);

    return allAnalyses;
  }

  async createAnalysis(
    config: ForecastConfig,
    fitNow: boolean,
    modelBuildInfra: string
  ): Promise<AnalysisResult> {
    core.info(`Creating forecast analysis: ${config.name}`);

    const params = {
      fit_now: fitNow ? 'yes' : 'no',
      model_build_infra: modelBuildInfra,
    };

    const response = await this.client.post<AnalysisResult>(
      `${this.apiUrl}/analysis/salesforecast`,
      config,
      { params }
    );

    core.info(`Analysis created with ID: ${response.data.analysis_id}`);
    return response.data;
  }

  async fitModel(analysisId: string, modelBuildInfra: string): Promise<ModelResult> {
    core.info(`Fitting model for analysis: ${analysisId}`);

    const params = {
      model_build_infra: modelBuildInfra,
    };

    const response = await this.client.post<ModelResult>(
      `${this.apiUrl}/analysis/salesforecast/${analysisId}/fit`,
      {},
      { params }
    );

    const modelId = response.data.model_id || response.data.new_model_id;
    if (modelId) {
      core.info(`Model fitted with ID: ${modelId}`);
    }

    return response.data;
  }

  async getAllWorkflows(): Promise<Map<string, string>> {
    const allWorkflows = new Map<string, string>();
    let pageToken: string | null = null;

    do {
      const params: Record<string, string> = pageToken ? { 'x-page-token': pageToken } : {};
      const response = await this.client.get<WorkflowResult[]>(
        `${this.apiUrl}/workflow`,
        { params }
      );

      for (const item of response.data) {
        allWorkflows.set(item.name, item.workflow_id);
      }

      pageToken = response.headers['x-next-page'] || null;
    } while (pageToken);

    return allWorkflows;
  }

  async createWorkflow(config: WorkflowConfig): Promise<WorkflowResult> {
    core.info(`Creating workflow: ${config.name}`);

    const response = await this.client.post<WorkflowResult>(
      `${this.apiUrl}/workflow`,
      config
    );

    core.info(`Workflow created with ID: ${response.data.workflow_id}`);
    return response.data;
  }

  async runWorkflow(workflowId: string): Promise<void> {
    core.info(`Running workflow: ${workflowId}`);

    await this.client.post(`${this.apiUrl}/workflow/${workflowId}/run`);

    core.info('Workflow execution started');
  }
}

export function buildWorkflowConfig(
  analysisId: string,
  analysisName: string,
  modelId: string | undefined,
  enabled: boolean,
  periods: number,
  targetSchema: string | undefined,
  targetTable: string | undefined,
  includeHistory: boolean,
  constants: Record<string, string> | undefined,
  columnMapping: Record<string, string> | undefined
): WorkflowConfig {
  const tasks: WorkflowTask[] = [
    {
      task: {
        task_type: 'RefitModelForAnalysis',
        analysis_id: analysisId,
      },
    },
    {
      task: {
        task_type: 'SetModelForAnalysis',
        analysis_id: analysisId,
        model_id: '$.tasks[0].task.new_model_id',
      },
    },
  ];

  // Only add prediction task if target schema and table are provided
  if (targetSchema && targetTable) {
    tasks.push({
      task: {
        task_type: 'ForecastBatchPrediction',
        model_id: '$.tasks[0].task.new_model_id',
        target_table: targetTable,
        target_schema: targetSchema,
        column_mapping: columnMapping || {
          ds: 'FORECAST_AT',
          yhat: 'ESTIMATE',
          yhat_lower: 'ESTIMATE_LOWER',
          yhat_upper: 'ESTIMATE_UPPER',
        },
        periods,
        include_history: includeHistory,
        constants: constants || {},
      },
    });
  }

  return {
    name: analysisName,
    enabled,
    tasks,
  };
}
