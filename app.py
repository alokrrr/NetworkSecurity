import sys
import os

import certifi
ca = certifi.where()

from dotenv import load_dotenv
load_dotenv()
mongo_db_url = os.getenv("MONGODB_URL_KEY") or os.getenv("MONGO_DB_URL")
import pymongo
from networksecurity.exception.exception import NetworkSecurityException
from networksecurity.logging.logger import logging
from networksecurity.pipeline.training_pipeline import TrainingPipeline

from fastapi.middleware.cors import CORSMiddleware
from fastapi import FastAPI, File, UploadFile, Request, HTTPException
from fastapi.staticfiles import StaticFiles
from uvicorn import run as app_run
from fastapi.responses import HTMLResponse, JSONResponse, Response
import pandas as pd
from collections import Counter

from networksecurity.utils.main_utils.utils import load_object

from networksecurity.utils.ml_utils.model.estimator import NetworkModel


client = pymongo.MongoClient(mongo_db_url, tlsCAFile=ca)

from networksecurity.constant.training_pipeline import DATA_INGESTION_COLLECTION_NAME
from networksecurity.constant.training_pipeline import DATA_INGESTION_DATABASE_NAME
from networksecurity.constant.training_pipeline import TARGET_COLUMN

database = client[DATA_INGESTION_DATABASE_NAME]
collection = database[DATA_INGESTION_COLLECTION_NAME]

app = FastAPI()
origins = ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from fastapi.templating import Jinja2Templates
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
templates = Jinja2Templates(directory=os.path.join(BASE_DIR, "templates"))
app.mount("/static", StaticFiles(directory=os.path.join(BASE_DIR, "static")), name="static")

@app.get("/", response_class=HTMLResponse, tags=["dashboard"])
async def index(request: Request):
    return templates.TemplateResponse(
        request=request,
        name="dashboard.html",
        context={
            "api_base_url": os.getenv("NETWORK_SECURITY_API_BASE_URL", "").rstrip("/"),
            "model_artifacts_ready": all(
                os.path.isfile(os.path.join(BASE_DIR, "final_model", filename))
                for filename in ("preprocessor.pkl", "model.pkl")
            ),
        },
    )

@app.get("/train")
async def train_route():
    try:
        train_pipeline=TrainingPipeline()
        train_pipeline.run_pipeline()
        return Response("Training is successful")
    except Exception as e:
        raise NetworkSecurityException(e,sys)
    
@app.post("/predict")
async def predict_route(request: Request,file: UploadFile = File(...)):
    try:
        try:
            df=pd.read_csv(file.file)
        except pd.errors.EmptyDataError as e:
            raise HTTPException(status_code=400, detail="The uploaded CSV is empty.") from e
        except pd.errors.ParserError as e:
            raise HTTPException(status_code=400, detail=f"Could not parse the uploaded CSV: {e}") from e
        if TARGET_COLUMN in df.columns:
            df=df.drop(columns=[TARGET_COLUMN])
        if "predicted_column" in df.columns:
            df=df.drop(columns=["predicted_column"])

        if df.empty:
            raise HTTPException(status_code=400, detail="The uploaded CSV contains no prediction rows.")

        preprocesor=load_object(os.path.join(BASE_DIR, "final_model", "preprocessor.pkl"))
        final_model=load_object(os.path.join(BASE_DIR, "final_model", "model.pkl"))
        expected_features = getattr(preprocesor, "feature_names_in_", None)
        if expected_features is not None:
            missing_features = [name for name in expected_features if name not in df.columns]
            if missing_features:
                raise HTTPException(
                    status_code=422,
                    detail={"message": "CSV is missing required model features.", "missing_features": missing_features},
                )
            df = df.loc[:, expected_features]
        network_model = NetworkModel(preprocessor=preprocesor,model=final_model)
        y_pred = network_model.predict(df)
        def class_key(value):
            value = value.item() if hasattr(value, "item") else value
            try:
                numeric_value = float(value)
                if numeric_value.is_integer():
                    return str(int(numeric_value))
            except (TypeError, ValueError):
                pass
            return str(value)

        class_counts = Counter(class_key(value) for value in y_pred)
        df['predicted_column'] = y_pred
        output_dir = os.path.join(BASE_DIR, "prediction_output")
        os.makedirs(output_dir, exist_ok=True)
        df.to_csv(os.path.join(output_dir, "output.csv"), index=False)
        if "application/json" in request.headers.get("accept", ""):
            return JSONResponse({
                "total_records": int(len(y_pred)),
                "class_counts": dict(class_counts),
                "predictions": [
                    value.item() if hasattr(value, "item") else value
                    for value in y_pred
                ],
            })
        table_html = df.to_html(classes='table table-striped')
        return templates.TemplateResponse(
            request=request,
            name="table.html",
            context={"table_html": table_html},
        )
        
    except Exception as e:
            if isinstance(e, HTTPException):
                raise
            raise NetworkSecurityException(e,sys)

    
if __name__=="__main__":
    app_run(app,host="0.0.0.0",port=8000)
