# Upgrades a Postgres 17 data directory to Postgres 18 (postgres-upgrade.sh). Used once
# by the Helm chart (postgres.initContainers) and Compose (database_upgrade) when an
# installation from before LocalCrag 2.0 starts Postgres 18 for the first time.
# The official Postgres 18 image, plus the Postgres 17 binaries from the PGDG repository
# that image already uses. Published as ghcr.io/localcrag/localcrag-postgres-upgrade, tagged
# with the LocalCrag release version (builds from next: "next").

FROM postgres:18.7@sha256:5bf055c7e002b432aea71501b03b09c53097f68e4456a87529efb48637fae579

ARG DEBIAN_FRONTEND=noninteractive
# The image's PGDG source lists only its own major version; add 17 for the old binaries.
RUN sed -i 's/$/ 17/' /etc/apt/sources.list.d/pgdg.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends postgresql-17 \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

COPY --chmod=755 postgres-upgrade.sh /usr/local/bin/postgres-upgrade

USER postgres
ENTRYPOINT ["postgres-upgrade"]

LABEL org.opencontainers.image.source="https://github.com/LocalCrag/LocalCragApp"
LABEL org.opencontainers.image.description="One-time upgrade of LocalCrag's Postgres 17 data to Postgres 18 (pg_upgrade)."
LABEL org.opencontainers.image.licenses="AGPL-3.0"
