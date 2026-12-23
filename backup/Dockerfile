# Backup and restore image for the LocalCrag Helm jobs.
# pg_dump and psql come from the official Postgres image so the client matches
# helm/localcrag/values.yaml postgres.image.tag. rclone and CA certificates
# are installed here so the job does not apt-get on every run.
# .github/workflows/publish-docker.yml passes POSTGRES_TAG from that file
# as the base image only. The published tag is the app version, not POSTGRES_TAG.

ARG POSTGRES_TAG=18.7@sha256:5bf055c7e002b432aea71501b03b09c53097f68e4456a87529efb48637fae579
FROM postgres:${POSTGRES_TAG}

USER root
ARG DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates rclone \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

LABEL org.opencontainers.image.source="https://github.com/LocalCrag/LocalCragApp"
LABEL org.opencontainers.image.description="Backup and restore image for LocalCrag (pg_dump, psql, and rclone)."
LABEL org.opencontainers.image.licenses="AGPL-3.0"
