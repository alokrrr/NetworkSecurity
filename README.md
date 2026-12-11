# Network Security Detection System

## Run the application

Install the packages listed in `requirement.txt`, then start the FastAPI application from the project root:

```powershell
python app.py
```

Open `http://127.0.0.1:8000/` for the CyberSentinel AI dashboard or `http://127.0.0.1:8000/docs` for the backend API documentation.

The dashboard uses the existing `GET /train` endpoint and uploads CSV files to `POST /predict`. Prediction CSVs must include the model's 30 feature columns; the optional `Result` target column is ignored. The model returns class labels without confidence scores. Prediction summaries in the dashboard are stored only in the current browser.

When serving the dashboard and API from different origins, set `NETWORK_SECURITY_API_BASE_URL` to the backend base URL in the server environment. Leave it unset when the dashboard and API share the same origin.