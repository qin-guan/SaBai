FROM node:24-slim AS build
WORKDIR /app
ARG NPM_REGISTRY=https://registry.npmjs.org/
RUN npm install --global --registry "$NPM_REGISTRY" pnpm@latest
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY SaBai.Web.Nuxt/package.json SaBai.Web.Nuxt/package.json
COPY SaBai.Sdk/package.json SaBai.Sdk/package.json
RUN --mount=type=cache,target=/pnpm/store pnpm install --frozen-lockfile
COPY SaBai.Web.Nuxt SaBai.Web.Nuxt
COPY SaBai.Sdk SaBai.Sdk
RUN pnpm --filter @sabai/sdk... build
# The image has no .git: pass the version label at build time (empty shows "dev").
ARG APP_VERSION=
ARG APP_GIT_SHA=
ARG APP_GIT_REF=
# Coolify passes these as build args (only if declared here).
ARG SOURCE_COMMIT=
ARG COOLIFY_BRANCH=
ENV APP_VERSION=$APP_VERSION APP_GIT_SHA=$APP_GIT_SHA APP_GIT_REF=$APP_GIT_REF SOURCE_COMMIT=$SOURCE_COMMIT COOLIFY_BRANCH=$COOLIFY_BRANCH
RUN pnpm --filter project-sabai-web-nuxt... build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/SaBai.Web.Nuxt/.output .
USER node
ENTRYPOINT ["node","server/index.mjs"]
