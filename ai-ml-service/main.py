"""Inference on project-owned synthetic fixtures only."""
from contextlib import asynccontextmanager
from hmac import compare_digest
from os import getenv
from typing import Annotated, Literal

import joblib
import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sklearn.cluster import DBSCAN

from intelligence import NLP_PATH, classify_text, rank_hospitals
from training import FEATURES, HOSPITALS, MODEL_PATH, RESOURCES


@asynccontextmanager
async def lifespan(app):
    app.state.bundle = joblib.load(MODEL_PATH)
    app.state.intake = joblib.load(NLP_PATH)
    yield


app = FastAPI(title="LifeRoute synthetic ML service", version="1.0.0", lifespan=lifespan)


def require_service(authorization: Annotated[str | None, Header()] = None):
    token = getenv("ML_SERVICE_TOKEN")
    if not token or not compare_digest(authorization or "", "Bearer " + token):
        raise HTTPException(401, "Internal service authentication required")


class IntakeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=500)


class HospitalInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, max_length=50)
    active: bool
    eta: float | None
    updatedAt: int | None
    readiness: float | None
    capabilities: list[str] = Field(max_length=20)
    available: dict[str, int] = Field(max_length=30)


class RankInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    hospitals: list[HospitalInput] = Field(max_length=600)
    capability: str = Field(min_length=1, max_length=32)
    requirements: dict[str, Annotated[int, Field(ge=0, le=20)]] = Field(max_length=30)
    excluded: list[str] = Field(max_length=600)
    weights: dict[Literal["C", "R", "T", "H"], Annotated[float, Field(ge=0, le=1)]]
    now: int
    freshnessMs: int = Field(ge=60000, le=86400000)


@app.post("/v1/intake", dependencies=[Depends(require_service)])
def intake_report(payload: IntakeInput):
    return classify_text(app.state.intake, payload.text)


@app.post("/v1/rank", dependencies=[Depends(require_service)])
def ranking(payload: RankInput):
    if set(payload.weights) != {"C", "R", "T", "H"} or abs(sum(payload.weights.values()) - 1) > 1e-8:
        raise HTTPException(400, "Invalid ranking weights")
    return {"version": "prototype-weights-v2", "rows": rank_hospitals(payload)}


@app.get("/v1/nlp/evaluation", dependencies=[Depends(require_service)])
def text_evaluation():
    return app.state.intake["metrics"]


@app.get("/healthz")
def health():
    return {"ready": True, "version": app.state.bundle["version"], "dataset": "synthetic"}


@app.get("/v1/evaluation", dependencies=[Depends(require_service)])
def evaluation():
    bundle = app.state.bundle
    return {"version": bundle["version"], "dataset": "synthetic", "metrics": bundle["metrics"], "global_feature_importance": bundle["attribution"]}


@app.get("/v1/forecast/{hospital}", dependencies=[Depends(require_service)])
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


@app.get("/v1/clusters", dependencies=[Depends(require_service)])
def clusters():
    points = [[12, 18], [14, 19], [15, 17], [19, 20], [67, 72], [65, 71], [69, 74], [86, 14]]
    labels = DBSCAN(eps=7, min_samples=3).fit_predict(points)
    return {"dataset":"synthetic", "algorithm":"DBSCAN", "points":[{"x":x,"y":y,"cluster":int(label)} for (x,y),label in zip(points,labels)]}
