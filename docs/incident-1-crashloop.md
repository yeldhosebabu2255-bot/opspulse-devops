# Postmortem 01 | Invalid startup configuration

**Date:** 12 December 2026 • controlled lab simulation • severity: critical  
**Owner:** Yeldhose Babu (lab operator). **Status:** resolved at final check; healthy backend and no active alerts observed.

## Summary and impact

A Helm upgrade deliberately set `backend.appMode=broken`. The sole backend replica failed at application startup because only `APP_MODE=normal` is accepted. Kubernetes restarted the container, entered CrashLoopBackOff, and the frontend pod remained running. Backend unavailability is directly supported by readiness/replica state; exact HTTP failure rate and downtime were not measured. The resulting critical alert was delivered to the local Alertmanager.

## Timeline (IST; UTC in parentheses)

| Time | Observation |
|---|---|
| 16:43:01.953 (11:13:01.953 UTC) | First recorded Loki startup error, `startup_configuration_invalid expected=normal`. |
| Within first 50 s of new pod | kubectl shows Error then CrashLoopBackOff, restart count 3, 0/1 ready. |
| 16:44:09.773 (11:14:09.773 UTC) | Alertmanager records `OpsPulseCrashLoopBackOff` start, severity critical. |
| 16:46:10 (11:16:10 UTC) | Sixth displayed Loki failure entry. |
| 16:49:09 (11:19:09 UTC) | Alertmanager payload updated; alert active. |
| 16:52:01 (11:22:01 UTC) | Helm history revision 4 records rollback to revision 2. Exact first-ready timestamp was not captured. |
| By 16:58:26 (11:28:26 UTC) | Recovered backend and original frontend both 1/1, zero restarts; backend is a new pod. |

**Detection latency:** 67.820 seconds from first logged application failure to recorded alert start (~68 seconds). This measures alert start, not human acknowledgement or notification dispatch. The Helm rollback recorded timestamp was about 9 minutes after the first error; this is not the precise service downtime or first-ready timestamp.

## Detection, diagnosis and recovery

- Prometheus observes kube-state-metrics container waiting reason over a two-minute range, lasting 30 seconds.
- Alertmanager delivered the critical alert to local-demo. The rule for zero available backend replicas was also configured; the displayed crash alert is the confirmed evidence.
- Loki query: `{namespace="opspulse",container="backend"} |= "startup_configuration_invalid"`.
- Recovery: inspect Helm history, roll back to known-good revision with `--wait`, verify pods and API.

See [reproduction steps](../tests/simulate-incidents.md).

## Five whys

1. Why could the backend not serve? Its only pod never became ready.
2. Why did the pod fail? The application exited during startup; Kubernetes repeatedly retried it.
3. Why did startup exit? APP_MODE was invalid; the application explicitly rejects non-normal values.
4. Why was the invalid value present? The controlled Helm override deliberately replaced the working ConfigMap and changed its checksum, forcing a replacement.
5. Why would this be a reliability risk outside the lab? A single replica with Recreate strategy has no healthy peer, and no pre-deploy validation gate prevented this configuration from entering the cluster. The exercise intentionally permits the override to test alerting.

## Corrective and preventive actions

| Action | Owner | Proposed deadline | Status |
|---|---|---|---|
| Restore known-good Helm release and verify pod readiness | Yeldhose (operator) | Incident day | Done; later healthy pods observed |
| Validate configuration schema/allowed values in production pipeline; maintain explicit test-only fault path | Application/CI owner | 19 Dec 2026 | Proposed |
| Introduce two replicas, rolling update and readiness gate for production | Platform owner | 26 Dec 2026 | Proposed, outside single-VM PoC |
| Review alert notification channels and record human acknowledgement time | SRE owner | 19 Dec 2026 | Proposed |

## Evidence

![Kubernetes crash and restart sequence](evidence/01-crash.png)

![Loki error logs and timestamps](evidence/02-loki-crash.png)

![Alertmanager critical alert](evidence/03-critical-alert.png)

![Later recovered backend and frontend](evidence/07-cpu-recovery.png)


![Helm history showing rollback and healthy final workloads](evidence/13-final-health.png)

![Final Alertmanager query showing no current alerts](evidence/17-alerts-cleared.png)
