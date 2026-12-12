# OpsPulse | DevOps hands-on evaluation

**Candidate:** Yeldhose Babu  
**Assessment:** 12 December 2026 · AWS Mumbai (single EC2 VM)  
**Estimated submission:** 13 December 2026, 19:00 IST (subject to reviewer access and final submission checks).

OpsPulse is a real two-container service observability demo. Nginx presents a browser dashboard and proxies four API routes to a Python Flask/Gunicorn backend. The UI shows actual API availability, measured latency and process uptime; it does not simulate telemetry. Kubernetes, Prometheus and Loki provide infrastructure-level evidence independently.

## Architecture

```mermaid
flowchart TB
    GH[Private GitHub repository] --> CI[GitHub-hosted runner: tests and Docker builds]
    CI --> REG[Docker Hub: commit SHA images]
    CI --> CD[EC2 self-hosted runner: Helm upgrade]
    subgraph EC2["Single Ubuntu EC2 VM • k3s"]
      CD --> K8S[k3s API • namespaced RBAC]
      T[Traefik ingress] --> F[frontend Service / Nginx :8080]
      F --> B[backend Service / Flask :5000]
      REG --> F
      REG --> B
      B -->|/metrics| P[Prometheus]
      N[Node Exporter / cAdvisor / kube-state-metrics] --> P
      B -->|stdout / stderr| PT[Promtail]
      PT --> L[Loki]
      P --> A[Alertmanager]
      P --> G[Grafana]
      L --> G
      A --> G
    end
    MAC[Reviewer / Mac via SSH tunnel] --> F
    MAC --> G
```

The setup is non-HA by design. The assessment VM had 2 vCPUs, 7.6 GiB usable memory and a 38 GiB root filesystem (33 GiB free at measurement). Compared to the suggested 4 vCPU specification, CPU and usable disk are lower; RAM is larger. Compact resource requests, limits and 48-hour monitoring retention reduce pressure. No database is needed for this stateless demonstration; database was optional. Ubuntu was used; confirm the exact release on the running VM with `cat /etc/os-release`.

## Files

- `app/`, `frontend/`: source and Dockerfiles
- `helm/opspulse/`: deployments, services, ingress, configuration, probe/resource settings, existing Secret reference
- `.github/workflows/ci-cd.yml`: hosted build + restricted self-hosted deploy
- `ci/deployer-rbac.yaml`, `scripts/`: deployment identity and registry Secret helpers
- `monitoring/`: pinned Helm values, direct Grafana provisioning, ServiceMonitor, rules, dashboard JSON, Loki/Promtail chart
- `tests/`: backend unit tests and incident reproduction
- `docs/`: postmortems, operational runbook, security/design notes, evidence screenshots

## Reproduce the environment

