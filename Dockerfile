# ---- Base image ----
FROM hmctsprod.azurecr.io/base/node:22-alpine as base
USER root
RUN corepack enable
WORKDIR /opt/app
RUN chown -R 65532:65532 /opt/app
COPY --chown=65532:65532 . .
ENV HOME=/tmp
ENV COREPACK_HOME=/tmp/.corepack
USER 65532:65532

# ---- Build image ----
FROM base as build
# Exact lockfile versions; no package install scripts, as only tests and local tooling need them
RUN yarn install --immutable --mode=skip-build && yarn build:prod

# ---- Production dependencies ----
# The build's node_modules without the test and build tools, which the app doesn't need to run
FROM build as production-dependencies
RUN YARN_ENABLE_SCRIPTS=false yarn workspaces focus --production \
  && yarn cache clean --all

# ---- Runtime image ----
# A fresh stage, so the test and build tools aren't left in a lower layer of the image
FROM base as runtime
COPY --from=production-dependencies --chown=65532:65532 /opt/app /opt/app
RUN rm -rf webpack/ webpack.config.js
EXPOSE 3344
