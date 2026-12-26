# One image for both the api and the worker; docker-compose.yml picks the command.
# Node 24 runs TypeScript itself, so the worker needs no compile step.
FROM node:24-alpine
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Package files first: Docker then reuses the installed libraries when only our code changes.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && chown -R node:node .next

# Do not run as root: if someone breaks in, they get far less power.
USER node
EXPOSE 3000
CMD ["npm", "start"]
