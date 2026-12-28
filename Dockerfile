# Waga — production image
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
    DATA_DIR=/data \
    PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY public ./public
EXPOSE 3000
# Data lives in PostgreSQL (DATABASE_URL) and photos in an S3 bucket — see README.
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
