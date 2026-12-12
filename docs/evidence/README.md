# Evidence index

Images were captured by the candidate during the actual EC2/Grafana session. UTC timestamps are used in command output; Grafana browser displays IST. The Alertmanager crash screenshot was cropped only to exclude the EC2 console footer. No credentials or registration-token screenshots are included.

The monitoring pod screenshot precedes the Alertmanager route fix (Grafana is healthy; Alertmanager not yet ready); later active alert payloads prove Alertmanager delivery. The deployed Helm history proves release upgrade and pods ready, not the final CI smoke step. Capture and add the latest successful workflow screenshot and full dashboards before submission.
