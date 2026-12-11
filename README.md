# Network Security Detection System

CyberSentinel AI is a phishing-website detection project with a machine-learning training pipeline and a FastAPI web dashboard. The dashboard uploads CSV records to the project's trained model and displays its returned class predictions.

## Features

- Train a phishing-detection classifier from MongoDB data or the bundled CSV fallback.
- Validate the dataset, check feature drift, impute missing values, and compare classifiers.
- Upload and preview CSV data in the CyberSentinel AI dashboard.
- Review predictions and export a CSV with the model's predicted class for each row.
- Explore the model's 30 input features and classification distribution.

The model returns class labels only. The API does not return confidence scores, attack subcategories, timestamps, or persistent prediction history. The dashboard stores prediction summaries in the current browser only.

## Requirements

- Python with the packages listed in [`requirement.txt`](requirement.txt)
- The trained model artifacts in `final_model/` to run predictions:
  - `final_model/preprocessor.pkl`
  - `final_model/model.pkl`

The repository includes these model artifacts. Retraining creates updated artifacts.

## Install

From the project root in PowerShell:

```powershell
cd D:\NETWORKSECURITY
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirement.txt
```

If you already use a Python or Conda environment with the requirements installed, you can skip creating and activating the virtual environment.

## Run the web application

Start the FastAPI application from the project root:

```powershell
python app.py
```

Uvicorn will report that it is listening on `0.0.0.0:8000`. This is the server bind address. Open the dashboard using a local browser URL:

- Dashboard: <http://127.0.0.1:8000/>
- Swagger API documentation: <http://127.0.0.1:8000/docs>
- OpenAPI schema: <http://127.0.0.1:8000/openapi.json>

Keep the terminal open while using the app. Press **Ctrl+C** in that terminal to stop the server. If port 8000 is already in use, stop the other server or choose a different port in `app.py`.

## API

### `GET /`

Serves the CyberSentinel AI dashboard.

### `GET /train`

Runs the training pipeline synchronously. Training can take several minutes. It ingests data, validates the schema and drift, transforms the data, trains and evaluates classifiers, then saves model artifacts. The dashboard's **Run training pipeline** button uses this endpoint.

### `POST /predict`

Accepts a multipart form upload with the field name `file` containing a CSV. The optional `Result` target column is ignored during prediction.

Example request in PowerShell:

```powershell
curl.exe -X POST "http://127.0.0.1:8000/predict" `
  -F "file=@Network_Data\phisingData.csv"
```

By default, the endpoint responds with an HTML results table. The dashboard requests JSON using the `Accept: application/json` header; that response contains the record count, class counts, and one predicted class per input row:

```json
{
  "total_records": 2,
  "class_counts": {
    "0": 1,
    "1": 1
  },
  "predictions": [0, 1]
}
```

The API also writes the latest prediction output to `prediction_output/output.csv`. The dashboard's **Export CSV** button downloads the uploaded records with a `predicted_column`.

## Prediction CSV format

The CSV header must include the model's 30 feature names exactly. Values should be numeric; empty values can be imputed by the preprocessing pipeline. `Result` is optional and is excluded from the model input.

```text
having_IP_Address,URL_Length,Shortining_Service,having_At_Symbol,double_slash_redirecting,Prefix_Suffix,having_Sub_Domain,SSLfinal_State,Domain_registeration_length,Favicon,port,HTTPS_token,Request_URL,URL_of_Anchor,Links_in_tags,SFH,Submitting_to_email,Abnormal_URL,Redirect,on_mouseover,RightClick,popUpWidnow,Iframe,age_of_domain,DNSRecord,web_traffic,Page_Rank,Google_Index,Links_pointing_to_page,Statistical_report
```

The training pipeline maps the dataset's original `Result` value `-1` to class `0`; class `1` remains `1`. For the bundled phishing dataset, the dashboard labels class `0` as phishing/malicious and class `1` as legitimate/normal. Raw class IDs are included in the exported predictions.

The bundled dataset is [`Network_Data/phisingData.csv`](Network_Data/phisingData.csv).

## Data and training pipeline

1. **Ingestion** — reads the configured MongoDB collection. If MongoDB ingestion fails, it falls back to `Network_Data/phisingData.csv`.
2. **Validation** — checks the required columns and writes a Kolmogorov–Smirnov drift report.
3. **Transformation** — imputes missing feature values with a KNN imputer and saves transformed arrays.
4. **Training** — compares Random Forest, Decision Tree, Gradient Boosting, Logistic Regression, and AdaBoost classifiers.
5. **Artifacts** — saves the preprocessor and model under `final_model/` and run artifacts under `Artifacts/`.

To run the pipeline without starting the web server:

```powershell
python main.py
```

MongoDB configuration is read from the `MONGO_DB_URL` environment variable. Do not commit credentials or `.env` files. MLflow tracking is optional and can be configured with `MLFLOW_TRACKING_URI`; prediction and local training do not require it.

## Project layout

```text
app.py                         FastAPI application and routes
main.py                        Direct training-pipeline entry point
networksecurity/components/    Ingestion, validation, transformation, training
networksecurity/pipeline/      Pipeline orchestration
networksecurity/entity/        Pipeline configurations and artifacts
networksecurity/utils/         Model, metrics, and serialization helpers
data_schema/schema.yaml        Expected training dataset columns
Network_Data/phisingData.csv   Bundled phishing dataset
final_model/                   Trained model and preprocessor
templates/                     Dashboard and HTML prediction templates
static/                        Dashboard styles and browser-side API client
```

## Configuration

The dashboard and API are served by the same FastAPI application by default, so no API URL setting is needed. If the dashboard is served separately, set `NETWORK_SECURITY_API_BASE_URL` in the server environment to the API's base URL, for example:

```powershell
$env:NETWORK_SECURITY_API_BASE_URL = "http://127.0.0.1:8000"
```

## Troubleshooting

- **Page does not load:** use `http://127.0.0.1:8000/` (not `http://0.0.0.0:8000/`) and confirm the server terminal is still running.
- **Port already in use:** stop the other server with **Ctrl+C** or change the port in `app.py`.
- **CSV schema error:** check that every required feature header is present and spelled exactly as listed above.
- **MongoDB connection problem during training:** the pipeline attempts to use the bundled CSV as a fallback.
- **Prediction artifacts missing:** ensure both model files exist under `final_model/` or run the training pipeline.
