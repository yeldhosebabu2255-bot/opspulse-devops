# OpsPulse observability

Assessment VM observed: 2 vCPUs, 7.6 GiB RAM usable (6 GiB available),
38 GiB root filesystem (33 GiB free). The PDF recommends 4 vCPUs; disclose the
2-vCPU deviation and explain that resource limits and reduced retention keep
the lab manageable. Verify actual available resources again before installation.
Neither monitoring service is exposed publicly. All services in monitoring
are ClusterIP or internal headless Services.

## 1. Metrics stack

Run as root from the existing /home/ubuntu/OpsPulse project:

```bash
bash monitoring/install-metrics.sh
```

The script adds the official community Helm repository and installs pinned
kube-prometheus-stack chart 96.2.1 (requires Kubernetes 1.25+). It creates
a randomly generated Grafana admin password in a Kubernetes Secret (not in
the repository). The script installs Prometheus, Grafana, Alertmanager, kube-state-metrics,
node-exporter and the operator. It enables kubelet cAdvisor, sets short retention,
disables built-in rules and unused control-plane exporters for k3s, and
adds our application ServiceMonitor, alerting/recording rules and two dashboards.

```bash
kubectl get pods,svc,pvc -n monitoring
kubectl get servicemonitor,prometheusrule -n monitoring
```

Allow several minutes for workloads to be ready. If the VM is resource
constrained, stop only the two older Docker-preview containers (not k3s):
`docker stop opspulse-frontend opspulse-backend`. They are not the Kubernetes application.

## 2. Logging stack

```bash
bash monitoring/install-logging.sh
```

This installs a small custom Helm chart (one Loki instance, local-path PVC,
one Promtail DaemonSet for the single node). It uses pinned Loki/Promtail 3.6.7
images, configured for TSDB/filesystem storage and 48h retention. Promtail
reads the CRI pod log files and tails only the opspulse namespace. In-cluster
access uses a namespaced ServiceAccount, Role and RoleBinding. Host log
access is unavoidable for Promtail in this lab, but mounted read-only; the
positions file is persisted. Loki has no internal auth and must not be exposed
publicly. A NetworkPolicy restricts its ingestion/query port to monitoring
namespace pods. This is a lab architecture, not production HA.

Promtail reached EOL on 2026-03-02. It is used only because the evaluation
explicitly requests it; recommend Grafana Alloy for production migration.
See https://grafana.com/docs/loki/latest/send-data/promtail/.
The old agent is unsupported; record this risk/deviation in security notes.

## 3. Grafana access

In a dedicated EC2 terminal:
```bash
kubectl -n monitoring port-forward svc/monitoring-grafana 3000:80
```

In a Mac terminal:
```bash
cd ~/Downloads
ssh -i YOUR_KEY.pem -N -L 3000:127.0.0.1:3000 ubuntu@PUBLIC_IP
```

Open http://localhost:3000. Keep the two terminals open. Username: admin.
Retrieve the generated password from a separate EC2 terminal **privately**:
```bash
kubectl -n monitoring get secret opspulse-grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d; echo
```
Do not screenshot or share the password. The dashboards and data sources are provisioned directly through grafana-fix.yaml and the opspulse-dashboards ConfigMap. The sidecar containers were disabled after repeated crashes; the Alertmanager route list was also corrected to remove a reference to an unconfigured receiver. Open Dashboards and select OpsPulse | Service health and
OpsPulse | Cluster metrics. For manual import, Dashboards > New > Import,
upload each JSON in monitoring/dashboards and use Prometheus UID prometheus
and Loki UID loki. For assignment evidence, export the dashboards as JSON
using Grafana's dashboard export and capture screenshots with actual data.
Their JSON definitions are already committed-ready, not fabricated evidence.

## 4. Prometheus and Alertmanager access

On EC2 (two separate terminals):
```bash
kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090
kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-alertmanager 9093:9093
```

On the Mac (one extra terminal):
```bash
ssh -i ~/Downloads/YOUR_KEY.pem -N -L 9090:127.0.0.1:9090 -L 9093:127.0.0.1:9093 ubuntu@PUBLIC_IP
```

Browse http://localhost:9090/targets and http://localhost:9090/alerts.
Use http://localhost:9093 to see active alerts received by Alertmanager.
No email/Slack receiver is configured; the local Alertmanager UI is evidence
of alert delivery. Never publicly expose Prometheus or Alertmanager.

In Prometheus query these expressions (allow 2–5 minutes after install):
- `up{namespace="opspulse",service="backend"}`
- `app_uptime_seconds{namespace="opspulse"}`
- `kube_pod_container_status_restarts_total{namespace="opspulse"}`
- `container_cpu_usage_seconds_total{namespace="opspulse",container="backend"}`

Click Run in your OpsPulse web UI or refresh it several times to generate
application request metrics. The ServiceMonitor is the application's scrape
configuration. The two recording rules precompute request rate and CPU cores.

## 5. Loki verification

Grafana > Explore > select Loki > use:
```logql
{namespace="opspulse",container="backend"}
```
Generate a request through the existing dashboard. Select a recent time
window (e.g. last 15 minutes) and run the query. The backend's actual request
logs should be visible. The service dashboard also displays these logs.
If missing, inspect:
```bash
kubectl -n monitoring logs deployment/loki --tail=60
kubectl -n monitoring logs daemonset/opspulse-promtail --tail=60
kubectl -n opspulse logs deployment/opspulse-backend --tail=20
```

## 6. Alert rules and later failure simulations

OpsPulseCrashLoopBackOff: detects a waiting CrashLoopBackOff within two minutes,
and fires after 30 seconds; after recovery the historical window may take
two minutes to clear. OpsPulseBackendUnavailable: detects zero available
backend replicas for 30 seconds. OpsPulseBackendHighCPU: detects backend
CPU over 350m (70% of the 500m limit) for one minute, using a two-minute
average from cAdvisor. Simulate failures only after all monitoring targets
and log queries work. See tests/simulate-incidents.md and docs/ for reproduction and observed evidence.

## Sources

- https://github.com/prometheus-community/helm-charts/tree/main/charts/kube-prometheus-stack
- https://grafana.com/docs/loki/latest/configure/examples/configuration-examples/
- https://grafana.com/docs/loki/latest/operations/storage/retention/
- https://grafana.com/docs/loki/latest/send-data/promtail/

All YAML and JSON configuration is reviewed and rendered locally using Helm.
The running cluster and actual metrics/log evidence must be verified on EC2.
