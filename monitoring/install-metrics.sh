#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
k3s kubectl get nodes
k3s kubectl get storageclass local-path
k3s kubectl get namespace monitoring >/dev/null 2>&1 || k3s kubectl create namespace monitoring
if ! k3s kubectl -n monitoring get secret opspulse-grafana-admin >/dev/null 2>&1; then
  python3 -c 'import json,secrets; print(json.dumps({"apiVersion":"v1","kind":"Secret","metadata":{"name":"opspulse-grafana-admin","namespace":"monitoring"},"type":"Opaque","stringData":{"admin-user":"admin","admin-password":secrets.token_urlsafe(24)}}))' | k3s kubectl create -f -
fi
k3s kubectl -n monitoring create configmap opspulse-dashboards --from-file=dashboards --dry-run=client -o yaml | k3s kubectl apply -f -
k3s kubectl -n monitoring label configmap opspulse-dashboards grafana_dashboard=1 --overwrite
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts --force-update
helm repo update prometheus-community
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack \
  --version 96.2.1 -n monitoring -f prometheus-values.yaml -f grafana-fix.yaml --wait --timeout 12m
k3s kubectl wait --for=condition=Established crd/servicemonitors.monitoring.coreos.com crd/prometheusrules.monitoring.coreos.com --timeout=120s
k3s kubectl apply -f scrape-config.yaml -f alert-rules.yaml -f recording-rules.yaml
k3s kubectl get pods,svc,pvc -n monitoring
