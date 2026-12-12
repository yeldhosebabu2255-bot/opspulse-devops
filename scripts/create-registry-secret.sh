#!/usr/bin/env bash
# Use a read-only Docker Hub personal access token, not a write/push token.
set -euo pipefail
kubectl get namespace opspulse >/dev/null 2>&1 || kubectl create namespace opspulse
read -r -s -p "Docker Hub read-only token: " token
printf '\n'
if [[ -z "$token" ]]; then echo "No token entered" >&2; exit 1; fi
# The token is passed via stdin, not command-line arguments or files.
printf '%s' "$token" | python3 -c '
import base64, json, sys
token = sys.stdin.read()
user = "yeldhose"
auth = base64.b64encode(f"{user}:{token}".encode()).decode()
config = {"auths": {"https://index.docker.io/v1/": {"username": user, "password": token, "auth": auth}}}
print(json.dumps({"apiVersion":"v1","kind":"Secret","metadata":{"name":"dockerhub-credentials","namespace":"opspulse"},"type":"kubernetes.io/dockerconfigjson","data":{".dockerconfigjson":base64.b64encode(json.dumps(config).encode()).decode()}}))
' | kubectl create -f -
unset token
