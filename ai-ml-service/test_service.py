from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from main import app


class ModelContract(TestCase):
    def test_inference_evaluation_and_clusters(self):
        with patch.dict("os.environ", {"ML_SERVICE_TOKEN": "fictional-test-key"}), TestClient(app, headers={"Authorization": "Bearer fictional-test-key"}) as client:
            self.assertTrue(client.get("/healthz").json()["ready"])
            result = client.get("/v1/forecast/citycare").json()
            self.assertEqual(result["dataset"], "synthetic")
            self.assertEqual(len(result["forecast"]), 6)
            for item in result["forecast"]:
                self.assertLessEqual(item["range"][0], item["estimate"])
                self.assertLessEqual(item["estimate"], item["range"][1])
                self.assertEqual(item["test_examples"], 140)
            self.assertEqual(client.get("/v1/forecast/other").status_code, 404)
            self.assertEqual(len(client.get("/v1/evaluation").json()["metrics"]), 6)
            points = client.get("/v1/clusters").json()["points"]
            self.assertEqual(set(point["cluster"] for point in points), {-1, 0, 1})
            self.assertEqual(client.get("/v1/evaluation", headers={"Authorization": "Bearer wrong"}).status_code, 401)

    def test_synthetic_classifier_can_abstain_and_reports_evidence(self):
        with patch.dict("os.environ", {"ML_SERVICE_TOKEN": "fictional-test-key"}), TestClient(app, headers={"Authorization": "Bearer fictional-test-key"}) as client:
            known = client.post("/v1/intake", json={"text": "Stroke team requested for facial droop"}).json()
            self.assertEqual(known["category"], "stroke")
            self.assertTrue(known["terms"])
            unknown = client.post("/v1/intake", json={"text": "qzxtr unknownword"}).json()
            self.assertIsNone(unknown["category"])
            evaluation = client.get("/v1/nlp/evaluation").json()
            self.assertEqual(evaluation["test_examples"], 20)
            self.assertEqual(len(evaluation["confusion_matrix"]), 10)

    def test_python_rank_handles_ties_stale_stock_and_unavailable_requirements(self):
        with patch.dict("os.environ", {"ML_SERVICE_TOKEN": "fictional-test-key"}), TestClient(app, headers={"Authorization": "Bearer fictional-test-key"}) as client:
            base = {"active": True, "eta": 12, "updatedAt": 900000, "readiness": 90, "capabilities": ["cardiac"], "available": {"icu_bed": 2}}
            request = {
                "hospitals": [dict(base, id="z"), dict(base, id="a"), dict(base, id="stale", updatedAt=0), dict(base, id="unknown", available={})],
                "capability": "cardiac", "requirements": {"icu_bed": 1}, "excluded": [],
                "weights": {"C": .4, "R": .3, "T": .2, "H": .1}, "now": 900000, "freshnessMs": 300000,
            }
            response = client.post("/v1/rank", json=request)
            self.assertEqual(response.status_code, 200, response.text)
            rows = response.json()["rows"]
            self.assertEqual([row["id"] for row in rows[:2]], ["a", "z"])
            self.assertEqual(rows[0]["factors"]["T"], 100)
            self.assertFalse(rows[-1]["eligible"])
            self.assertEqual({row["reasons"][0] for row in rows[2:]}, {"Stale or unknown capacity", "Insufficient icu_bed"})
