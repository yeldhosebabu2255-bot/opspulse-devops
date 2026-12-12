# 15-minute live demo / brief presentation outline

1. **0:00–2:00 | Goal and architecture** — single VM, k3s, two app containers, monitoring and private access. State hardware deviation and no database/high availability.
2. **2:00–4:00 | Docker and Kubernetes** — show both Dockerfiles, Helm chart, pods, Services, Traefik Ingress, config/Secret references, probes and limits. Open actual OpsPulse UI and test API.
3. **4:00–6:00 | CI/CD** — present successful earlier workflow; verify the newest run and smoke-test log, hosted build and private EC2 deploy runner. Show SHA tag and deployed revision; never reveal credentials.
4. **6:00–9:00 | Observability** — show both dashboards with live data, Prometheus targets/rules, Loki query and Alertmanager. Explain metrics vs log data.
5. **9:00–12:00 | Incident response** — show evidence of deliberate CrashLoopBackOff and ~68 s alert start, explain Helm rollback and postmortem. Show recorded CPU peak (500m) and alert, recovery (1m). If demonstrating live failure, only on dedicated lab with rollback ready; recovery after demo is mandatory.
6. **12:00–14:00 | RCA and runbook** — summarize 5 whys and prioritized corrective actions, runbook commands and proof limits.
7. **14:00–15:00 | Security and handoff** — explain secrets, scoped RBAC, local forwarding, image scanning recommendation, Promtail EOL migration, non-HA limitation. Share repository and report through the approved submission method.

Before the demo: check VM/runner online, short-lived token not expired, correct local forwarding, current normal config, alert rules present, two dashboards display actual data, prior captured logs/evidence retained. Re-run the workflow only when authorized and no incident simulation is active. If the evaluator wants an alert live, choose the controlled crash and use the documented rollback immediately after evidence.
