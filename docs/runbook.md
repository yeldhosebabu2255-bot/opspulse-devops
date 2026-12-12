# OpsPulse operational runbook

## Triage
1. Record UTC time and alert name/severity; verify the affected namespace and pod.
2. Check pods, events and app status: `kubectl get pods -n opspulse`, `kubectl get events -n opspulse --sort-by=.lastTimestamp`, `helm history opspulse -n opspulse`.
3. Inspect Grafana service/cluster dashboards, Prometheus targets and alerts; query Loki by namespace and container.
4. Preserve logs/screenshots before mitigation. Avoid credentials in evidence. Confirm actions are authorized.

| Symptom | Diagnose | Mitigate / verify |
|---|---|---|
| CrashLoopBackOff | Describe pod; `kubectl logs POD -n opspulse --previous`; inspect config and Helm history | Restore known-good configuration, `helm rollback opspulse REVISION -n opspulse --wait`; verify both ready and smoke test |
| High CPU | `kubectl top pods -n opspulse --containers`, Grafana rate and latency, Loki logs | Stop known stress workload; if production, reduce workload or evaluate replica scaling; check CPU returns below threshold and alert clears |
| Stuck or unready pod | Describe events, readiness probe failures, image pull events | Fix root cause; restart targeted deployment only if appropriate: `kubectl rollout restart deployment/opspulse-backend -n opspulse`, then rollout status |
| ImagePullBackOff | Inspect image tag, registry availability, referenced pull Secret type/name | Restore existing valid image tag/pull Secret; never print Secret data; confirm Ready |
| Application inaccessible | Verify Services/endpoints and ingress, port-forward sessions, API | Restore forwarding or service selector; verify curl /api/status |
| Grafana no data | Review datasource configuration/UID, Prometheus targets, pod readiness and Loki | Check direct provisioning ConfigMaps and rerun corrected Helm values if needed; verify real data |
| Alertmanager absent | Inspect CR conditions and operator logs | Validate receiver definitions and route references; correct values and reconcile |
| Node/VM failure | Check EC2 status, systemctl status k3s, disk memory | Restore VM/k3s if authorized; verify cluster/workloads. Single node has no automatic failover; do not claim HA. |

## Remediation commands
```bash
kubectl -n opspulse rollout status deploy/opspulse-backend --timeout=180s
kubectl -n opspulse rollout restart deploy/opspulse-backend
# Only when a known-good revision is confirmed:
helm rollback opspulse REVISION -n opspulse --wait --timeout 5m
# Scaling changes the declarative deployment; avoid during reproducing single-replica incidents.
helm upgrade opspulse ./helm/opspulse -n opspulse --reuse-values --set backend.replicas=2 --wait
```

In this PoC the backend metrics are process-level; use Prometheus aggregation rather than application individual counters when scaled. Review VM capacity before scaling. If availability requires node failover, migrate to a multi-node architecture with replicated storage and load balancing.

## Close incident
Verify pod readiness, API status/version, metrics returning to baseline, alert clearance, and relevant logs. Record detection, mitigation and recovery times. Assign corrective actions and prepare a blameless postmortem.
