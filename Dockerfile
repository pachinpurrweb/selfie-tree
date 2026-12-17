FROM node:24-bookworm-slim
WORKDIR /app
RUN npm install --no-audit --no-fund sharp@0.35.4 qrcode-terminal@0.12.0 && mkdir data && chown node data
COPY fir.js fir.html fir-demo.html fir.jpg fir-samples.json test.cjs ./
USER node
CMD ["node","fir.js"]
