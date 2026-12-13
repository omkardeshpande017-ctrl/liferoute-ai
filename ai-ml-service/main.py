"""Inference on project-owned synthetic fixtures only."""
from contextlib import asynccontextmanager

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException
from sklearn.cluster import DBSCAN

from training import FEATURES, HOSPITALS, MODEL_PATH, RESOURCES


@asynccontextmanager
async def lifespan(app):
    app.state.bundle = joblib.load(MODEL_PATH)
    yield


app = FastAPI(title="LifeRoute synthetic ML service", version="1.0.0", lifespan=lifespan)


@app.get("/healthz")
def health():
    return {"ready": True, "version": app.state.bundle["version"], "dataset": "synthetic"}


@app.get("/v1/evaluation")
def evaluation():
    bundle = app.state.bundle
    return {"version": bundle["version"], "dataset": "synthetic", "metrics": bundle["metrics"], "global_feature_importance": bundle["attribution"]}


@app.get("/v1/forecast/{hospital}")
def forecast(hospital: str):
    if hospital not in HOSPITALS:
        raise HTTPException(404, "Unknown fictional hospital")
    bundle = app.state.bundle
    features = pd.DataFrame([bundle["future"][(hospital, resource)] for resource in RESOURCES], columns=FEATURES)
    predictions = bundle["model"].predict(features)
    return {
        "hospital": hospital, "version": bundle["version"], "dataset": "synthetic",
        "forecast": [{
            "resource": resource, "estimate": round(float(value), 1),
            "range": [round(max(0, float(value) - bundle["bounds"][resource]), 1), round(float(value) + bundle["bounds"][resource], 1)],
            **bundle["metrics"][resource],
        } for resource, value in zip(RESOURCES, predictions)],
    }


@app.get("/v1/clusters")
def clusters():
    points = [[12, 18], [14, 19], [15, 17], [19, 20], [67, 72], [65, 71], [69, 74], [86, 14]]
    labels = DBSCAN(eps=7, min_samples=3).fit_predict(points)
    return {"dataset":"synthetic", "algorithm":"DBSCAN", "points":[{"x":x,"y":y,"cluster":int(label)} for (x,y),label in zip(points,labels)]}
