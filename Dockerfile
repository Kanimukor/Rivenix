FROM node:22-alpine AS frontend
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json postcss.config.js tailwind.config.js ./
COPY src ./src
RUN npm run build

FROM rust:1-bookworm AS backend
WORKDIR /app
COPY server/Cargo.toml server/Cargo.lock* ./server/
COPY server/src ./server/src
WORKDIR /app/server
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY --from=backend /app/server/target/release/rivenix-server /app/rivenix-server
COPY --from=frontend /app/dist /app/dist

RUN mkdir -p /app/data

ENV RIVENIX_DB_PATH=/app/data/rivenix.db
ENV RIVENIX_STATIC_DIR=/app/dist
ENV RIVENIX_PORT=3000
ENV RIVENIX_COOKIE_SECURE=true

EXPOSE 3000

CMD ["/app/rivenix-server"]
