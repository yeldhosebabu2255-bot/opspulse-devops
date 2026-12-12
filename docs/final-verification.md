# Final verification | 12 December 2026

**Candidate:** Yeldhose Babu. This record reflects actual screenshots from the running EC2 deployment, not mock results.

| Check | Result |
|---|---|
| GitHub Actions | Earlier run, commit eb76106, successful: test/build/push 24s, Helm deploy 25s, total 58s. The latest documentation-triggered run was seen in progress; its final workflow outcome and individual smoke-test log were not supplied. |
| Final Helm release | Revision 5 deployed at 18:21:11 IST (12:51:11 UTC); revision 4 records rollback to 2 at 16:52:01 IST (11:22:01 UTC). |
| Pods | Both app pods 1/1 Running, all eight monitoring pods Running and ready, zero restarts in the final screenshot. |
| Cluster dashboard | CPU 8.06%, memory 37.4%, root disk 23.2%. |
| Service dashboard | Scrape up = 1, available backend replicas = 1, idle CPU 0.000640 cores, restart count 0. |
| Application sampling | After sample requests, P95 application processing time approximately 4.7 ms. This is a later sample, not latency during the CPU incident or an SLO. |
| Alertmanager | GET /api/v2/alerts returned an empty array after both incidents. |
| CPU-time Loki query | Success, empty result, zero returned entries; query actual pod for 16:54–17:01 IST. No incident-specific application logs were retrieved. |

## Evidence
![Successful earlier CI run](evidence/12-ci-success.png)
![Final deployed revision and ready workloads](evidence/13-final-health.png)
![Cluster Metrics dashboard](evidence/14-cluster-metrics.png)
![Service Health dashboard](evidence/15-service-health.png)
![P95 after sample requests](evidence/16-p95-latency.png)
![Alertmanager clearance](evidence/17-alerts-cleared.png)
![Loki query result](evidence/18-cpu-window-loki.png)

## Final handoff
Keep EC2 and the runner available for the evaluation; verify the newest Actions run, smoke test, exact versions and authorized reviewer access. The precise CPU injection timestamp was not supplied; time-to-detection from the chart is approximate. No repeat of either incident is needed for the recorded evidence. Grafana can use any free local forwarding port (3002 was used when 3001 was occupied).
