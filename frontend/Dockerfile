# syntax=docker/dockerfile:1
#
# Image frontend WMS: build React bằng Node, rồi chỉ giữ file tĩnh trong Nginx.
# Build từ thư mục gốc repo:
#   docker build -f frontend/Dockerfile -t wms-frontend .
#
# Nginx vừa phục vụ giao diện vừa chuyển /api sang backend, nên trình duyệt chỉ thấy một origin:
# không cần CORS và cookie refresh token là cookie cùng site.

ARG NODE_VERSION=22.13.1

FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci -w wms-frontend
COPY frontend frontend
# Biến VITE_* được nhúng vào JS lúc build, đổi giá trị thì phải build lại image
ARG VITE_API_BASE_URL=/api/v1
ARG VITE_APP_NAME=WMS
ARG VITE_APP_TIMEZONE=Asia/Ho_Chi_Minh
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} \
    VITE_APP_NAME=${VITE_APP_NAME} \
    VITE_APP_TIMEZONE=${VITE_APP_TIMEZONE}
RUN npm run build -w wms-frontend

# Bản Nginx chạy bằng user không phải root, lắng nghe cổng 8080
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:8080/ || exit 1
