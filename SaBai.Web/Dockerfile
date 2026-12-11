FROM node:22-slim AS build
WORKDIR /app
ARG NPM_REGISTRY=https://registry.npmjs.org/
RUN npm install --global --registry "$NPM_REGISTRY" pnpm@10.30.1
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY SaBai.Web/package.json SaBai.Web/package.json
COPY SaBai.Sdk/package.json SaBai.Sdk/package.json
RUN --mount=type=cache,target=/pnpm/store pnpm install --frozen-lockfile
COPY SaBai.Web SaBai.Web
COPY SaBai.Sdk SaBai.Sdk
RUN pnpm --filter @sabai/sdk... build
# The build context has no .git, so the sidebar version label comes from these
# build args (e.g. --build-arg APP_VERSION=v1.2.0 --build-arg APP_GIT_SHA=...).
# Without them the sidebar shows "dev".
ARG APP_VERSION=""
ARG APP_GIT_SHA=""
ARG APP_GIT_REF=""
# Coolify passes these as build args (only if declared here).
ARG SOURCE_COMMIT=""
ARG COOLIFY_BRANCH=""
ENV APP_VERSION=$APP_VERSION APP_GIT_SHA=$APP_GIT_SHA APP_GIT_REF=$APP_GIT_REF SOURCE_COMMIT=$SOURCE_COMMIT COOLIFY_BRANCH=$COOLIFY_BRANCH
RUN pnpm --filter project-sabai... build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/SaBai.Web/.next/standalone ./
COPY --from=build --chown=node:node /app/SaBai.Web/.next/static ./SaBai.Web/.next/static
COPY --from=build --chown=node:node /app/SaBai.Web/public ./SaBai.Web/public
USER node
ENTRYPOINT ["node","SaBai.Web/server.js"]
