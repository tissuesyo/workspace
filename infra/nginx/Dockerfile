FROM nginx:1.30.9-alpine
COPY base.conf /etc/nginx/nginx.conf
COPY edge.conf /etc/nginx/conf.d/default.conf
USER nginx
EXPOSE 443 8443
HEALTHCHECK --interval=5s --timeout=3s --retries=6 CMD ["wget", "-q", "--spider", "http://127.0.0.1:8081/healthz"]
CMD ["nginx", "-g", "daemon off;"]
