FROM node:22-alpine

WORKDIR /app

COPY package.json index.mjs ./
COPY catalog/public-catalog.json ./catalog/public-catalog.json

USER node

ENTRYPOINT ["node", "/app/index.mjs"]
