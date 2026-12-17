FROM node:20-slim
WORKDIR /app
COPY package*.json ./
# sem puppeteer na imagem leve: o orçamento sai em HTML imprimível (/o/:protocolo)
RUN npm install --omit=optional --omit=dev
COPY . .
ENV PORT=3010
EXPOSE 3010
CMD ["node", "server.js"]
