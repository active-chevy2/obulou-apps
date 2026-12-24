FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json yarn.lock* ./
RUN if [ -f yarn.lock ]; then \
      yarn install --frozen-lockfile --network-timeout 100000; \
    else \
      yarn install --network-timeout 100000; \
    fi

COPY . .

ARG REACT_APP_SITE_URL=https://apps.obulou.com
ARG REACT_APP_BACKEND_URL=""
ENV REACT_APP_SITE_URL=${REACT_APP_SITE_URL} \
    REACT_APP_BACKEND_URL=${REACT_APP_BACKEND_URL} \
    GENERATE_SOURCEMAP=false

RUN CI=false yarn build

FROM nginx:stable-alpine

ENV BACKEND_UPSTREAM=http://backend:8000 \
    NGINX_ENVSUBST_FILTER=^BACKEND_UPSTREAM$

COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder /app/build /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/nginx-health >/dev/null 2>&1 || exit 1
