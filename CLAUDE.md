# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

LocalCrag is a self-hosted climbing topo web app: an Angular client (`client/`) and a Flask + PostgreSQL API (`server/`), with S3-compatible object storage (SeaweedFS locally) for uploads. Deployment is Docker Compose or Helm (`helm/localcrag`). Setup details: `docs/dev-tooling.md`, `client/README.md`, `server/README.md`.

## Commands

### Server (Python 3.15, Pipenv)

The server runs from `server/src` with `PYTHONPATH=.` and `LOCALCRAG_CONFIG` pointing at a config file in `server/src/config/`. `dev.cfg` is copied from `template.cfg`. For tests, use `test.cfg` locally or `test-ci-unittests.cfg` as CI does.

```bash
cd server/src
export PYTHONPATH=. LOCALCRAG_CONFIG=config/dev.cfg
pipenv run flask db upgrade            # apply migrations (first run also creates the superadmin)
pipenv run flask run                   # dev server on :5000
pipenv run flask db migrate -m "..."   # new Alembic migration in src/migrations/versions

# Tests: pytest against a real Postgres. conftest.py creates the DB, uses moto for S3.
LOCALCRAG_CONFIG=config/test.cfg pipenv run pytest ../tests
LOCALCRAG_CONFIG=config/test.cfg pipenv run pytest ../tests/test_area_resources.py::test_name
# Line + branch coverage with the CI minimum (fail_under in server/pyproject.toml)
LOCALCRAG_CONFIG=config/test.cfg pipenv run pytest ../tests --cov --cov-config=../pyproject.toml

# Lint (run from server/; CI runs all three in check mode)
cd server && pipenv run black . && pipenv run flake8 . && pipenv run isort .
```

The test DB needs the `uuid-ossp` extension (`server/scripts/create_uuid_extension.sql`), and dev databases also need `fuzzystrmatch`.

### Client (Node 24)

```bash
cd client
npm run dev                 # Tailwind watch + ng serve
npm run build
npm run lint                # ESLint; CI also runs `npx prettier --check .`
npm run test                # Vitest via @angular/build:unit-test (watch mode)
npm run test:ci             # single run + coverage; fails below the thresholds in vitest-base.config.mts
npx ng test --include src/app/path/to/file.spec.ts   # one spec file
npm run e2e:headless        # Playwright: seeds DB, starts API + client (scripts/run-playwright-with-dependencies.sh)
npm run i18n:extract        # extract transloco keys into src/assets/i18n
```

Tailwind v4 is compiled by its standalone CLI into `src/tailwind.generated.css` (git-ignored), outside Angular's PostCSS pipeline. The `npm` scripts run `tw:build` first, so use them instead of bare `ng serve`/`ng build`.

### Full stack in Docker

`docker compose -f docker-compose.dev.yml up` starts the client, API, Postgres, SeaweedFS, MailHog, and Adminer. Use the dev compose file; `docker-compose.yml` is the production one.

## Architecture

### Server (`server/src`)

- `app.py` holds `create_app()`. It loads `config.default.DefaultConfig`, then the file in `LOCALCRAG_CONFIG`, then env-var overrides (`config/env_var_config.py`), and validates the result. It also registers SQLAlchemy event listeners (file links, topo contribution points, user mentions).
- `api.py` registers every route. Each resource is a Flask `MethodView` in `resources/*_resources.py`, wired by hand to a blueprint under `/api/...`. A new endpoint needs both the resource class and its `add_url_rule` in `api.py`.
- Request/response flow: `webargs_schemas/` parse input (`parser.parse(args, request)`), `models/` are SQLAlchemy entities, and `marshmallow_schemas/` serialize output (`area_schema.dump(...)`). Errors are raised as exceptions from `error_handling/http_exceptions/`.
- Auth is cookie-session based with CSRF (`util/auth_session.py`). Protect endpoints with `@session_required(moderator=True | admin=True | member=True | optional=True)`.
- Models extend `BaseEntity` (UUID id, created/updated timestamps, `created_by`) and compose mixins from `models/mixins/` (`HasSlug`, `HasOrderIndex`, `IsSearchable`, `IsClosable`, `IsSecret`). The topo hierarchy is Region → Crag → Sector → Area → Line, with TopoImages and LinePaths drawn on them. Secret and closed spots propagate down the hierarchy (`util/propagating_boolean_attrs.py`, `util/secret_spots_auth.py`).
- Rich-text (WYSIWYG) HTML from the client is sanitized on the server (`util/html_inline_styles.py`, `util/comment_html.py`, `util/suggestion_html.py`) and again in the client (`modules/shared/pipes/`).
- Background jobs live in `schedulers.py` and `scheduler_jobs/`. They start in-process in dev and from the gunicorn `post_fork` hook in production.
- Alembic migrations live in `migrations/versions/`. Data setup helpers are in `migrations/util_scripts/` and `util/scripts/database_setup.py`.

### Client (`client/src/app`)

- Angular 22 with feature folders in `modules/` (crag, sector, area, line, topo-images, line-path-editor, rock-explorer, …) and shared building blocks in `modules/shared`.
- Data layer: `services/core/api.service.ts` defines every API URL, and `services/crud/*.service.ts` call them. The model classes in `models/` have static `deserialize`/`serialize` methods that map between the API's camelCase JSON and the client classes, and they compose TypeScript mixins that mirror the server ones (`models/mixins/`).
- NgRx (`ngrx/`) holds global app state only: auth, instance settings, device, alerts, and menus. Feature data is loaded through the services.
- i18n uses Transloco with locale files in `src/assets/i18n` (de, en, fr, it, nl). Gym mode is an instance setting.
- Capacitor Android wrapper in `client/android`.

## Rules

The coding rules and CI gates are shared with other agents in AGENTS.md:

@AGENTS.md
