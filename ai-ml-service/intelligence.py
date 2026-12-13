"""Synthetic text labeling and deterministic hospital ranking."""

from pathlib import Path

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix
from sklearn.pipeline import make_pipeline

NLP_VERSION = "synthetic-intake-tfidf-v1"
NLP_PATH = Path(__file__).with_name("models") / (NLP_VERSION + ".joblib")
# Phrases are authored independently for the two splits. Nothing is drawn from patient records.
PHRASES = {
    "cardiac": (["cardiac unit referral for chest pain", "pressure in chest cardiac transfer", "cardiac rhythm complaint monitored transfer", "heart related emergency requested cardiac service", "cardiology receiving team for chest discomfort"], ["chest pressure and planned cardiology transport", "cardiac department requested for heart complaint"]),
    "stroke": (["stroke team requested for facial droop", "sudden weakness stroke receiving unit", "slurred speech stroke referral", "neurology stroke center requested", "stroke pathway for one sided weakness"], ["stroke assessment requested after speech change", "new facial weakness neurological stroke unit"]),
    "trauma": (["trauma team required after fall", "trauma referral for severe impact injury", "blunt injury trauma receiving desk", "multiple trauma after building fall", "injury to torso trauma transport"], ["trauma center for fall injury", "blunt trauma transfer from work site"]),
    "road_accident": (["road collision after vehicle crash", "motorcycle accident on road", "traffic crash ambulance pickup", "car collision roadside pickup", "highway road accident transport"], ["vehicle struck at a road junction", "motorbike crash near highway"]),
    "respiratory": (["respiratory unit needed breathing difficulty", "shortness of breath respiratory transfer", "respiratory support requested oxygen", "difficulty breathing transport request", "breathing complaint respiratory assessment"], ["oxygen requested for shortness of breath", "respiratory referral for breathing distress"]),
    "burn": (["burn center referral thermal injury", "scald burn receiving team", "burn injury from hot liquid", "burns following fire exposure", "thermal burn care facility request"], ["hot water scald referred to burn unit", "fire burn receiving service requested"]),
    "pediatric": (["pediatric department requested for child", "child transfer to pediatric service", "children hospital pediatric team", "pediatric receiving unit for young child", "child case pediatric emergency desk"], ["pediatric team needed for child transport", "child referral to children hospital"]),
    "obstetric": (["obstetric emergency pregnancy referral", "maternity unit for pregnant patient", "obstetric service requested during labor", "pregnancy complication maternity team", "labor transfer to obstetric receiving"], ["maternity receiving desk for labor transport", "pregnancy transfer to obstetric service"]),
    "general": (["general medical ward review", "general medicine emergency transfer", "medical assessment requested without specialist", "general receiving desk for unwell person", "general medical transport for clinician review"], ["general medicine service requested", "medical evaluation at general hospital"]),
    "other": (["unspecified emergency unable to categorize", "category unclear request for manual review", "limited report no category information", "unclassified incident requires review", "unknown type awaiting more details"], ["unclear category awaiting details", "uncategorized request for human review"]),
}


def train_intake(path=NLP_PATH):
    train_text, train_labels, test_text, test_labels = [], [], [], []
    for label, (training, held_out) in PHRASES.items():
        train_text.extend(training)
        train_labels.extend([label] * len(training))
        test_text.extend(held_out)
        test_labels.extend([label] * len(held_out))
    assert not set(train_text) & set(test_text)
    pipeline = make_pipeline(TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True), LogisticRegression(C=10, max_iter=1000, random_state=2027))
    pipeline.fit(train_text, train_labels)
    predictions = pipeline.predict(test_text)
    labels = sorted(PHRASES)
    bundle = {"version": NLP_VERSION, "pipeline": pipeline, "metrics": {
        "training_examples": len(train_text), "test_examples": len(test_text),
        "scores": classification_report(test_labels, predictions, labels=labels, output_dict=True, zero_division=0),
        "labels": labels, "confusion_matrix": confusion_matrix(test_labels, predictions, labels=labels).tolist(),
    }}
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, path, compress=3)
    return bundle


def classify_text(bundle, text):
    pipeline = bundle["pipeline"]
    vectorizer = pipeline.named_steps["tfidfvectorizer"]
    matrix = vectorizer.transform([text])
    probabilities = pipeline.predict_proba([text])[0]
    best = int(np.argmax(probabilities))
    confidence = float(probabilities[best])
    terms = vectorizer.get_feature_names_out()
    features = sorted(zip(matrix.indices, matrix.data), key=lambda item: -item[1])
    category = str(pipeline.classes_[best]) if features and confidence >= 0.25 else None
    return {"version": bundle["version"], "category": category, "confidence": round(confidence, 3) if features else None,
            "terms": [str(terms[index]) for index, _ in features[:6]], "capabilityTags": [category] if category else []}


def rank_hospitals(request):
    required = {key: count for key, count in request.requirements.items() if count > 0}
    blocked = set(request.excluded)
    prepared = []
    for hospital in request.hospitals:
        reasons = []
        if not hospital.active:
            reasons.append("Emergency department inactive")
        age = request.now - hospital.updatedAt if hospital.updatedAt is not None else None
        if age is None or not 0 <= age <= request.freshnessMs:
            reasons.append("Stale or unknown capacity")
        if request.capability not in hospital.capabilities:
            reasons.append("Missing mandatory capability")
        if hospital.eta is None or not 0 <= hospital.eta <= 360:
            reasons.append("Unknown estimated travel time")
        for key, count in required.items():
            if hospital.available.get(key, -1) < count:
                reasons.append("Insufficient " + key)
        if hospital.id in blocked:
            reasons.append("Previous offer unsuccessful")
        prepared.append((hospital, reasons))
    estimates = [hospital.eta for hospital, reasons in prepared if not reasons]
    minimum = min(estimates, default=0)
    maximum = max(estimates, default=0)
    rows = []
    for hospital, reasons in prepared:
        score, factors = None, None
        if not reasons:
            resource = (sum(min(100, 50 * hospital.available[key] / count) for key, count in required.items()) / len(required)) if required else 100
            travel = 100 if maximum == minimum else 100 * (maximum - hospital.eta) / (maximum - minimum)
            factors = {"C": 100, "R": resource, "T": travel, "H": max(0, min(100, hospital.readiness or 0))}
            score = sum(factors[key] * request.weights[key] for key in ("C", "R", "T", "H"))
        rows.append({"id": hospital.id, "eligible": not reasons, "reasons": reasons, "score": score, "factors": factors})
    times = {hospital.id: hospital.eta if hospital.eta is not None else 999 for hospital, _ in prepared}
    return sorted(rows, key=lambda row: (not row["eligible"], -(row["score"] or 0), times[row["id"]], row["id"]))


if __name__ == "__main__":
    result = train_intake()
    print(NLP_VERSION, "held-out examples", result["metrics"]["test_examples"], "accuracy", result["metrics"]["scores"]["accuracy"])
