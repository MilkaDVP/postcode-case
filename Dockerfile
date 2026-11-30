FROM node:24-bookworm-slim AS backend-build
WORKDIR /app/backend
COPY shared /app/shared
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build && npm test && npm prune --omit=dev

FROM node:24-bookworm-slim AS backend
WORKDIR /app/backend
COPY --from=backend-build /app/shared /app/shared
COPY --from=backend-build /app/backend/node_modules ./node_modules
COPY --from=backend-build /app/backend/dist ./dist
COPY backend/package.json ./
COPY backend/database ./database
COPY backend/data ./data
RUN mkdir -p data/runtime && chown node:node data/runtime
USER node
ENV HOST=0.0.0.0
CMD ["sh", "-ec", "if [ ! -f data/runtime/database.sqlite ]; then DATABASE_FILE=./data/runtime/initial.sqlite node dist/seed.js && mv data/runtime/initial.sqlite data/runtime/database.sqlite; fi; exec node dist/server.js"]

FROM node:24-bookworm-slim AS frontend-build
WORKDIR /app/frontend
COPY shared /app/shared
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_API_BASE_URL=""
RUN npm run lint && npm run build

FROM nginx:stable-alpine AS frontend
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend-build /app/frontend/dist /usr/share/nginx/html
