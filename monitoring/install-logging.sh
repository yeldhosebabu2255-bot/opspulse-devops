#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
k3s kubectl get namespace opspulse
k3s kubectl get namespace monitoring >/dev/null 2>&1 || k3s kubectl create namespace monitoring
helm lint ./logging
helm upgrade --install opspulse-logging ./logging -n monitoring --wait --timeout 8m
k3s kubectl -n monitoring get pods,svc,pvc
