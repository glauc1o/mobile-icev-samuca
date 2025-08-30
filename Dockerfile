
FROM node:18

ENV TZ=America/Sao_Paulo

WORKDIR /app

COPY package*.json ./

RUN npm install

COPY src/ /app/src
COPY config.json .
COPY template_sod.md .
COPY template_eod.md .

CMD ["node", "src/index.js"]