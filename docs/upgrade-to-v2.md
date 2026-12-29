# Upgrading to LocalCrag 2.0

LocalCrag 2.0 changes how an installation runs, not just the app. An upgrade from 1.x stops or starts without data until a few settings are in place, so read this page before you upgrade. It covers upgrades from **1.80.0**. On an older 1.x, upgrade to 1.80.0 first and follow its notes.

What changes for operators:

- **MinIO is gone.** Uploads live in SeaweedFS only, and the tools that copied files from MinIO are removed.
- **Postgres 18.** Existing Postgres 17 data is upgraded automatically on the first start. The old data stays as a fallback.
- **The server uses its own database role** instead of the Postgres superuser, and needs its own password.
- **Authenticator secrets are encrypted** with a new key, `TOTP_ENCRYPTION_KEY`.
- **Session cookies:** the server refuses to start with `SESSION_COOKIE_SECURE=false` while `FRONTEND_HOST` starts with `https://`, and it needs `FRONTEND_HOST` to be set.
- **Boolean settings:** `SESSION_COOKIE_SECURE`, `RATE_LIMIT_ENABLED` and `SENTRY_ENABLED` accept `true`, `false`, `1`, `0`, `yes`, `no`, `on` and `off`. The server refuses to start on any other value instead of reading it as `false`.
- **Storage:** the public S3 host passes only downloads (`GET`, `HEAD`) to SeaweedFS, and the storage secret keys need at least 16 characters (`SECRET_KEY` at least 32; only a local `http://` `FRONTEND_HOST` such as `http://localhost:4200` accepts shorter ones).
- **Orphaned uploads are deleted:** a daily job now deletes objects in the app bucket (`S3_BUCKET`) that no file in the database references and that are older than 7 days. These are leftovers of interrupted uploads, which no storage limit counted. Deleting is permanent. If the bucket also holds data that LocalCrag did not upload, set `ORPHAN_SWEEP_ENABLED=false` (Helm: `server.orphanSweep.enabled: false`) before upgrading, or move that data to another bucket. The job deletes nothing and logs an error when more than 20% of the objects are unreferenced or the database holds no files. After restoring an older database backup without the matching files, set `ORPHAN_SWEEP_ENABLED=false` (Helm: `server.orphanSweep.enabled: false`) until you have checked the bucket: uploads made after that backup are unreferenced and are deleted once they are 7 days old. See `ORPHAN_SWEEP_*` in [environment-variables.md](environment-variables.md).
- **Helm:** the server gets its own SeaweedFS account, reads only the Secret keys it needs, every container runs without root, and NetworkPolicies are on by default. Backups are encrypted, need a passphrase, and read with their own read-only accounts.
- **Compose:** image versions are pinned, Watchtower only runs when you enable it, and only the client and the S3 port are published, on `127.0.0.1`. The server's SeaweedFS account is limited to the app bucket, and every container runs without Linux capabilities on a read-only filesystem.

## Before you start

