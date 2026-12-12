# Evidence index

Images were captured by the candidate during the actual EC2/Grafana session. UTC timestamps are used in command output; Grafana browser displays IST. The Alertmanager crash screenshot was cropped only to exclude the EC2 console footer. No credentials or registration-token screenshots are included.

The monitoring pod screenshot precedes the Alertmanager route fix (Grafana is healthy; Alertmanager not yet ready); later active alert payloads prove Alertmanager delivery. The deployed Helm history proves release upgrade and pods ready, not the final CI smoke step. Additional actual evidence 12–18 records a successful earlier CI run, final workloads and rollback, Grafana dashboards, sample-request latency, cleared alerts and the empty incident-window Loki response. The newest workflow completion and smoke-test step are not independently evidenced.
