FROM node:26-alpine AS base
WORKDIR /app
RUN apk add --no-cache openssl
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci
COPY . .
RUN npm run build
RUN npm prune --omit=dev --ignore-scripts

FROM base AS runner
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
# pg_dump, pg_restore und age für den Dienst "backup" und die Wiederherstellung.
# Die Version des Clients muss zum Datenbank-Container passen.
RUN apk add --no-cache postgresql17-client age
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/scripts/backup-db /app/scripts/backup-service /app/scripts/restore-db ./scripts/
COPY --from=build /app/lib/backup-rules.ts /app/lib/backup-status.ts ./lib/
# Damit node die von den Skripten geladenen .ts-Dateien ohne Warnung erkennt.
RUN echo '{"type":"module"}' > lib/package.json
RUN mkdir -p .next/cache && chown -R node:node .next
USER node
# Zeigt die Health-Seite als Stand an, gesetzt von der Deploy-Action.
ARG GIT_SHA
ENV GIT_SHA=$GIT_SHA
EXPOSE 3000
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node server.js"]
