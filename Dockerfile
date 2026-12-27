FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY app ./app
USER node
EXPOSE 3000
# API by default. The worker uses the same image:  node app/src/worker.ts
CMD ["node", "app/src/server.ts"]
