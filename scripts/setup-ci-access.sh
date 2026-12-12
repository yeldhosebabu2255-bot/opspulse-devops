#!/usr/bin/env bash
# Run as root on this EC2 VM. Can also refresh the short-lived runner token.
set -euo pipefail
if [[ "$EUID" != 0 ]]; then
  echo "Run as root on the EC2 VM." >&2
  exit 1
fi
cd "$(dirname "$0")/.."
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
kubectl get namespace opspulse >/dev/null
kubectl apply -f ci/deployer-rbac.yaml
if ! id opspulse-ci >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash opspulse-ci
fi
runner_home="$(getent passwd opspulse-ci | cut -d: -f6)"
runner_group="$(id -gn opspulse-ci)"
install -d -m 0700 -o opspulse-ci -g "$runner_group" "$runner_home/.kube"

ca="$(kubectl config view --raw --flatten --minify -o jsonpath='{.clusters[0].cluster.certificate-authority-data}')"
server="$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')"
if [[ -z "$ca" || -z "$server" ]]; then echo "Cannot obtain cluster CA or address" >&2; exit 1; fi
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
chmod 600 "$tmp"
# Request enough time for the assessment. The API server decides actual expiry.
# Only a namespaced service account token is sent via stdin to create the config.
k3s kubectl -n opspulse create token opspulse-deployer --duration=48h | python3 -c '
import base64, datetime, json, sys
token=sys.stdin.read().strip()
if not token: sys.exit("No service account token")
server, ca=sys.argv[1:]
cfg={"apiVersion":"v1","kind":"Config","clusters":[{"name":"k3s","cluster":{"server":server,"certificate-authority-data":ca}}],"users":[{"name":"opspulse-deployer","user":{"token":token}}],"contexts":[{"name":"opspulse","context":{"cluster":"k3s","user":"opspulse-deployer","namespace":"opspulse"}}],"current-context":"opspulse"}
print(json.dumps(cfg))
try:
    payload=token.split(".")[1]
    claims=json.loads(base64.urlsafe_b64decode(payload+"="*(-len(payload)%4)))
    expiry=datetime.datetime.fromtimestamp(claims["exp"],datetime.timezone.utc)
    print("Runner token expires (UTC):",expiry.isoformat(),file=sys.stderr)
except Exception:
    print("Token expiry could not be decoded; refresh before the demo if necessary.",file=sys.stderr)
' "$server" "$ca" > "$tmp"
install -m 0600 -o opspulse-ci -g "$runner_group" "$tmp" "$runner_home/.kube/config"
runuser -u opspulse-ci -- kubectl --kubeconfig "$runner_home/.kube/config" -n opspulse get pods
runuser -u opspulse-ci -- helm --kubeconfig "$runner_home/.kube/config" list -n opspulse
echo "Runner user created; kubeconfig limited to opspulse namespace."
echo "Run this script again as root before the displayed token expiry."
