# syntax=docker/dockerfile:1
#
# Image backend WMS. Build từ thư mục gốc repo vì npm workspaces dùng chung package-lock.json ở gốc:
#   docker build -f backend/Dockerfile --target runtime -t wms-backend .
#
# Các stage (mỗi FROM là một stage, stage sau chỉ lấy đúng thứ cần từ stage trước):
#   base      Node + openssl (Prisma engine cần)
#   build     cài đủ dependency (kể cả prisma CLI) và sinh Prisma Client
#   migrate   chạy "prisma migrate deploy" (và seed) một lần rồi thoát
#   prod-deps chỉ dependency production, không có jest/prisma CLI
#   runtime   image chạy API: nhỏ, không có devDependencies, chạy bằng user "node"

ARG NODE_VERSION=22.13.1

FROM node:${NODE_VERSION}-alpine AS base
RUN apk add --no-cache openssl
# Không để npm kiểm tra bản mới mỗi lần chạy (log gọn, không gọi mạng)
ENV NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app

# Chỉ copy file khai báo dependency trước: Docker cache lại lớp "npm ci",
# sửa code mà không đổi package.json thì không phải cài lại.
FROM base AS manifests
COPY package.json package-lock.json .npmrc ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/

FROM manifests AS build
RUN npm ci -w wms-backend && mkdir -p backend/node_modules
COPY backend/prisma backend/prisma
RUN cd backend && npx --no-install prisma generate

FROM build AS migrate
ENV NODE_ENV=production
# seed.js dùng hằng số quyền/vai trò trong src
COPY backend/src backend/src
WORKDIR /app/backend
USER node
CMD ["npx", "--no-install", "prisma", "migrate", "deploy"]

FROM manifests AS prod-deps
RUN npm ci -w wms-backend --omit=dev && npm cache clean --force && mkdir -p backend/node_modules
# Prisma Client đã sinh ở stage build (cần prisma CLI, không có trong prod-deps)
COPY --from=build /app/node_modules/.prisma node_modules/.prisma

FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3000
COPY --from=prod-deps /app/node_modules node_modules
COPY --from=prod-deps /app/backend/node_modules backend/node_modules
COPY backend/package.json backend/
COPY backend/src backend/src
WORKDIR /app/backend
# File thuộc root, process chạy bằng "node": lỗ hổng trong app không sửa được code hay cài thêm gì
USER node
EXPOSE 3000
# Docker đánh dấu container "healthy" khi API trả lời và truy vấn được DB
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]
