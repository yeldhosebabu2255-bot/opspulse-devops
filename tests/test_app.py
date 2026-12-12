"""Run after installing app/requirements.txt: python3 -m unittest discover -s tests -v"""
import os
import pathlib
import subprocess
import sys
import unittest

APP_DIR = pathlib.Path(__file__).resolve().parents[1] / "app"
sys.path.insert(0, str(APP_DIR))
from app import app

class BackendTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_health_and_ready(self):
        self.assertEqual(self.client.get("/health").json, {"status": "healthy"})
        self.assertEqual(self.client.get("/ready").status_code, 200)

    def test_request_count_and_metrics(self):
        status = self.client.get("/api/status").json
        self.assertEqual(status["status"], "operational")
        self.assertGreaterEqual(status["uptime_seconds"], 0)
        self.assertEqual(self.client.get("/api/ping").json["status"], "ok")
        next_status = self.client.get("/api/status").json
        self.assertEqual(next_status["completed_requests"], status["completed_requests"] + 2)
        metrics = self.client.get("/metrics").get_data(as_text=True)
        self.assertIn('app_requests_total{endpoint="/api/ping",method="GET",status="200"}', metrics)
        self.assertIn("app_request_duration_seconds_bucket", metrics)
        self.assertIn("app_uptime_seconds", metrics)

    def test_bad_startup_config(self):
        result = subprocess.run([sys.executable, "-c", "import app"], cwd=APP_DIR,
                                env={**os.environ, "APP_MODE": "broken"},
                                capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Invalid APP_MODE", result.stderr)

if __name__ == "__main__":
    unittest.main()
