# Shared by http.conf and https.conf (included inside the server block).
# Docker's DNS resolver is used and the upstreams are variables, so the gateway keeps running while a backend restarts.
set $java     http://backend-java:8080;
set $frontend http://frontend:3000;

# REST API. Host keeps the port the browser used: Spring's CORS check compares it with the Origin header.
location /api/ {
    proxy_pass $java;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 300s;            # an AI report takes about a minute
}

# Live session WebSocket (/ws/session/{id}?token=...)
location /ws/ {
    proxy_pass $java;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 3600s;
}

location / {
    proxy_pass $frontend;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