1. **Your uploads must be in SeaweedFS.** If they are still in MinIO, migrate them on 1.80.0 first: [Helm](https://github.com/LocalCrag/LocalCragApp/blob/v1.80.0/helm/localcrag/MIGRATION-MINIO-SEAWEEDFS.md), [Compose](https://github.com/LocalCrag/LocalCragApp/blob/v1.80.0/docs/docker-compose-installation.md#migrating-from-minio-to-seaweedfs).
   - Helm: your values set `s3.backend: seaweedfs`.
   - Compose: your `.env` sets `S3_ENDPOINT=http://seaweedfs:8333`.
2. **Take a backup** of the database and the uploads, and check that you can read it.
3. **Make room for a second copy of the database** on the database volume. The Postgres upgrade copies it; uploads are not part of it.

## Helm

### 1. Add keys to the Secret

| Key | Required | Value |
| --- | --- | --- |
| `APP_DB_PASSWORD` | Yes | Password of the server's database role. URL-safe, e.g. `openssl rand -hex 32`. |
| `TOTP_ENCRYPTION_KEY` | Yes, if anyone uses an authenticator app; recommended always | At least 32 characters, e.g. `openssl rand -hex 32`. Keep a copy outside the cluster and never change it: with a lost or changed key, everyone has to set up their authenticator again. |
| `appS3User` / `appS3Password` | Yes | The server's own SeaweedFS account, limited to the app bucket. Must differ from `rootUser` / `rootPassword`. |
| `BACKUP_ENCRYPTION_PASSWORD` | Yes, if `backups.enabled` (the default) | Passphrase that encrypts the backups, e.g. `openssl rand -base64 32`. Keep a copy outside the cluster and do not change it: without it, no backup can be restored. |
| `BACKUP_DB_PASSWORD` | Yes, if `backups.enabled` (the default) | Password of the backup CronJob's read-only database role (`backups.database.user`, default `localcrag_backup`), e.g. `openssl rand -hex 32`. |
| `backupS3User` / `backupS3Password` | Yes, if `backups.enabled` (the default) | The backup CronJob's SeaweedFS account, which may only read and list the app bucket. Must differ from the other storage accounts. |

**Minimum lengths:** `SECRET_KEY` needs at least 32 characters, and `rootPassword`, `appS3Password` and `backupS3Password` at least 16 each. Replace shorter values before you upgrade, e.g. with `openssl rand -hex 32`. Changing `rootPassword`, `appS3Password` or `backupS3Password` takes effect when the SeaweedFS pod restarts. Changing `SECRET_KEY`: everyone stays signed in, and links already mailed keep working. Only the current rate-limit counts are reset, and a repeated activation or reset mail carries a new link instead of the earlier one.

`helm upgrade` stops with a message that names a missing key. **Argo CD does not run that check**: there a missing key shows up as a pod stuck in `CreateContainerConfigError` or `Init:CreateContainerConfigError`. That can be the server, SeaweedFS or the backup job, depending on the key. Add the keys before you sync. If an operator syncs the Secret from a password manager, such as the 1Password operator, it may pick up new keys only at its next poll; restart the operator to sync them right away. The stuck pods start on their own once the keys are there.

If your Secret uses other key names, map them with `existingSecret.keys.appDbPassword`, `totpEncryptionKey`, `appS3User`, `appS3Password`, `backupDbPassword`, `backupS3User` and `backupS3Password`, and `backups.target.secretKeys.encryptionPasswordKey`.

### 2. Check your values

- `s3.backend: seaweedfs` is required. The chart refuses to install without it, so that a release still serving uploads from MinIO cannot upgrade and lose them.
- **The server reads only these keys from the Secret:**
  - `APP_DB_PASSWORD`, `SECRET_KEY`, `TOTP_ENCRYPTION_KEY`;
  - the SMTP and `SUPERADMIN_*` keys and its storage account;
  - optionally `SESSION_COOKIE_SECURE`, `SESSION_COOKIE_SAMESITE`, `S3_REGION`, `UPLOAD_TMP_DIR`, and `SENTRY_ENABLED` / `SENTRY_DSN` while `server.sentryEnabled` is off.

  Any other setting you kept in the Secret for the server no longer reaches it. Move it into your values.
- **`SESSION_COOKIE_SECURE`:** if the Secret sets it to `false`, remove it or set it to `true`. With an `https://` `server.frontendHost`, the server no longer starts with `false`.
- **Rate limits:** `MAIL_RATE_LIMIT_ENABLED` is removed and no longer read from the Secret. If you set it to `false`, set `server.rateLimitEnabled: false` instead; it turns off every limit, as the old setting did. Turn limits off only on test installs.
- **Image tags:** if you pin `server.image.tag`, `client.image.tag` or `backups.image.tag`, pin them to 2.0.0 or later.
  - An older client image fails to start: it can't write its config on the now read-only filesystem.
  - An older backup image's `pg_dump` cannot dump Postgres 18.
- **No longer used, and safe to delete:** `s3.minioEnabled`, `s3.existingSecret`, `s3.migration`, `s3.ingress.consoleEnabled`, `s3.ingress.consoleHost` and `s3.diskSpace`.
- **Backups** (see the [chart README](../helm/localcrag/README.md#encryption)):
  - Every new snapshot is encrypted and authenticated with `BACKUP_ENCRYPTION_PASSWORD`. Snapshots already in the bucket stay as they are.
  - `BACKUP_S3_ENDPOINT` must start with `https://`. For an endpoint reached over plain HTTP on a trusted network, set `backups.target.allowInsecureEndpoint: true`.
  - `BACKUP_S3_PREFIX` is required and must not be empty or `/`. Retention now only deletes directories named like snapshots (`20261125T020000Z`) under it.
  - The backup CronJob reads with its own accounts: a Postgres role with read-only access (`backups.database.user`) and a SeaweedFS account that may only read and list the app bucket. The restore Job still uses the Postgres superuser and `rootUser`.
  - The restore Job refuses the unencrypted snapshots written by 1.x. To restore one, for example right after the upgrade, set `backups.restore.allowUnencrypted: true` for that restore. This trusts everyone who could write to the backup bucket.
- **`postgres.initContainers`:** if you set it yourself, keep the chart's `postgres-upgrade` entry in it until the upgrade is done. Copy it from the `values.yaml` of the chart version you install: its image tag is that release's version, and the image is pulled only if the node does not have it yet (`imagePullPolicy: IfNotPresent`).
- **The S3 host only serves downloads.** `s3.ingress.s3Host` now passes only `GET` and `HEAD` to SeaweedFS, through Traefik `IngressRoute`s instead of the main Ingress. If you uploaded or synced files through that host from outside the cluster, use the in-cluster Service or `kubectl port-forward` instead.
- **NetworkPolicies are on by default** (`networkPolicy.enabled`). Each component then accepts connections only from the pods that use it, and the client, the server and the uploads only from the ingress controller. The default selector matches Traefik as shipped with k3s, in `kube-system`. If your ingress controller runs elsewhere, set `networkPolicy.ingressController` before you upgrade, or the site becomes unreachable. Anything else that connects to these pods, such as a Prometheus scraping them, needs its own policy. To keep the old behaviour, set `networkPolicy.enabled: false`. See the [chart README](../helm/localcrag/README.md#network-policies).

### 3. Upgrade

Run `helm upgrade` as usual, or sync in Argo CD. On the first start:

- The Postgres pod's `postgres-upgrade` init container copies the Postgres 17 data from `pgdata` to `18/docker` on the PVC, then Postgres 18 starts.
- The server pod's `db-app-role` init container creates the role `localcrag_app` (`server.database.user`) and hands it the database. With backups enabled, it also creates the backup role `localcrag_backup` (`backups.database.user`).
- **The MinIO Deployment and its PVC `<release>-s3` are deleted.** With Argo CD and pruning turned off, they stay until you delete them.

The Services of the server and the client now also select the release label of their pods, so the old pods leave the Services as soon as the upgrade is applied, and the site is unavailable until the new pods are ready.

The containers now run as non-root users (server 10001, client 101, SeaweedFS 1000, backup and restore 999) with all capabilities dropped, and no pod gets a Kubernetes API token. The server, the client and the backup and restore jobs also have a read-only root filesystem.

Requests other than uploads are capped at 10 MiB. Traefik reads every API request body before passing it on, and uploads larger than 2 MiB are buffered on the Traefik pod's disk. The MinIO console Ingress is gone.

### 4. Check, then clean up

- **Check:** login, an image upload, and a backup run. The new snapshot's files end in `.bin`. If the upgrade of the database fails, the `postgres-upgrade` init container's log says why:
  ```bash
  kubectl -n <ns> logs <release>-postgres-0 -c postgres-upgrade
  ```
  The previous chart version still starts from the untouched Postgres 17 data, with the data as it was before the upgrade.
  A Postgres pod that never became ready is not replaced when you fix the cause, for example with new values. Delete it so the StatefulSet starts a new one: `kubectl -n <ns> delete pod <release>-postgres-0`.
- **Clean up:** once 2.0 has run well for a while, delete the old database copy:
  ```bash
  kubectl -n <ns> exec <release>-postgres-0 -- rm -rf /var/lib/postgresql/pgdata
  ```

## Docker Compose

### 1. Update `.env`

| Variable | Required | Value |
| --- | --- | --- |
| `POSTGRES_APP_PASSWORD` | Yes | Password of the server's database role. URL-safe, e.g. `openssl rand -hex 32`. Compose refuses to start without it. |
| `POSTGRES_APP_USER` | No | Name of that role, default `localcrag_app`. |
| `TOTP_ENCRYPTION_KEY` | Yes, if anyone uses an authenticator app; recommended always | At least 32 characters, e.g. `openssl rand -hex 32`. Keep a copy and never change it. |
| `S3_ENDPOINT` | No | Now defaults to SeaweedFS. Remove the line, or keep `http://seaweedfs:8333`. |
| `FRONTEND_HOST` | Yes | The public URL of the site. The server now refuses to start without it. |
| `S3_PASSWORD` | Yes | Now at least 16 characters; the `seaweedfs_config` service refuses a shorter one. To change it, set the new value and run `docker compose up -d`, which updates SeaweedFS and the server together. |
| `SECRET_KEY` | Yes | Now at least 32 characters, e.g. `openssl rand -hex 32`, unless `FRONTEND_HOST` is a local `http://` address (localhost, a private IP address, a name without a dot). With a new key, everyone stays signed in, and links already mailed keep working. Only the current rate-limit counts are reset, and a repeated activation or reset mail carries a new link instead of the earlier one. |
| `RATE_LIMIT_ENABLED` | No | Replaces `MAIL_RATE_LIMIT_ENABLED`, which is removed. `false` turns off every rate limit; only for test installs. Default `true`. |

**Storage accounts:** the `S3_USER` account may now only read, write and list objects in `S3_BUCKET`, as the server needs; it is no longer a SeaweedFS admin. Anonymous visitors can download objects of `S3_BUCKET` only. If you put other buckets on the bundled SeaweedFS, they are no longer publicly readable, and `S3_USER` cannot reach them.

**Automatic updates:** `docker-compose.yml` now pins the LocalCrag version, and Watchtower runs only when you enable it.
- **To keep updating automatically**, set both:
  ```bash
  COMPOSE_PROFILES=autoupdate
  LOCALCRAG_VERSION=latest
  ```
- **Otherwise**, remove the old Watchtower container after the upgrade:
  ```bash
  docker rm -f <COMPOSE_PROJECT_NAME>_watchtower
  ```

### 2. Check your reverse proxy

Only two ports are published now, both bound to `127.0.0.1`: the client (4200) and SeaweedFS (8333). The API (5000) and the SeaweedFS filer UI (8888) are no longer published at all.
- **If something on the server called the API on `localhost:5000`** (a monitoring check, a script), point it at `localhost:4200`, which serves the same `/api/...` paths, for example `curl localhost:4200/api/health`.
- **If you used the filer UI on port 8888,** start it with the override file when you need it, see [Object storage](./docker-compose-installation.md#object-storage).
- **If visitors reached a port directly,** put a reverse proxy with HTTPS on the same server first.
- **The S3 host should only pass downloads.** Add `limit_except GET HEAD { deny all; }` to its `location`, as in the [Nginx example](./docker-compose-installation.md#configure-nginx), and drop its `client_max_body_size`. Browsers only download from this host; the server writes to SeaweedFS over the Docker network. With another proxy, allow only `GET` and `HEAD` there too.
- **The proxy must point at SeaweedFS (8333)** for the S3 host, and send `X-Forwarded-For`. The [installation guide](./docker-compose-installation.md#example-deployment-on-ubuntu-server) has an Nginx example. Without `X-Forwarded-For`, all visitors share one rate limit for login, password reset and sign-up.

### 3. Upgrade

```bash
git pull
docker compose pull
docker compose up -d
```

On this first start, two one-shot services run before the server:

- `database_upgrade` copies the Postgres 17 data from the `database` volume to the new `postgresql` volume.
- `database_app_role` creates the server's role and hands it the database.

Every container now runs without Linux capabilities, cannot gain privileges, and has a read-only root filesystem. Postgres runs as its `postgres` user (999) and SeaweedFS as its `seaweed` user (1000) from the start, so they no longer change the owner of their volumes. If SeaweedFS stops with permission errors on `/data`, its volume was created by a SeaweedFS version that did not fix the owner itself; fix it once with `docker run --rm -v <COMPOSE_PROJECT_NAME>_seaweedfs:/data busybox chown -R 1000:1000 /data`. The client container no longer shares a network with Postgres and SeaweedFS.

If the upgrade of the database fails, `docker compose logs database_upgrade` says why. One message means Postgres 17 is still running or did not shut down cleanly. In that case, run `docker compose stop database`, then `docker compose up -d` again.

### 4. Check, then clean up

- **Check:** login and an image upload.
- **Clean up:** once 2.0 has run well for a while, delete the volumes Compose no longer uses:
  ```bash
  docker volume rm <COMPOSE_PROJECT_NAME>_database   # Postgres 17 data
  docker volume rm <COMPOSE_PROJECT_NAME>_storage    # MinIO, if your installation had it
  ```

## Changes your users notice

- **Sessions:** everyone stays signed in.
- **Turning off two-factor authentication and deleting the account** need the password. Accounts without a password confirm with a passkey, which they also need to set a password.
- **Sensitive account changes need a second-factor code** on accounts with an authenticator app or email codes. Besides the password, these changes ask for a current code: adding or deleting a passkey, changing or removing the password, changing the email address, turning email codes off, and deleting the account. Replacing or turning off the authenticator app still needs a code from that app.
- **Mentions:** a user can newly notify at most 30 people per hour through mentions. Mentions past that are still saved but send no notification. Moderators, admins and the superadmin are exempt. Everyone can turn off the mention mail in their account settings.
- **Unactivated accounts** are deleted a week after their last activation mail. The first daily run after the upgrade, at 04:15 UTC, removes those that are older already.
- **Moderators** can no longer change the instance settings, which are now admin-only. Rock Explorer changes and topo quality are moderator-only; members can still view the Rock Explorer.
- **User names** may contain only letters and separators. Existing names stay until the profile is saved next.
