FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps ./apps
COPY backend ./backend
COPY ai ./ai
COPY integrations ./integrations
COPY shared ./shared
COPY localization ./localization
COPY modules ./modules

RUN npm ci

ENV NODE_ENV=production
ENV APP_ENV=production

EXPOSE 4000

CMD ["node", "backend/api/server.ts"]
