
# 1. React 빌드 환경
FROM node:24-alpine@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54 AS builder
RUN apk upgrade --no-cache

WORKDIR /app/frontend

# npm 의존성 설치
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

# 프론트엔드 소스 복사
COPY frontend/ ./

# 로고 이미지 2개 복사
COPY docs/R.ha.png docs/R.ha_logo_2.png /app/docs/

# TypeScript 검사 및 Vite 빌드
RUN npm run build

# 2. Nginx 실행 환경
FROM nginx:stable-alpine@sha256:f0727776f9401cbf050049551a438f4a5343b007220b14c9432af54a0bb9a849
RUN apk upgrade --no-cache

COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=builder /app/frontend/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
