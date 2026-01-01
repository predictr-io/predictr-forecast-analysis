# Predictr Forecast Analysis

GitHub Action to create and manage forecast analyses in Predictr.io. This action provides an automated way to:
- Create forecast analyses for time series data
- Optionally fit models immediately
- Optionally create workflows for automated retraining and predictions
- Handle existing analyses gracefully (skip or fail based on configuration)

## Features

- **Idempotent operation**: Check if analysis already exists before creating
- **Flexible model fitting**: Choose to fit models immediately or defer
- **Workflow automation**: Optionally create workflows for automated retraining
- **Comprehensive validation**: Input validation with clear error messages
- **Pagination support**: Handles large numbers of existing analyses and workflows
- **Detailed logging**: Comprehensive feedback during execution

## Usage

### Basic Example

Create a simple forecast analysis:

```yaml
- name: Create Forecast Analysis
  uses: predictr-io/predictr-forecast-analysis@v0
  with:
    api-key: ${{ secrets.PREDICTR_API_KEY }}
    api-url: https://api.snapml.snaplabs.ai/caffenero
    analysis-name: daily-sales-forecast
    connection-id: 5013a7ff-1711-4bf6-9507-fd1a5f36ef33
    table-name: SALES_DATA
    date-column: DATE
    value-column: SALES_AMOUNT
    frequency: D
    schema-name: DW_ANALYTICS
```

### Advanced Example with Filters and Regressors

Create a forecast with table filters, regressors, and holidays:

```yaml
- name: Create Store Forecast with Weather
  uses: predictr-io/predictr-forecast-analysis@v0
  with:
    api-key: ${{ secrets.PREDICTR_API_KEY }}
    api-url: https://api.snapml.snaplabs.ai/caffenero
    analysis-name: store-844016-forecast-with-weather
    connection-id: 5013a7ff-1711-4bf6-9507-fd1a5f36ef33
    table-name: V_SALES_WEATHER_SNAPML_V2
    schema-name: DW_L08_ADVANCED_ANALYSIS
    date-column: TIME_VALID_LCL
    value-column: SALES_INCL_VAT
    frequency: D
    table-filter: '[{"feature": "STORE_CODE", "operator": "EQ", "value": "844016"}]'
    regressors: TEMPERATURE,PRECIPITATION,WIND_SPEED
    holidays: GB
    holiday-subdivision: ENG
    validation-horizon: 14
    validation-period: 14
    validation-initial: 90
```

### Example with Workflow Creation

Create an analysis with an automated workflow:

```yaml
- name: Create Forecast with Workflow
  uses: predictr-io/predictr-forecast-analysis@v0
  with:
    api-key: ${{ secrets.PREDICTR_API_KEY }}
    api-url: https://api.snapml.snaplabs.ai/caffenero
    analysis-name: automated-daily-forecast
    connection-id: 5013a7ff-1711-4bf6-9507-fd1a5f36ef33
    table-name: SALES_DATA
    date-column: DATE
    value-column: SALES
    frequency: D
    schema-name: DW_ANALYTICS

    # Workflow configuration
    create-workflow: true
    workflow-enabled: true
    forecast-periods: 30
    target-schema: DW_ANALYTICS
    target-table: FORECAST_PREDICTIONS
    include-history: true
    workflow-constants: '{"CONTEXT": "store123", "VERSION": "v1"}'
    column-mapping: |
      {
        "ds": "FORECAST_AT",
        "yhat": "ESTIMATE",
        "yhat_lower": "ESTIMATE_LOWER",
        "yhat_upper": "ESTIMATE_UPPER"
      }
```

### Example with Matrix Strategy

Create multiple forecasts in parallel:

```yaml
jobs:
  create-forecasts:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        store: [844016, 844017, 844018]
    steps:
      - name: Create Forecast for Store ${{ matrix.store }}
        uses: predictr-io/predictr-forecast-analysis@v0
        with:
          api-key: ${{ secrets.PREDICTR_API_KEY }}
          api-url: https://api.snapml.snaplabs.ai/caffenero
          analysis-name: store-${{ matrix.store }}-forecast
          connection-id: ${{ secrets.CONNECTION_ID }}
          table-name: SALES_DATA
          date-column: DATE
          value-column: SALES
          frequency: D
          table-filter: '[{"feature": "STORE_CODE", "operator": "EQ", "value": "${{ matrix.store }}"}]'
```

