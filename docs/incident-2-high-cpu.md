# Postmortem 02 | Backend CPU saturation

**Date:** 12 December 2026 • controlled lab simulation • severity: warning  
**Owner:** Yeldhose Babu (lab operator). **Status:** resolved at final check; resource usage recovered and no active alerts returned.

## Summary and impact

A bounded, 300-second Python busy loop was launched inside the existing backend container. Kubernetes enforced its 500m CPU limit. CPU rose from approximately 0.0006 cores (0.6m) to 0.5 cores (500m), 100% of the container limit. Prometheus fired the high-CPU rule (threshold 350m for one minute using a two-minute average). The frontend and backend remained 1/1 Running with zero restarts. Latency/error-rate impact was not established; CPU saturation does not itself prove user-visible downtime.

## Timeline (IST, dated 12 Dec 2026)

| Time | Observation |
|---|---|
| ~16:53–16:54 | Normal CPU graph around 0.0006 core. |
| ~16:55 | Grafana first shows pronounced CPU increase. |
| ~16:56 | CPU graph exceeds 0.35 cores. |
| 16:57:09.773 (11:27:09.773 UTC) | Alertmanager starts `OpsPulseBackendHighCPU`. |
| 16:58:26 (11:28:26 UTC) | kubectl top shows backend 500m / 46Mi, both pods Running with zero restarts. |
| ~17:00 | Grafana shows CPU beginning to fall after the timed loop. |
| 17:00:52 (11:30:52 UTC) | kubectl top confirms backend 1m / 42Mi; both pods 1/1, no restarts. |

**Time-to-detection:** approximately 2 minutes 9 seconds from the first visible rise (~16:55) to alert start. For exact injection-to-alert latency, use `evidence/incident-2/start-time.txt` from the EC2 execution; exact start was not provided. The rule's 60-second hold plus scrape and rate windows explains detection lag. The historical saved response had state active; a later live Alertmanager API query returned an empty array, confirming neither incident was active at the final check. Exact clearing time was not captured.

## Diagnosis, mitigation and evidence limitations

- CPU saturation confirmed by the Grafana graph and independently by kubectl top.
- Root cause is the deliberate Python busy loop, not an asserted application defect.
- Mitigation was automatic termination after 300 seconds, followed by verified low CPU. No pod restart or Helm rollback was necessary.
- Loki query executed against the actual incident pod using the absolute time window 16:54–17:01 IST (11:24–11:31 UTC). It returned `status: success`, `result: []`, and zero log entries. The busy loop's exec stdout is not the app container's standard output collected by Promtail. No CPU-specific application logs were observed; metrics and alerts are the primary incident evidence. The empty result is retained, not presented as a captured error log.

See [reproduction steps](../tests/simulate-incidents.md).

## Five whys

1. Why was an alert generated? Backend CPU exceeded the configured 350m threshold for one minute.
2. Why did usage rise? The injected busy loop consumed CPU in the backend container.
3. Why did it plateau at 500m? The container's configured CPU limit throttled it.
4. Why did the stress affect the service's resources? The process shared the backend container's CPU cgroup rather than an isolated workload.
5. Why matters in production? Unbounded or inefficient CPU-intensive work can compete with serving requests. This was deliberately introduced in a capped lab; production should use bounded jobs, capacity planning and workload isolation.

## Corrective and preventive actions

| Action | Owner | Proposed deadline | Status |
|---|---|---|---|
| Stop stress workload (automatic 300 s timeout) and confirm normal CPU | Yeldhose (operator) | Incident day | Done |
| Verify live alert resolves and retain Loki query results | Yeldhose (operator) | Before submission | Done; query success, zero matching log entries |
| Add load-testing thresholds and latency/error-rate SLOs | Application owner | 19 Dec 2026 | Proposed |
| Evaluate horizontal autoscaling, replicas and isolated background work | Platform owner | 26 Dec 2026 | Proposed, outside single-VM PoC |

## Evidence

![CPU baseline and recovered pod](evidence/04-cpu-baseline.png)

![Backend CPU reaches 0.5 cores](evidence/05-cpu-peak.png)

![Sustained 0.5 core and beginning of recovery](evidence/06-cpu-fall.png)

![Alert start and recovered pod CPU](evidence/07-cpu-recovery.png)

![kubectl top at saturation](evidence/08-cpu-top.png)

![Final Alertmanager query showing no active alerts](evidence/17-alerts-cleared.png)

![Historical CPU-window Loki query response](evidence/18-cpu-window-loki.png)
