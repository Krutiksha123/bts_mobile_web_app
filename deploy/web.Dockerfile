# BuildINT One web portal (static files served by nginx, which also forwards /api to the API).
#   docker build -f deploy/web.Dockerfile -t buildint-one-web .
FROM node:22-bookworm AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter "@bts/web..."
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm build:shared && pnpm --filter @bts/web build

FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
