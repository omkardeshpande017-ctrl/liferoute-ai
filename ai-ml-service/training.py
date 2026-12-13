"""Generate fictional benchmark data, train, evaluate and persist a versioned model."""
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder

MODEL_VERSION = "synthetic-demand-rf-v1"
MODEL_PATH = Path(__file__).with_name("models") / (MODEL_VERSION + ".joblib")
HOSPITALS = ["citycare", "lifeline", "general", "riverside", "hillview", "lakeside", "orchard", "harbor", "summit", "cedar"]
RESOURCES = {
    "icu_bed": 4, "emergency_bed": 7, "oxygen_unit": 6,
    "ventilator": 2, "ed_visit": 13, "blood_unit": 4,
}
FEATURES = ["hospital", "resource", "weekday", "day", "prior_day", "prior_week", "rolling_week"]


def generate_dataset(days=105):
    rng = np.random.default_rng(73182)
    rows = []
    for offset, hospital in enumerate(HOSPITALS):
        for resource, base in RESOURCES.items():
            demand = []
            for day in range(days):
                weekend = int(day % 7 >= 5)
                spike = 3 if rng.random() < 0.12 else 0
                demand.append(max(0, round(base + offset % 4 + day / 42 + weekend * 2 + spike + rng.normal(0, 1.0))))
                if day >= 7:
                    rows.append({
                        "hospital": hospital, "resource": resource, "day": day,
                        "weekday": day % 7, "prior_day": demand[day - 1],
                        "prior_week": demand[day - 7], "rolling_week": float(np.mean(demand[day - 7:day])),
                        "requests": demand[day],
                    })
    return pd.DataFrame(rows)


def train(path=MODEL_PATH):
    data = generate_dataset()
    train_rows = data[data.day < 77]
    calibration = data[(data.day >= 77) & (data.day < 91)]
    test_rows = data[data.day >= 91]
    encoding = ColumnTransformer([("categories", OneHotEncoder(handle_unknown="ignore"), ["hospital", "resource"])], remainder="passthrough")
    model = make_pipeline(encoding, RandomForestRegressor(n_estimators=50, max_depth=9, min_samples_leaf=4, random_state=2027, n_jobs=1))
    model.fit(train_rows[FEATURES], train_rows.requests)
    metrics, bounds, future = {}, {}, {}
    for resource in RESOURCES:
        calibrated = calibration[calibration.resource == resource]
        tested = test_rows[test_rows.resource == resource]
        radius = float(np.quantile(np.abs(model.predict(calibrated[FEATURES]) - calibrated.requests), 0.90, method="higher"))
        bounds[resource] = radius
        predicted = model.predict(tested[FEATURES])
        absolute = np.abs(predicted - tested.requests.to_numpy())
        metrics[resource] = {
            "test_mae": round(mean_absolute_error(tested.requests, predicted), 3),
            "weekly_baseline_mae": round(mean_absolute_error(tested.requests, tested.prior_week), 3),
            "interval_coverage": round(float(np.mean(absolute <= radius)), 3),
            "test_examples": len(tested),
        }
        for hospital in HOSPITALS:
            series = data[(data.resource == resource) & (data.hospital == hospital)]
            last_day = int(series.day.iloc[-1]) + 1
            future[(hospital, resource)] = {
                "hospital": hospital, "resource": resource, "day": last_day,
                "weekday": last_day % 7, "prior_day": int(series.requests.iloc[-1]),
                "prior_week": int(series.requests.iloc[-7]), "rolling_week": float(series.requests.iloc[-7:].mean()),
            }
    columns = model.named_steps["columntransformer"].get_feature_names_out()
    attribution = sorted(zip(columns.tolist(), model.named_steps["randomforestregressor"].feature_importances_.tolist()), key=lambda pair: -pair[1])[:5]
    artifact = {"version": MODEL_VERSION, "model": model, "bounds": bounds, "future": future, "metrics": metrics, "attribution": attribution}
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, path, compress=3)
    return artifact


if __name__ == "__main__":
    result = train()
    for resource, metric in result["metrics"].items():
        print(resource, metric)
