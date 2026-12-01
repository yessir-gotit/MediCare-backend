# Keep the tag in lockstep with the "playwright" dependency in package.json:
# this image ships the exact browser revision (chromium 1255) that 1.65.1 expects.
FROM mcr.microsoft.com/playwright:v1.65.1-noble

ENV NODE_ENV=production

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --chown=pwuser:pwuser . .

# Browsers and system libs are already in the image (PLAYWRIGHT_BROWSERS_PATH=/ms-playwright).
# Chromium refuses to start as root, and the renderer launches it with chromiumSandbox: true.
USER pwuser

EXPOSE 10000
CMD ["node", "src/server.js"]
