FROM nginxinc/nginx-unprivileged:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY ops-proxy-settings.conf /etc/nginx/ops-proxy-settings.conf
COPY index.html style.css dashboard.js /usr/share/nginx/html/
EXPOSE 8080
