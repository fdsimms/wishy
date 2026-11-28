# The API only. The web app is built by .github/workflows/pages.yml and served by GitHub Pages.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NODE_NO_WARNINGS=1
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY shared shared
COPY server/src server/src
# Node runs the TypeScript directly (type stripping, Node 22.18 and later).
CMD ["node", "server/src/index.ts"]
