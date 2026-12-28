# LocalCrag Server

For the full local toolchain (Docker vs native, Husky, object storage), see [docs/dev-tooling.md](../docs/dev-tooling.md).

## Setup

- Install [pip](https://pip.pypa.io/en/stable/installation/), [pipenv](https://pipenv.pypa.io/en/latest/) and Python (see Python version in Pipfile; currently `3.15`)
- Install Postgres and create a new database
- Install [ffmpeg](https://ffmpeg.org/download.html). Video uploads are remuxed with it to remove location and device metadata, and are refused without it. The server Docker image already contains it.
- Install the server dependencies, including the test tools, with `pipenv install --dev`
- Create a local config file `src/config/dev.cfg` by copying the config template `src/config/template.cfg` and fill out the appropriate values
    - `SQLALCHEMY_DATABASE_URI` Connection string to your database
    - `SECRET_KEY` HMAC key for the rate-limit entries (client networks and account names) and the tokens in mailed activation and password reset links. It does not sign sessions. Any value works for local dev
    - `SESSION_COOKIE_SECURE` Defaults to `True` (prod-ready). Set `False` in `dev.cfg` for local HTTP.
    - `SESSION_COOKIE_SAMESITE` Cookie SameSite (`Lax` for same-origin; `None` only with Secure for cross-origin)
    - `PRINT_MAILS_TO_CONSOLE` If set to True, all mails will be printed to the console instead of sending them. Recommended for local dev. The server refuses it unless `FRONTEND_HOST` is a local `http://` address (localhost, a private IP address, a name without a dot), because reset links and login codes end up in the log.
    - `SYSTEM_EMAIL` E-Mail address the system uses to send mails from
    - `SMTP_HOST` SMTP host address
    - `SMTP_USER` SMTP user
    - `SMTP_PASSWORD` SMTP password
    - `SMTP_PORT` SMTP port
    - `SMTP_TYPE` SMTP type: `smtps`, `starttls`, `plain` or `disabled`
    - `FRONTEND_HOST` Address of the client, used for CORS settings and building URLs in mails
    - `SQLALCHEMY_ECHO` Can be set to True for debugging SQL queries
    - `SUPERADMIN_FIRSTNAME` First name of the initial superadmin user
    - `SUPERADMIN_LASTNAME` Last name of the initial superadmin user
    - `SUPERADMIN_EMAIL` E-Mail address of the initial superadmin user - invitation mail with password will go here
    - `S3_PASSWORD` Password / secret key for the S3 object storage
    - `S3_USER` Username / access key for the S3 object storage
    - `S3_ENDPOINT` S3 object storage endpoint
    - `S3_REGION` S3 object storage region
    - `S3_BUCKET` S3 object storage bucket name
    - `S3_ACCESS_ENDPOINT` Access endpoint of the S3 object storage
    - `S3_ADDRESSING` S3 object storage addressing mode: `virtual` or `path`
    - `ORPHAN_SWEEP_ENABLED`, `ORPHAN_SWEEP_MIN_AGE_DAYS`, `ORPHAN_SWEEP_MAX_PERCENT` Daily deletion of objects in `S3_BUCKET` that no file in the database references (defaults: on, 7 days, 20%). Turn it off when the bucket also holds other data. See `docs/environment-variables.md`.
    - `STORAGE_DISK_SPACE` Total upload-disk size for the admin storage bar when SeaweedFS is not reporting it (for example `100Gi`). An upload is refused when the new file would not fit.
    - `UPLOAD_PENDING_BYTES_LIMIT`, `UPLOAD_RATE_LIMIT_PER_HOUR`, `UPLOAD_MAX_FILES_PER_REQUEST` Upload limits for users who are not moderators (defaults `4Gi` of unused uploads, 60 requests per hour, 20 files per request; `0` turns a limit off). See `docs/environment-variables.md`.
    - `SENTRY_DSN` DSN for Sentry error tracking (used by server and exposed to the client)
    - `SENTRY_ENABLED` If set to True, Sentry will be enabled with the configured DSN on server and client
    - `LOG_LEVEL` Application log level (`DEBUG`, `INFO`, `WARNING`, `ERROR`). Defaults to `INFO`. Logs are written to stdout.
- The CondiCaster API key is an instance setting (Integrations), not an environment variable. Leave it empty to hide conditions. The server uses it for the hourly refresh and for moderator crag search.
- For configuring a local object storage, read `../docs/dev-tooling.md`. This is needed if you are working with fileupload in any way.
- Now you are ready to set up the database of your local dev instance:
  - Set your config env var `LOCALCRAG_CONFIG=config/dev.cfg`
  - Add the postgres uuid extension `CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`
  - Add the postgres fuzzystrmatch extension `CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;`
  - Run initial database migrations `pipenv run flask db upgrade`
  - The setup script will add some initial data and create your superadmin user. You should receive an email at the configured superadmin mail containing your password.
- If everything worked until here, you should be ready to run the server:
  - Set `PYTHONPATH` to the src directory
  - `pipenv run flask run` 
  - 🧗🚀

## Running tests

- Create a new config file for testing that points to a testing database
- Run [pytest](https://docs.pytest.org/en/7.1.x/how-to/usage.html) using the new config in the `/tests` directory

## Auditing dependencies

[pip-audit](https://github.com/pypa/pip-audit) is a dev dependency. It checks the versions pinned in `Pipfile.lock` against the Python advisory databases:

```bash
cd server
pipenv requirements --dev --hash | pipenv run pip-audit -r /dev/stdin --require-hashes --disable-pip
```

The command exits with a non-zero status when it finds an advisory. Add `--desc on` to print what each advisory is about. Leave out `--dev` to check only what runs in production.

The `Dependency audit` workflow (`.github/workflows/dependency-audit.yml`) runs this command and `npm audit` every Monday and opens an issue when it finds an advisory. Advisories that are accepted for now are listed in that workflow as `--ignore-vuln` entries, each with its reason.
