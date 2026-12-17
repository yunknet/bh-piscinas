FROM node:20-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-dejavu && rm -rf /var/lib/apt/lists/*
ENV CHROME_PATH=/usr/bin/chromium PORT=3005
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
EXPOSE 3005
CMD ["node", "pdf-service.js"]
