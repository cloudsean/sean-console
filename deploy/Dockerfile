# Two stages: build the bundle with the tenant configuration baked in, then serve it
# with nginx, which also proxies the three services so the browser stays on one origin.
#
#   docker build -f deploy/Dockerfile \
#     --build-arg VITE_SEAN_TENANT=<tenant> \
#     --build-arg VITE_SEAN_TOKEN=<session token> \
#     -t sean-console:dev .
#
# VITE_* values are compiled into the bundle: rebuild to change them. Service
# locations are runtime environment (SEAN_*_UPSTREAM) and need no rebuild.

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG VITE_SEAN_TENANT=""
ARG VITE_SEAN_OWNER="console-user"
ARG VITE_SEAN_TOKEN=""
ENV VITE_SEAN_TENANT=$VITE_SEAN_TENANT \
    VITE_SEAN_OWNER=$VITE_SEAN_OWNER \
    VITE_SEAN_TOKEN=$VITE_SEAN_TOKEN
RUN npm run build

FROM nginx:1.27-alpine AS runtime
ENV SEAN_CONTROL_UPSTREAM=sean-control:8080 \
    SEAN_TELEMETRY_UPSTREAM=sean-observability:8087 \
    SEAN_NOTEBOOK_UPSTREAM=sean-notebook-gateway:8088
COPY --from=build /app/dist /usr/share/nginx/html
COPY deploy/nginx.conf /etc/nginx/templates/default.conf.template
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
