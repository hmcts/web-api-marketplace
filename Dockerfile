# ---- Base image ----
FROM hmctsprod.azurecr.io/base/node:22-alpine AS base
USER root
RUN corepack enable
WORKDIR /opt/app
RUN chown -R hmcts:hmcts /opt/app
# Only what the build needs, named here rather than left to the build context
COPY --chown=hmcts:hmcts package.json yarn.lock .yarnrc.yml tsconfig.json webpack.config.js ./
COPY --chown=hmcts:hmcts .yarn ./.yarn
COPY --chown=hmcts:hmcts webpack ./webpack
COPY --chown=hmcts:hmcts config ./config
COPY --chown=hmcts:hmcts src/main ./src/main
ENV HOME=/tmp
ENV COREPACK_HOME=/tmp/.corepack
USER hmcts

# ---- Build image ----
FROM base AS build
# Exact lockfile versions; no package install scripts, as only tests and local tooling need them
RUN yarn install --immutable --mode=skip-build && yarn build:prod

# ---- Production dependencies ----
# The build's node_modules without the test and build tools, which the app doesn't need to run
FROM build AS production-dependencies
RUN YARN_ENABLE_SCRIPTS=false yarn workspaces focus --production \
  && yarn cache clean --all

# ---- Runtime image ----
# A fresh stage, so the test and build tools aren't left in a lower layer of the image
FROM base AS runtime
COPY --from=production-dependencies --chown=hmcts:hmcts /opt/app /opt/app
RUN rm -rf webpack/ webpack.config.js
EXPOSE 3344
