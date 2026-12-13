import unittest

from fastapi.testclient import TestClient

from main import app


class ModelContract(unittest.TestCase):
    def test_inference_evaluation_and_clusters(self):
        with TestClient(app) as client:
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
