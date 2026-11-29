# syntax=docker/dockerfile:1
#
# Container image for running Primer on AWS. See deploy/aws/README.md.
#
# Build from the repository root (the build context must be the repo root):
#
#   docker build -f deploy/aws/Dockerfile \
#     --build-arg NEXT_PUBLIC_SOCKET_SERVER_URL=https://your-app.example.com \
#     -t primer .
#
# The steps mirror render.yaml and app.json: install, `npm run build`, then
# `npm start`. Nothing here changes how Heroku or Render build the app.

# Node.js LTS line, pulled from the ECR Public mirror of the Docker official
# image to avoid Docker Hub's anonymous pull limits on shared build hosts.
# Tracking the major version (not an exact release) means every rebuild picks
# up the latest Node and Debian security patches.
ARG NODE_IMAGE=public.ecr.aws/docker/library/node:24-bookworm-slim

FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Install dependencies first so this layer is cached when only source changes.
COPY package.json package-lock.json .npmrc ./
RUN npm ci

COPY . .

# Next.js compiles NEXT_PUBLIC_* values into the browser bundle, so the app's
# public URL has to be known when the image is built, not just when it runs.
ARG NEXT_PUBLIC_SOCKET_SERVER_URL
ENV NEXT_PUBLIC_SOCKET_SERVER_URL=${NEXT_PUBLIC_SOCKET_SERVER_URL}

# Some server modules create API clients when the build loads them, and the
# app's settings check expects the required keys to exist. Real keys are only
# supplied when the container runs, so the build gets throwaway placeholders.
# They apply to this one command and are not saved in the image.
RUN OPENAI_API_KEY=build-placeholder \
    GOOGLE_CLIENT_ID=build-placeholder \
    GOOGLE_CLIENT_SECRET=build-placeholder \
    NEXTAUTH_SECRET=build-placeholder-not-used-at-runtime \
    npm run build \
 && npm prune --omit=dev \
 && rm -rf .next/cache

FROM ${NODE_IMAGE}
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    STORAGE_ROOT_PATH=/data

COPY --from=build --chown=node:node /app /app

# /data is where persistent storage is mounted (EFS on AWS). Creating it here
# also lets the image run on its own with throwaway storage for testing.
RUN mkdir -p /data && chown node:node /data

USER node
EXPOSE 3000
CMD ["npm", "start"]
