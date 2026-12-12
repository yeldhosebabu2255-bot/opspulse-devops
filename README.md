# OpsPulse — Service Observatory

A two-container application for Yeldhose Babu's DevOps hands-on evaluation.
The web UI performs real HTTP probes, measures browser round-trip latency,
and displays the backend's process-level uptime, completed requests and version.
There are no pre-populated metrics. The chart starts empty and builds a history
of up to 40 probe cycles; failures appear as gaps/red markers.

## 1. Architecture

```text
Browser (Mac) -> Nginx frontend :8080 -> backend:5000 (Flask + Gunicorn)
                                           |                |
                                           |                +-> stdout/stderr -> Loki (later)
                                           +-> /metrics -> Prometheus (later)
                                                            |
                                                         Grafana (later)
```

For Kubernetes, create a ClusterIP backend Service named **backend**, port 5000,
in the same namespace as the frontend. Use a separate frontend Service at 8080
and a Traefik Ingress routing to that frontend. The backend is private.
The Nginx frontend uses that Service's DNS name to proxy four API routes.
No credentials are required by the sample app. If the assignment requires a
demonstration of a Kubernetes Secret, create a separate non-committed runtime
Secret and reference it in the Helm chart when we build the chart.

This ZIP is the **application stage**, not the complete assessment:
Helm charts, automated deployment, monitoring configuration, two live incident
simulations with evidence, RCA/runbooks, and final presentation remain to be done.

## 2. Upload to EC2 from your Mac

Download and keep the ZIP in Downloads. Open a **new Mac terminal** (not SSH).
Replace the example key path and IP with your actual existing key and EC2 public IP.
Use the SSH username that works on your instance (usually ubuntu).

```bash
scp -i ~/Downloads/devops-key.pem ~/Downloads/OpsPulse.zip ubuntu@PUBLIC_IP:/home/ubuntu/
```

In your **EC2 terminal**:

```bash
cd /home/ubuntu
unzip OpsPulse.zip
cd OpsPulse
ls -la
```

You should see app/, frontend/, tests/, and this README.
If the OpsPulse folder already exists, stop and avoid overwriting your work.

## 3. Build the two Docker images on EC2

These commands assume your EC2 terminal is root (otherwise prefix Docker
commands with sudo). Run them in the extracted OpsPulse directory.

```bash
docker build -t opspulse-backend:v1 ./app
docker build -t opspulse-frontend:v1 ./frontend
docker images | grep opspulse
```

The first Dockerfile installs Python packages and starts Gunicorn. The frontend
image serves the HTML/CSS/JS and forwards API requests to the backend. Both
images run their applications as non-root users. The frontend requires no
external CSS, fonts or JavaScript CDN.

## 4. Run and verify (Docker only)

Use an isolated test network so this doesn't change your running k3s workloads.

```bash
docker network create opspulse-net
docker run -d --name opspulse-backend --network opspulse-net --network-alias backend opspulse-backend:v1
docker run -d --name opspulse-frontend --network opspulse-net -p 127.0.0.1:8080:8080 opspulse-frontend:v1
docker ps
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS http://127.0.0.1:8080/api/status
curl -fsS http://127.0.0.1:8080/api/health
curl -fsS http://127.0.0.1:8080/api/ready
docker logs opspulse-backend
```

The `--network-alias backend` matches the DNS name in the Nginx configuration.
The frontend is deliberately bound to EC2's loopback interface, not the internet.
If any container exits, use `docker ps -a` and `docker logs CONTAINER_NAME`.
If port 8080 is busy, use a different host port (e.g. 8081) in the frontend
command and update your SSH tunnel accordingly.

## 5. Open the premium dashboard on your Mac

In a separate Mac terminal (replace the key and public IP):

```bash
ssh -i ~/Downloads/devops-key.pem -N -L 8080:127.0.0.1:8080 ubuntu@PUBLIC_IP
```

Leave that terminal open. Visit **http://localhost:8080** in your browser.
SSH port 22 must be allowed from your IP. You do not need to open ports 5000 or
8080 in the EC2 security group. Refresh, pause/resume, and the Run test request
button are functional. The dashboard updates every five seconds.

## 6. Understand the API and metrics

| Backend endpoint | Browser/proxy endpoint | Purpose |
|---|---|---|
| /health | /api/health | Liveness: is the Flask process serving? |
| /ready | /api/ready | Readiness: can it serve requests? No DB is used. |
| /api/status | /api/status | Actual process uptime, version, instance and completed request count |
| /api/ping | /api/ping | Send a real test request |
| /metrics | Internal only | Prometheus exposition format |

Metrics include `app_requests_total{endpoint,method,status}`,
`app_request_duration_seconds_bucket{endpoint,le}`,
`app_uptime_seconds`, and standard process metrics.
Backend liveness/readiness/metrics probes are excluded from the business
request counter. Status polling itself counts, so the dashboard is not a count
of human visitors. Values reset when the process restarts, and the count excludes
the in-flight status request. Browser latency includes the network and Nginx;
Prometheus duration measures time inside the Flask application.

The dashboard is not a replacement for Grafana, and it only observes this API,
not the entire cluster. The observation log is local to the browser session.
The backend emits JSON HTTP request records through Python logging.

## 7. Preview a failure and recovery (optional Docker smoke test)

Stopping the test backend demonstrates the UI reflects real failure. **This is
not a substitute for the required Kubernetes incident simulations and RCA.**

```bash
docker stop opspulse-backend
# Observe backend unavailable in your browser within about 10 seconds.
docker start opspulse-backend
# Observe recovery on the next successful probe.
# If Nginx retained an old backend IP, run: docker restart opspulse-frontend
```

A later Helm simulation can set `APP_MODE=broken` on the backend Deployment
to force startup to fail. Normal value is `normal`. Do not expose the simulation
as an HTTP endpoint. Capture real Kubernetes events, logs, timestamps and alerts,
then restore the normal configuration. High CPU simulation will be a separate
bounded workload or service stress test.

## 8. Kubernetes integration notes for the next stage

- backend container port: 5000; frontend: 8080.
- Backend probes: HTTP GET /health and /ready. Frontend probe: GET /healthz.
- Backend environment: APP_MODE=normal and APP_VERSION=1.0.0 (not secrets).
- Backend process runs with UID 10001; Nginx unprivileged image listens on 8080.
- Start with one backend replica for accurate process-level UI stats; for
  multiple replicas, use Prometheus aggregation for cluster-wide counters.
- Configure Prometheus ServiceMonitor or scrape configuration for backend:5000/metrics.
  Keep the metrics endpoint internal. Use stable label selectors and
  resource requests/limits on both Deployments.
- Keep Docker Hub credentials and any SSH keys out of the repository.

## 9. Local tests (optional)

On a machine with Python 3.12 and pip:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r app/requirements.txt
python3 -m unittest discover -s tests -v
```

Tests verify health/readiness, request counting, exported metrics and
startup failure. They do not require Docker.

## 10. Cleanup temporary Docker preview

When ready to deploy with Helm, remove **only our test containers/network**.
This will not delete k3s or your images.

```bash
docker rm -f opspulse-frontend opspulse-backend
docker network rm opspulse-net
```

Close the SSH tunnel using Ctrl+C. The application does not need an AWS
Load Balancer or public monitoring ports for the test.