### Example Using Outputs

Use the action outputs in subsequent steps:

```yaml
- name: Create Forecast Analysis
  id: forecast
  uses: predictr-io/predictr-forecast-analysis@v0
  with:
    api-key: ${{ secrets.PREDICTR_API_KEY }}
    api-url: https://api.snapml.snaplabs.ai/caffenero
    analysis-name: my-forecast
    connection-id: ${{ secrets.CONNECTION_ID }}
    table-name: SALES_DATA
    date-column: DATE
    value-column: SALES
    frequency: D

- name: Use Analysis ID
  run: |
    echo "Analysis ID: ${{ steps.forecast.outputs.analysis-id }}"
    echo "Model ID: ${{ steps.forecast.outputs.model-id }}"
    echo "Analysis Exists: ${{ steps.forecast.outputs.analysis-exists }}"
```

## Inputs

### Required Inputs

| Input | Description |
|-------|-------------|
| `api-key` | Predictr.io API key for authentication |
| `api-url` | Predictr.io API base URL (e.g., `https://api.snapml.snaplabs.ai/caffenero`) |
| `analysis-name` | Unique name for the forecast analysis |
| `connection-id` | Database connection ID in Predictr.io |
| `table-name` | Name of the table containing time series data |
| `date-column` | Name of the date/timestamp column |
| `value-column` | Name of the value column to forecast |
| `frequency` | Time series frequency: `D` (daily) or `h` (hourly) |

### Optional Analysis Parameters

| Input | Description | Default |
|-------|-------------|---------|
| `schema-name` | Database schema name (if applicable) | - |
| `table-filter` | JSON array of filter conditions | - |
| `regressors` | Comma-separated list of regressor column names | - |
| `holidays` | Country code for holiday calendar (e.g., `GB`, `US`) | - |
| `holiday-subdivision` | Holiday subdivision/region (e.g., `ENG`, `CA`) | - |
| `validation-horizon` | Validation horizon in time periods | `14` |
| `validation-period` | Validation period in time periods | `14` |
| `validation-initial` | Initial validation period in time periods | `90` |

### Action Behavior Parameters

| Input | Description | Default |
|-------|-------------|---------|
| `fail-if-exists` | Fail if analysis with same name already exists | `false` |
| `fit-model` | Immediately fit a model for the analysis | `true` |
| `model-build-infra` | Model build infrastructure: `s` (small) or `l` (large) | `s` |
| `create-workflow` | Create a workflow for the analysis | `false` |

### Workflow Parameters

These parameters are only used when `create-workflow` is `true`:

| Input | Description | Default |
|-------|-------------|---------|
| `workflow-enabled` | Enable the workflow immediately | `false` |
| `forecast-periods` | Number of periods to forecast | `14` |
| `target-schema` | Target schema for forecast predictions | - |
| `target-table` | Target table for forecast predictions | - |
| `include-history` | Include historical data in predictions | `true` |
| `workflow-constants` | JSON object of constant values for predictions | - |
| `column-mapping` | JSON object mapping forecast columns to table columns | Default mapping |

### Table Filter Format

The `table-filter` input accepts a JSON array of filter objects:

```json
[
  {
    "feature": "STORE_CODE",
    "operator": "EQ",
    "value": "844016"
  },
  {
    "feature": "REGION",
    "operator": "IN",
    "value": ["NORTH", "SOUTH"]
  }
]
```

### Column Mapping Format

The `column-mapping` input maps forecast output columns to target table columns:

```json
{
  "ds": "FORECAST_AT",
  "yhat": "ESTIMATE",
  "yhat_lower": "ESTIMATE_LOWER",
  "yhat_upper": "ESTIMATE_UPPER"
}
```

Default mapping if not provided:
- `ds` → `FORECAST_AT`
- `yhat` → `ESTIMATE`
- `yhat_lower` → `ESTIMATE_LOWER`
- `yhat_upper` → `ESTIMATE_UPPER`

## Outputs

