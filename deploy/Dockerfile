FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.mjs ./
COPY lib ./lib
COPY db ./db
COPY public ./public
USER node
EXPOSE 4173
CMD ["node", "server.mjs"]
