# AGENTS.md

Rules for coding agents working in this repository. CI enforces several of them.

## Angular components

Split each component into three files next to each other: `name.component.ts`, `name.component.html` and `name.component.scss`. Reference them with `templateUrl` and `styleUrl`. Don't use inline `template` or `styles` in the `@Component` decorator.

```typescript
@Component({
  selector: 'lc-example',
  templateUrl: './example.component.html',
  styleUrl: './example.component.scss',
})
```

`client/src/app/ui` holds Spartan UI (`@spartan-ng/helm`) components copied into the repo. Treat them as vendored code.

## Translations (i18n)

- Add new UI text to the base locale files in `client/src/assets/i18n` (`de.json`, `en.json`, `fr.json`, `it.json`, `nl.json`, plus the scoped folders such as `crag/` and `line/`). Then run `npm run i18n:extract` in `client/`. CI fails on any empty translation string.
- `*-gym.json` files override the matching base language in gym-mode instances. A key missing from a gym file falls back to the base file (`de-gym.json` falls back to `de.json`, and so on).
- Add a key to a gym file only when the gym wording differs from the base file, for example "Block" in the base file and "Wand" in gym mode. If the text is the same, leave the key out of the gym file. Don't copy every new key into the gym locales.
- Server email texts live in `server/src/i18n/*_mail.py`, with one dict per language. CI checks them with `server/scripts/check_i18n.py`.

## New database entities

`server/scripts/create_migration_dummy_data.py` fills the database used by `.github/workflows/check-migrate-from-populated-db.yml`. That check migrates the pull request base, runs the script, and then applies the pull request's migrations.

When you add a new SQLAlchemy model or table, update the script in the same change:

- Insert rows for the entity, including required columns and foreign keys.
- If comments can target the entity (a cascade listener in `server/src/models/comment.py`), give every row a comment.
- Keep the script compatible with the base-branch models, because it runs before the pull request's migrations.
- Don't call helpers that commit per row, such as `HistoryItem.create_history_item`.

To check the change, migrate a throwaway database, run the script, and run `flask db upgrade` again.

## No TODO/FIXME comments

CI rejects `TODO` and `FIXME` comments in `client/src`, `client/e2e`, `server/src` and `server/tests`. Open a GitHub issue instead.

## Release notes

Add release note items with `cd server/src && python3 util/scripts/add_release_note_item.py`. The script updates `server/src/data/release_notes_manifest.json`, the chosen locale file, and the generated `client/src/app/utility/release-note-transloco-keys.ts`. Don't edit that generated file by hand. If you edit the manifest by hand, validate it with `server/src/util/scripts/validate_release_notes_manifest.py`.

## Style

- Server: Black, isort and flake8 with a 120-character line length.
- Client: Prettier and ESLint.
- The Husky pre-commit hook runs lint-staged in both packages after `npm install` at the repo root. Don't run `npx husky init`, because it overwrites `.husky/pre-commit`.

## Pull requests

- Target `next`. `main` is for releases, which semantic-release creates. Release candidates come from `next` (workflow `Release Candidate`).
- PR titles must be Conventional Commits with standard types (`feat`, `fix`, `chore`, `docs`, `refactor`, …). CI checks the title. PRs are squash-merged, so individual commit messages don't need to follow the format.
- If a label exists for a scope, prefer that scope.
- Keep each PR focused on one change.
