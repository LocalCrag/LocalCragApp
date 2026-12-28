# Build stage: compilers and headers are only needed to build wheels.
FROM python:3.15-slim@sha256:614f36057c9e5cc2d5e0f537d9e6986170e27bc010d05aefe969ab3e11da9f5f AS build

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build
# pipenv and its dependencies are pinned by version and hash in pipenv-build.txt, which is
# compiled from pipenv-build.in (the command is in the file header).
COPY pipenv-build.txt /build/
RUN pip install --require-hashes -r pipenv-build.txt
COPY Pipfile Pipfile.lock /build/
# Production packages only, installed from the lock file with its hashes into a
# virtualenv that the runtime stage copies.
RUN pipenv verify \
    && pipenv requirements --hash > requirements.txt \
    && python -m venv /opt/venv \
    && /opt/venv/bin/pip install --require-hashes -r requirements.txt

# Runtime stage: no compilers, no pipenv, no tests.
FROM python:3.15-slim@sha256:614f36057c9e5cc2d5e0f537d9e6986170e27bc010d05aefe969ab3e11da9f5f

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    WORKDIR=/app \
    PYTHONPATH=/app/src \
    PATH=/opt/venv/bin:$PATH
WORKDIR $WORKDIR

# ffmpeg removes location and device metadata from uploaded videos. Without it, video uploads are refused.
RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 \
    libmagic1 \
    curl \
    ffmpeg \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin localcrag

COPY --from=build /opt/venv /opt/venv
# The code stays owned by root, so the app cannot change it.
COPY . $WORKDIR

# Numeric so Kubernetes runAsNonRoot can verify it.
USER 10001

EXPOSE 5000
CMD sh -c "\
    cd src && \
    flask db upgrade && \
    python3 util/scripts/database_setup.py && \
    cd .. && \
    gunicorn  --config src/gunicorn.conf.py \
"

LABEL org.opencontainers.image.source=https://github.com/LocalCrag/LocalCragApp
LABEL org.opencontainers.image.description="Server for LocalCrag, a climbing crag database and guidebook platform."
LABEL org.opencontainers.image.licenses="AGPL-3.0"