1. Provision Ubuntu on a single EC2 instance in an appropriate region. Restrict SSH (TCP 22) to authorized IP addresses. Do not open the Kubernetes API, Docker API, Grafana or Prometheus to the internet. Use encrypted EBS where available.
2. Install Docker, k3s, and Helm following their official Linux installation instructions: [Docker](https://docs.docker.com/engine/install/ubuntu/), [k3s](https://docs.k3s.io/quick-start), [Helm](https://helm.sh/docs/intro/install/). Record the exact installed versions. Use an amd64 Linux runner for the workflow.
3. Clone this private repository on the VM with authorized Git access. Ensure the VM can access GitHub, Docker Hub, and the required Helm repositories. From the repo root as root:

```bash
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
k3s kubectl get nodes
helm version
docker --version
helm lint ./helm/opspulse
```

4. Build and test locally if desired (do not commit credentials):

```bash
docker build -t docker.io/yeldhose/opspulse-backend:v1 ./app
docker build -t docker.io/yeldhose/opspulse-frontend:v1 ./frontend
# Authenticate privately and push if using these initial tags.
# Or use accessible pre-published v1 images.
helm upgrade --install opspulse ./helm/opspulse -n opspulse \
  --create-namespace --wait --timeout 5m
```

Use a read-only registry Secret if private images or pull authentication are required: follow [HELM-SETUP.md](HELM-SETUP.md). The chart supports `imagePullSecrets` by existing Secret name; never commit the Secret contents.

5. Set the Docker Hub push token in the GitHub Actions repository secret `DOCKERHUB_TOKEN`. Run `bash scripts/setup-ci-access.sh` as root, then register the Linux x64 self-hosted runner under the dedicated `opspulse-ci` account with label `opspulse-deploy`. Follow [CICD-SETUP.md](CICD-SETUP.md) for registration and running `./run.sh`. Refresh its short-lived namespace-scoped token before expiry. Push to main/release or manually dispatch the workflow; verify **both** jobs and API smoke test passed. Private repository only; deploy runner is not for untrusted pull requests.

6. Install monitoring and logging:

```bash
bash monitoring/install-metrics.sh
bash monitoring/install-logging.sh
kubectl get pods,svc -n monitoring
kubectl get prometheusrules,servicemonitors,alertmanager -n monitoring
```

The metrics installer creates the dashboard ConfigMap before the Helm release. Chart 96.2.1 uses direct Grafana file provisioning (one Grafana container). Alertmanager routes to local-demo, without external notification. Loki and Promtail use pinned 3.6.7 images. Read [MONITORING-SETUP.md](MONITORING-SETUP.md) for detailed access and diagnostics.

## Access endpoints safely

Run each port-forward in a separate EC2 terminal; leave open:

```bash
kubectl -n opspulse port-forward svc/frontend 8081:8080
kubectl -n monitoring port-forward svc/monitoring-grafana 3001:80
kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090
kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-alertmanager 9093:9093
```

From the reviewer's local machine (authorized SSH key only, replace placeholders):

```bash
ssh -i /path/to/authorized-key.pem -N \
  -L 8081:127.0.0.1:8081 -L 3001:127.0.0.1:3001 \
  -L 9090:127.0.0.1:9090 -L 9093:127.0.0.1:9093 ubuntu@PUBLIC_IP
```

| Endpoint | Local URL |
|---|---|
| Web app | http://localhost:8081 |
| Backend via frontend | http://localhost:8081/api/status |
| Grafana | http://localhost:3001 |
| Prometheus targets / alerts | http://localhost:9090/targets ; http://localhost:9090/alerts |
| Alertmanager | http://localhost:9093 |

Grafana admin credentials are in the namespaced `opspulse-grafana-admin` Kubernetes Secret; the authorized operator retrieves them privately. Never include them in screenshots or repository files. Dashboard folder: OpsPulse; import JSON from `monitoring/dashboards/` if needed. Prometheus UID = `prometheus`, Loki UID = `loki`. Backend metrics are internal only.

## Acceptance tests and incident simulations

See [tests/simulate-incidents.md](tests/simulate-incidents.md). Run only on the isolated assessment VM after checking the healthy baseline. Incident 1 uses bad startup config; incident 2 uses a timed CPU workload inside the capped backend container. Both were exercised on 12 December 2026. The reports distinguish direct observations from unverified details:

- [Incident 1 postmortem](docs/incident-1-crashloop.md)
- [Incident 2 postmortem](docs/incident-2-high-cpu.md)
- [Operations runbook](docs/runbook.md)
- [Security and design decisions](docs/security-design.md)
- [Final verification evidence](docs/final-verification.md)

## Teardown (only after reviewer approval / demo complete)

Keep the VM, repo and runner operational until the assessment is accepted; teardown stops the application and may destroy retained evidence. Export screenshots and alert/log evidence before removing monitoring.

```bash
helm uninstall opspulse -n opspulse
helm uninstall opspulse-logging -n monitoring
helm uninstall monitoring -n monitoring
# Inspect before any deletion:
kubectl get pvc -A
kubectl get namespaces
```

If the assessment namespaces are exclusively dedicated to this project and all retained data may be deleted, remove them only after approval: `kubectl delete namespace opspulse monitoring`. Stop/remove the GitHub runner via GitHub's generated removal instructions, revoke the push/pull tokens, delete the dedicated SSH access and remove temporary local forwards. Terminate EC2 and review EBS volumes, snapshots and public IP allocations in AWS only when authorized. Do not uninstall a shared k3s installation.

## Assumptions and acceptance status

- Private repo access and restricted SSH are required for a live demonstration. Provide reviewer access securely; no public monitoring ports.
- Both incidents have observed evidence and the final Alertmanager query returned no active alerts. Both dashboards show real metrics; the later sample-traffic P95 reading is approximately 4.7 ms. The CPU-window Loki query returned zero matching entries; exec stdout is not a Loki application log. The earlier CI run successfully completed both jobs (58 seconds); the final Helm revision 5 and all pods were healthy. The newest workflow completion and individual smoke-test log should still be checked before reviewer handoff.
- Promtail is used because the exercise requests it; it reached end of life on 2 March 2026. Production migration to Alloy, multiple nodes/replicas, TLS, external notification and stronger policies are future work.
- Do not advertise broader uptime, availability or account-level security than tested. No database, no HA and no external pager were required for this lab.

