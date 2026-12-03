# `make dev` only: plain Node image; the source code and node_modules come from the mounted repository.
FROM node:24.17.0-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && apt-get clean && rm -rf /var/lib/apt/lists/*
