# BuildINT One API. Build from the repository root:
#   docker build -f deploy/api.Dockerfile -t buildint-one-api .
FROM node:22-bookworm AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/api/prisma apps/api/prisma
RUN pnpm install --frozen-lockfile --filter "@bts/api..."
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm build:shared && pnpm --filter @bts/api build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* && corepack enable
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app /app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Apply database migrations, then start. Seed once by hand: docker compose exec api pnpm db:seed
CMD ["sh", "-c", "cd apps/api && npx prisma migrate deploy && node dist/main.js"]
