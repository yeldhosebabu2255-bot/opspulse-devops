# Controlled incident test runbook

Run only on the dedicated assessment cluster as the authorized operator. Do not test on production. Verify monitoring, a healthy API, and that no CI deployment is in progress. All commands assume the repo root and kubectl/Helm access.

## Incident 1: invalid startup config

Record UTC, healthy revision and pod status before starting.

```bash
mkdir -p evidence/incident-1
date -u | tee evidence/incident-1/start.txt
helm history opspulse -n opspulse | tee evidence/incident-1/helm-before.txt
kubectl get pods -n opspulse | tee evidence/incident-1/pods-before.txt
GOOD_REV=$(awk '/[[:space:]]deployed[[:space:]]/{print $1}' evidence/incident-1/helm-before.txt | tail -1)
echo "Known good revision: $GOOD_REV"
```

Only proceed if the revision is nonempty and both pods are Ready. Then:
```bash
helm upgrade opspulse ./helm/opspulse -n opspulse --reuse-values --set backend.appMode=broken
kubectl get pods -n opspulse -w
```
Stop the watch using Ctrl-C after CrashLoopBackOff appears. Capture screenshots and logs:
```bash
date -u | tee evidence/incident-1/failure-time.txt
kubectl get pods -n opspulse | tee evidence/incident-1/pods-failed.txt
kubectl logs deployment/opspulse-backend -n opspulse --previous | tee evidence/incident-1/crash-logs.txt
kubectl get --raw '/api/v1/namespaces/monitoring/services/http:monitoring-kube-prometheus-alertmanager:http-web/proxy/api/v2/alerts' | python3 -m json.tool | tee evidence/incident-1/alerts.json
```
In Grafana Explore > Loki > Code, use `{namespace="opspulse",container="backend"} |= "startup_configuration_invalid"`. Capture relevant logs. If alerts are pending, wait briefly and recheck; do not leave the application broken for longer than needed.

**Mitigate immediately:** rollback the known-good revision, verify both pods and the frontend API.
```bash
helm rollback opspulse "$GOOD_REV" -n opspulse --wait --timeout 5m
kubectl get pods -n opspulse | tee evidence/incident-1/pods-recovered.txt
date -u | tee evidence/incident-1/recovery-time.txt
```
Check `curl -fsS http://127.0.0.1:8081/api/status` (if frontend port-forward is running). Confirm alert clearance after the lookback window.

## Incident 2: high CPU

Verify normal backend and resource limit is 500m. Keep a second terminal available to collect evidence. Stress is bounded to five minutes within the existing backend container's CPU cgroup. No host-wide stress.

```bash
mkdir -p evidence/incident-2
kubectl top pods -n opspulse | tee evidence/incident-2/cpu-before.txt
date -u | tee evidence/incident-2/start-time.txt
kubectl exec -n opspulse deployment/opspulse-backend -c backend -- python -u -c '
import time
end = time.monotonic() + 300
print("CPU stress started")
while time.monotonic() < end:
    pass
print("CPU stress completed")
' | tee evidence/incident-2/stress-test.txt
```

During the test (separate terminal):
```bash
kubectl top pods -n opspulse --containers
kubectl get --raw '/api/v1/namespaces/monitoring/services/http:monitoring-kube-prometheus-alertmanager:http-web/proxy/api/v2/alerts' | python3 -m json.tool | tee evidence/incident-2/alerts.json
```

Capture the service dashboard CPU graph; after ~3 minutes check for OpsPulseBackendHighCPU. Generate a real application test request through the UI if possible and capture its genuine Loki log during the stress window. Do not claim exec output is a Loki log. After the five-minute workload exits, allow metrics windows to settle:

```bash
kubectl top pods -n opspulse | tee evidence/incident-2/cpu-after.txt
kubectl get pods -n opspulse | tee evidence/incident-2/pods-after.txt
date -u | tee evidence/incident-2/recovery-time.txt
kubectl get --raw '/api/v1/namespaces/monitoring/services/http:monitoring-kube-prometheus-alertmanager:http-web/proxy/api/v2/alerts' | python3 -m json.tool | tee evidence/incident-2/alerts-after.json
```

If the pod becomes unhealthy, stop the test and restore the known-good Helm release or restart only the affected deployment. The timed process terminates automatically; disconnecting an exec session is not a guaranteed immediate kill. Never rerun load unnecessarily for screenshots.

## Evidence retention
Save original timestamps and screenshots, record mitigation/recovery times, derive detection latency from actual records, and redact credentials before adding selected evidence to the repository. Raw evidence lives under runtime `evidence/`; curated evidence under `docs/evidence/`.
