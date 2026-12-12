# OpsPulse — Helm deployment

This add-on goes into the existing /home/ubuntu/OpsPulse project (keep app and frontend).
It uses the Docker Hub images yeldhose/opspulse-backend:v1 and
yeldhose/opspulse-frontend:v1. First verify that the images pushed successfully.

## 1. Check k3s and Helm (on EC2)

```bash
cd /home/ubuntu/OpsPulse
kubectl get nodes
helm version
helm lint ./helm/opspulse
```

If using root and Helm cannot connect, run:
`export KUBECONFIG=/etc/rancher/k3s/k3s.yaml`.

## 2. Create the Secret without committing credentials

For this exercise, use a Docker Hub personal access token scoped to read only.
It authorizes pulls from Docker Hub, and can be used even for public images.
Do not paste it into GitHub, chat, values.yaml, shell commands, or screenshots.

```bash
bash scripts/create-registry-secret.sh
kubectl -n opspulse get secret dockerhub-credentials
```

This helper creates a namespaced Secret of type kubernetes.io/dockerconfigjson,
without exposing the token in a file or shell command. If the Secret already
exists, inspect its name/type and use the existing one if valid; do not print
its data. Kubernetes Secrets are not encryption by themselves, so restrict
RBAC and consider API-server encryption at rest.

## 3. Deploy the chart

```bash
helm upgrade --install opspulse ./helm/opspulse -n opspulse --create-namespace --set 'imagePullSecrets[0].name=dockerhub-credentials' --wait --timeout 5m
kubectl -n opspulse get pods,svc,ingress
helm list -n opspulse
```

With public images, it is also possible to deploy without a registry Secret by
omitting the --set argument; however, demonstrating a Secret that authorizes
image pulls is recommended for the evaluation.

Expected: two Ready (1/1) pods, ClusterIP Services frontend and backend, and
an Ingress with the Traefik class. If pods fail:
`kubectl -n opspulse describe pod POD_NAME` and `kubectl -n opspulse logs POD_NAME`.

## 4. Access the k3s application (securely)

EC2 terminal 1:
```bash
kubectl -n opspulse port-forward svc/frontend 8081:8080
```

EC2 terminal 2:
```bash
curl -fsS http://127.0.0.1:8081/api/status
```

Mac terminal:
```bash
cd ~/Downloads
ssh -i keymumbai.pem -N -L 8081:127.0.0.1:8081 ubuntu@52.66.206.158
```
Open http://localhost:8081. Keep the two forwarding terminals open.
Port 8080 is your old Docker preview. Using port 8081 ensures you see the
Kubernetes application. The VM public IP may change if it is not an Elastic IP.

The chart also creates an ingress for the single application's frontend.
Because no DNS name or TLS was supplied, it matches requests by IP and enables
plain HTTP on Traefik. Restrict EC2 port 80 to your IP/reviewer IP if you choose
to expose it; prefer port-forwarding. Do not open monitoring or Kubernetes API
ports publicly. No Ingress exposes the backend metrics route. If other apps
already use Traefik, set a dedicated ingress.host instead.

## 5. Verify observability readiness

```bash
kubectl -n opspulse logs deployment/opspulse-backend --tail=30
kubectl -n opspulse port-forward svc/backend 5001:5000
```
In another EC2 terminal: `curl -fsS http://127.0.0.1:5001/metrics`.
Later configure Prometheus to scrape backend service port http, path /metrics.

## Why these resources exist

- Deployments: maintain replicas and restart failed containers.
- Services: ClusterIP networking and stable DNS. Backend MUST be named backend
  because the existing Nginx image uses that DNS name.
- ConfigMap: APP_MODE and APP_VERSION are non-sensitive runtime settings.
- Registry Secret: actual authenticated Docker Hub image pulls.
- Probes: health and readiness checks for the backend, /healthz for Nginx.
- Ingress: Traefik routes web traffic only to the frontend.
- CPU/memory requests: scheduling; limits: bounded consumption.
- Security: non-root UID, restricted capabilities, no service account tokens.
- One backend replica and Recreate strategy make startup failure demonstrable.
  This is a deliberate demonstration trade-off; not production high availability.

Namespace opspulse is intended for one Helm release. Any upgrade of backend
settings updates a pod-template checksum so configuration changes trigger a
replacement. The application itself has no DB and needs no business passwords.

## Cleanup only the application

```bash
helm uninstall opspulse -n opspulse
```
The independently created Docker Hub Secret remains. The two earlier Docker
test containers also remain; stop them after verifying the Kubernetes version
to avoid confusing the two environments. This chart does not delete k3s.
