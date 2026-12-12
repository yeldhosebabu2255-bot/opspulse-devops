"""OpsPulse backend. One Gunicorn worker keeps process metrics consistent."""
import json
import logging
import os
import socket
import threading
import time
from datetime import datetime, timezone

from flask import Flask, Response, g, jsonify, request
from prometheus_client import Counter, Histogram, Gauge, generate_latest, CONTENT_TYPE_LATEST

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("opspulse")
MODE = os.getenv("APP_MODE", "normal")
if MODE != "normal":
    logger.error("startup_configuration_invalid expected=normal")
    raise RuntimeError("Invalid APP_MODE: expected normal")

app = Flask(__name__)
VERSION = os.getenv("APP_VERSION", "1.0.0")
START = time.monotonic()
STARTED_AT = datetime.now(timezone.utc).isoformat()
INSTANCE = socket.gethostname()
LOCK = threading.Lock()
completed = 0
REQUESTS = Counter("app_requests_total", "Completed application HTTP requests", ["endpoint", "method", "status"])
DURATION = Histogram("app_request_duration_seconds", "Application request processing time", ["endpoint"])
UPTIME = Gauge("app_uptime_seconds", "Application process uptime in seconds")
UPTIME.set_function(lambda: time.monotonic() - START)
EXCLUDED = {"/health", "/ready", "/metrics"}

@app.before_request
def begin_request():
    g.started = time.perf_counter()

@app.after_request
def observe(response):
    global completed
    response.headers["Cache-Control"] = "no-store"
    if request.path not in EXCLUDED:
        endpoint = request.url_rule.rule if request.url_rule else "unknown"
        elapsed = time.perf_counter() - g.started
        REQUESTS.labels(endpoint=endpoint, method=request.method, status=str(response.status_code)).inc()
        DURATION.labels(endpoint=endpoint).observe(elapsed)
        with LOCK:
            completed += 1
        logger.info(json.dumps({
            "event": "http_request", "endpoint": endpoint,
            "method": request.method, "status": response.status_code,
            "duration_ms": round(elapsed * 1000, 2)
        }))
    return response

@app.get("/")
def home():
    return jsonify(service="OpsPulse API", version=VERSION)

@app.get("/health")
def health():
    return jsonify(status="healthy"), 200

@app.get("/ready")
def ready():
    return jsonify(status="ready"), 200

@app.get("/api/status")
def status():
    with LOCK:
        count = completed
    return jsonify(
        service="OpsPulse API", status="operational", version=VERSION,
        uptime_seconds=int(time.monotonic() - START),
        completed_requests=count, instance=INSTANCE,
        started_at=STARTED_AT, observed_at=datetime.now(timezone.utc).isoformat()
    )

@app.get("/api/ping")
def ping():
    return jsonify(status="ok", message="API request completed successfully")

@app.get("/metrics")
def metrics():
    return Response(generate_latest(), content_type=CONTENT_TYPE_LATEST)

logger.info("application_started version=%s", VERSION)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