| Output | Description |
|--------|-------------|
| `analysis-id` | ID of the created or existing forecast analysis |
| `analysis-exists` | Whether the analysis already existed (`true`/`false`) |
| `model-id` | ID of the fitted model (if `fit-model` was `true`) |
| `workflow-id` | ID of the created workflow (if `create-workflow` was `true`) |

## Authentication

This action requires a Predictr.io API key. Store it as a GitHub secret:

1. Go to your repository settings
2. Navigate to Secrets → Actions
3. Create a new secret named `PREDICTR_API_KEY`
4. Use it in your workflow: `${{ secrets.PREDICTR_API_KEY }}`

## Behavior

### Existing Analyses

The action checks if an analysis with the specified name already exists:

- **If analysis exists and `fail-if-exists: false` (default)**:
  - Uses the existing analysis
  - Still fits a new model if `fit-model: true`
  - Skips workflow creation if workflow exists
  - Sets `analysis-exists` output to `true`

- **If analysis exists and `fail-if-exists: true`**:
  - Action fails with an error
  - No model fitting occurs
  - No workflow creation occurs

- **If analysis does not exist**:
  - Creates new analysis
  - Fits model if `fit-model: true`
  - Creates workflow if `create-workflow: true`
  - Sets `analysis-exists` output to `false`

### Model Fitting

When `fit-model: true` (default):
- Fits a new model for both new and existing analyses
- Uses `model-build-infra` parameter for infrastructure selection
- Returns the model ID in outputs
- Model fitting happens before workflow creation

When `fit-model: false`:
- No model fitting occurs
- Useful when you want to create the analysis structure only
- `model-id` output will not be set

### Workflow Creation

When `create-workflow: true`:
- Creates a workflow with the following tasks:
  1. Refit model for analysis
  2. Set the new model as active
  3. Generate batch predictions (if `target-schema` and `target-table` provided)

When `create-workflow: false` (default):
- No workflow is created
- Useful for manual model management

## Error Handling

The action provides detailed error messages for common issues:

- Invalid frequency values
- Invalid model build infrastructure values
- Malformed JSON in table-filter, workflow-constants, or column-mapping
- Missing required workflow parameters
- API authentication failures
- Network errors

## Examples

### CI/CD Pipeline Integration

```yaml
name: Daily Forecast Update

on:
  schedule:
    - cron: '0 2 * * *'  # Run daily at 2 AM
  workflow_dispatch:

jobs:
  update-forecasts:
    runs-on: ubuntu-latest
    steps:
      - name: Create/Update Forecast
        uses: predictr-io/predictr-forecast-analysis@v0
        with:
          api-key: ${{ secrets.PREDICTR_API_KEY }}
          api-url: ${{ secrets.PREDICTR_API_URL }}
          analysis-name: daily-sales-forecast
          connection-id: ${{ secrets.CONNECTION_ID }}
          table-name: SALES_DATA
          date-column: DATE
          value-column: SALES
          frequency: D
          fit-model: true
```

### Multi-Region Forecasting

```yaml
name: Multi-Region Forecasts

on:
  workflow_dispatch:

jobs:
  create-forecasts:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        region: [US, UK, EU, APAC]
        include:
          - region: US
            holidays: US
            subdivision: ""
          - region: UK
            holidays: GB
            subdivision: ENG
          - region: EU
            holidays: DE
            subdivision: ""
          - region: APAC
            holidays: AU
            subdivision: ""

    steps:
      - name: Create Forecast for ${{ matrix.region }}
        uses: predictr-io/predictr-forecast-analysis@v0
        with:
          api-key: ${{ secrets.PREDICTR_API_KEY }}
          api-url: ${{ secrets.PREDICTR_API_URL }}
          analysis-name: ${{ matrix.region }}-regional-forecast
          connection-id: ${{ secrets.CONNECTION_ID }}
          table-name: REGIONAL_SALES
          date-column: DATE
          value-column: SALES
          frequency: D
          table-filter: '[{"feature": "REGION", "operator": "EQ", "value": "${{ matrix.region }}"}]'
          holidays: ${{ matrix.holidays }}
          holiday-subdivision: ${{ matrix.subdivision }}
```

## License

MIT

## Contributing

Issues and pull requests are welcome at https://github.com/predictr-io/predictr-forecast-analysis
