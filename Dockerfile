# Same version as the playwright package in package.json, so the browser matches.
FROM mcr.microsoft.com/playwright:v1.47.0-jammy
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . .
ENV HOST=0.0.0.0 PORT=3100
EXPOSE 3100
CMD ["node", "server.js"]
