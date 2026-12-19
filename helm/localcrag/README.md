# LocalCrag Helm chart

## Deprecation notice

LocalCrag stores uploads in an S3-compatible object store. That used to be **MinIO**, which is discontinued. This chart version still deploys MinIO by default so existing clusters keep the same Service/PVC names and data, and it also deploys **SeaweedFS** beside it so you can copy files and switch the app with `s3.backend`. Once the switch has proven itself, `s3.minioEnabled: false` uninstalls MinIO and deletes its PVC to reclaim the storage; a later chart release drops MinIO regardless. Migration steps: [MIGRATION-MINIO-SEAWEEDFS.md](./MIGRATION-MINIO-SEAWEEDFS.md).

## Upgrade notes

- **Storage console:** the MinIO console Ingress is now off by default, because its login is the storage root account. To keep it public, set `s3.ingress.consoleEnabled: true`; otherwise use `kubectl port-forward svc/<release>-s3-console 9001:9001`.
- **SeaweedFS app account:** with `s3.backend: seaweedfs` the server no longer uses `rootUser` / `rootPassword`. Add `appS3User` / `appS3Password` to the Secret before upgrading (see [the Secret](#2-create-the-secret-required)); the upgrade stops with a message naming the missing key otherwise. Releases still on `backend: minio` need nothing yet.
- **Database role:** the server now connects to Postgres with its own role (`server.database.user`, default `localcrag_app`) instead of the superuser `postgres.auth.username`. Add `APP_DB_PASSWORD` to the Secret before upgrading; the upgrade stops with a message naming the key otherwise. Use a URL-safe value, e.g. `openssl rand -hex 32`. On every start, the server pod's `db-app-role` init container creates the role and hands it the database and its tables. The superuser stays in use only for that init container and the backup and restore jobs.
- **Server environment:** the server no longer loads every key of the Secret (`envFrom`), so it stops seeing the storage admin and backup credentials. It reads the keys listed under [Required Secret Keys](#required-secret-keys). Any other variable you kept in the Secret for the server is no longer passed on.
- **Security contexts:** the server (uid 10001), client (uid 101) and SeaweedFS (uid 1000) now run as non-root users. Server and client also have a read-only root filesystem with an `emptyDir` at `/tmp`. Every container of this chart drops all Linux capabilities and runs with the `RuntimeDefault` seccomp profile. The client needs a client image from this release or later, which writes its nginx config to `/tmp`. Pinning `client.image.tag` to an older image makes the client fail to start.

## Installation

### 1. Create your values file

The default `values.yaml` contains environment-agnostic defaults with **empty strings for required values**. You must create your own values file to override these.

Create a file (e.g., `my-values.yaml`) with at minimum the following required configuration:

```yaml
# REQUIRED: Secret name containing all credentials
existingSecret:
  name: "localcrag-secrets"  # Name of your Kubernetes Secret

# REQUIRED: Secret names for subcharts (typically the same as above)
postgres:
  auth:
    existingSecret: "localcrag-secrets"

# REQUIRED: SMTP configuration for sending emails
smtp:
  host: "smtp.gmail.com"       # Your SMTP server hostname
  port: "587"                  # SMTP port (587 for STARTTLS, 465 for SSL)
  type: "starttls"             # Connection type: "starttls", "ssl", or "plain"

# REQUIRED: Email address used as sender for system emails
systemEmail: "noreply@example.com"

# REQUIRED: Public URL of your frontend application (with trailing slash)
server:
  frontendHost: "https://localcrag.example.com/"
  # Optional: Sentry (disabled by default)
  # sentryEnabled: true
  # sentryDsn: "https://examplePublicKey@o0.ingest.sentry.io/0"

# REQUIRED: S3 / SeaweedFS configuration
appS3:
  # Public URL for accessing S3 objects
  accessEndpoint: "https://s3.example.com"

s3:
  # Secret for S3 credentials (same as above in typical setup)
  existingSecret: "localcrag-secrets"
  
  # Public hostnames for the S3 endpoints exposed via Ingress
  ingress:
    s3Host: "s3.example.com"           # Public hostname for S3 API
    # The MinIO console is not published by default; its login is the storage root account.
    # Use `kubectl port-forward svc/<release>-s3-console 9001:9001`, or set consoleEnabled: true
    # and consoleHost to publish it. The SeaweedFS filer UI is unauthenticated and stays internal.

# REQUIRED: Ingress configuration
client:
  ingress:
    host: "localcrag.example.com"        # Public hostname for your application
    clusterIssuer: "letsencrypt-prod"    # cert-manager ClusterIssuer name
```

**Note:** These are the minimal required values. You can override any other value from `values.yaml` in your custom file.

### 2. Create the Secret (required)

This chart **does not create Secrets**. You must create a Kubernetes Secret before installing the chart and explicitly configure it in your values file.

#### Secret Configuration

You must set three secret references in your values file:

1. **`existingSecret.name`** - Secret for the main application (server)
2. **`postgres.auth.existingSecret`** - Secret for PostgreSQL credentials
3. **`s3.existingSecret`** - Secret for S3 credentials (SeaweedFS, or MinIO while migrating)

**Typical setup:** Use the same secret for all three (recommended for simplicity):
```yaml
existingSecret:
  name: "localcrag-secrets"
postgres:
  auth:
    existingSecret: "localcrag-secrets"
s3:
  existingSecret: "localcrag-secrets"
```

**Advanced setup:** You can use different secrets for each component if needed:
```yaml
existingSecret:
  name: "localcrag-app-secrets"
postgres:
  auth:
    existingSecret: "localcrag-db-secrets"
s3:
  existingSecret: "localcrag-s3-secrets"
```

#### Recommended Secret Naming

A common pattern is to use `<release-name>-secrets`. For example:
- If your release is `localcrag`, use `localcrag-secrets`
- If your release is `myapp`, use `myapp-secrets`

You can override this by setting `existingSecret.name` in your values file.

#### Required Secret Keys

The Secret must include the following keys:

- `POSTGRES_PASSWORD` (the Postgres superuser; the server does not use it)
- `APP_DB_PASSWORD` (the server's own database role `server.database.user`; URL-safe, e.g. `openssl rand -hex 32`)
- `SECRET_KEY`
- `TOTP_ENCRYPTION_KEY` (encrypts authenticator secrets; at least 32 characters, e.g. `openssl rand -hex 32`; do not change it later)
- `SESSION_COOKIE_SECURE` / `SESSION_COOKIE_SAMESITE` (`SESSION_COOKIE_SECURE` must be `true` behind HTTPS; use `false` only for local HTTP)
- `SMTP_USER`
- `SMTP_PASSWORD`
- `SUPERADMIN_FIRSTNAME`
- `SUPERADMIN_LASTNAME`
- `SUPERADMIN_EMAIL`
- `rootUser` (storage admin account: MinIO root user, SeaweedFS admin access key; used by the backup, restore and migration jobs)
- `rootPassword` (storage admin account secret)
- `appS3User` / `appS3Password` (the server's own SeaweedFS account, limited to reading, writing and listing objects in `appS3.bucket`; required when `s3.backend: seaweedfs`, must differ from `rootUser` / `rootPassword`)

The server container does not get the whole Secret. It reads only `APP_DB_PASSWORD`, `SECRET_KEY`, `TOTP_ENCRYPTION_KEY`, `SMTP_USER`, `SMTP_PASSWORD`, the `SUPERADMIN_*` keys and its storage account, plus these optional settings if present: `SESSION_COOKIE_SECURE`, `SESSION_COOKIE_SAMESITE`, `S3_REGION`, `MAIL_RATE_LIMIT_ENABLED`, `UPLOAD_TMP_DIR`, and `SENTRY_ENABLED` / `SENTRY_DSN` when `server.sentryEnabled` is off. If your Secret uses other key names for the secrets, map them with `existingSecret.keys.appDbPassword`, `secretKey`, `totpEncryptionKey`, `smtpUser`, `smtpPassword`, `superadminFirstname`, `superadminLastname` and `superadminEmail`. The Postgres superuser password (`POSTGRES_PASSWORD`) goes only to the `db-app-role` init container (key `postgres.auth.secretKeys.adminPasswordKey`) and the backup and restore jobs (key `existingSecret.keys.postgresPassword`).

Create a file (e.g., `localcrag-secrets.yaml`):

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: localcrag-secrets  # Use your chosen secret name
  namespace: <your-namespace>
type: Opaque
stringData:
  # Postgres
  POSTGRES_PASSWORD: "changeme"
  APP_DB_PASSWORD: "changeme-hex-only"

  # LocalCrag server
  SECRET_KEY: "changeme"
  TOTP_ENCRYPTION_KEY: "changeme-to-openssl-rand-hex-32-output"
  SESSION_COOKIE_SECURE: "true"
  SESSION_COOKIE_SAMESITE: "Lax"

  # S3 admin account (MinIO root / SeaweedFS admin; backups, restore, migration)
  rootUser: "localcrag"
  rootPassword: "changeme"
  # The server's own SeaweedFS account, limited to the app bucket
  appS3User: "localcrag-app"
  appS3Password: "changeme-too"

  # SMTP auth
  SMTP_USER: "noreply@example.com"
  SMTP_PASSWORD: "changeme"

  # First user created by the server
  SUPERADMIN_FIRSTNAME: "Admin"
  SUPERADMIN_LASTNAME: "User"
  SUPERADMIN_EMAIL: "admin@example.com"

  # Backup S3 destination (optional - only needed if backups.enabled=true)
  BACKUP_S3_ENDPOINT: "https://s3.example.com"     # Your S3-compatible endpoint
  BACKUP_S3_BUCKET: "localcrag-backups"
  BACKUP_S3_PREFIX: "localcrag"                    # Optional
  BACKUP_S3_ACCESS_KEY: "changeme"
  BACKUP_S3_SECRET_KEY: "changeme"
```

Apply the secret:

```bash
kubectl apply -f localcrag-secrets.yaml -n <my-namespace>
```

**Note:** The chart maps the storage credentials to LocalCrag's expected `S3_USER`/`S3_PASSWORD` environment variables: `appS3User`/`appS3Password` with `s3.backend: seaweedfs`, `rootUser`/`rootPassword` while MinIO is still the backend. With SeaweedFS, `helm install`/`upgrade` fails with a message naming the missing key if the app account is not in the Secret.

### 3. Install the chart

```bash
helm install localcrag ./helm/localcrag \
  -f my-values.yaml \
  -n <my-namespace>
```

Or upgrade an existing installation:

```bash
helm upgrade localcrag ./helm/localcrag \
  -f my-values.yaml \
  -n <my-namespace>
```

**Alternative:** You can also use `--set` flags to override values from the command line:

```bash
helm install localcrag ./helm/localcrag \
  -f my-values.yaml \
  -n <my-namespace> \
  --set existingSecret.name=my-custom-secret \
  --set postgres.auth.existingSecret=my-custom-secret \
  --set s3.existingSecret=my-custom-secret
```

## Network policies (optional)

With `networkPolicy.enabled: true` the chart adds NetworkPolicies so that each component accepts connections only from the pods that use it:

| Component | Accepts connections from |
| --- | --- |
| client (4200) | the ingress controller |
| server (5000) | the ingress controller, the client |
| Postgres (5432) | the server, the backup and restore jobs |
| SeaweedFS (8333 S3, 9340 status) | the ingress controller (S3 only), the server, the backup, restore and migration jobs |
| MinIO (9000 S3, 9001 console) | the ingress controller (console only when `s3.ingress.consoleEnabled`), the server, the storage jobs |

Outgoing traffic is not restricted. The policies only take effect with a CNI that enforces them (Calico, Cilium, or the kube-router controller built into k3s).

`networkPolicy.ingressController` selects the ingress controller's pods. The defaults match Traefik as shipped with k3s (namespace `kube-system`, label `app.kubernetes.io/name: traefik`). If your controller runs elsewhere, set both selectors, or the site becomes unreachable:

```yaml
networkPolicy:
  enabled: true
  ingressController:
    namespaceSelector:
      matchLabels:
        kubernetes.io/metadata.name: traefik
    podSelector:
      matchLabels:
        app.kubernetes.io/name: traefik
```

Anything else that talks to these pods needs its own policy, for example a Prometheus that scrapes them.

## Backups (optional)

This chart can create a **CronJob** that backs up both:

- Postgres (logical dump via `pg_dump`)
- Object storage (bucket copy via rclone, streamed between the two endpoints)

The backup job bundles both database and files into a single snapshot per run.

The CronJob uses `backups.image` (default `ghcr.io/localcrag/localcrag-backup` at the app version, same as the client and server). The image is built from `postgres:${postgres.image.tag}` so `pg_dump` matches the database shipped with the chart. If you change `postgres.image.tag`, build or supply a backup image from that Postgres version and set `backups.image.tag` to it. The tag is the backup image version, not the Postgres version.

### Enable backups

To enable backups, set `backups.enabled=true` in your values file:

```yaml
backups:
  enabled: true
```

### Provide S3(-compatible) credentials

The backup CronJob reads destination credentials from the **same Secret as the app** (`existingSecret.name`).

Required keys in that Secret when backups are enabled:

- `BACKUP_S3_BUCKET` (required)
- `BACKUP_S3_ACCESS_KEY` (required)
- `BACKUP_S3_SECRET_KEY` (required)
- `BACKUP_S3_ENDPOINT` (S3-compatible endpoint URL)

Optional keys:

- `BACKUP_S3_PREFIX` (path prefix within the bucket)

You can change those key names via `backups.target.secretKeys.*`.

Example (add these keys to your existing `localcrag-secrets` Secret):

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: localcrag-secrets
  namespace: localcrag
type: Opaque
stringData:
  # ...existing keys...

  BACKUP_S3_ENDPOINT: "https://s3.example.com"       # Your S3-compatible endpoint
  BACKUP_S3_BUCKET: "localcrag-backups"
  BACKUP_S3_PREFIX: "localcrag"
  BACKUP_S3_ACCESS_KEY: "..."
  BACKUP_S3_SECRET_KEY: "..."
```

### Schedule

The backup CronJob runs on a single schedule (default: `0 2 * * *` - daily at 2 AM UTC):

```yaml
backups:
  schedule: "0 2 * * *"
```

Each run creates a timestamped snapshot containing both the Postgres dump and object-storage files.

### Where backups land

All backups for a single run are stored together in a timestamped snapshot directory:

- `s3://<bucket>/<prefix>/<timestamp>/postgres/<database>.sql.gz`
- `s3://<bucket>/<prefix>/<timestamp>/files/<app-bucket>/...`

Retention is applied at the snapshot level. Snapshots written by earlier chart versions keep the object files under `minio/<app-bucket>/`. New runs write them under `files/<app-bucket>/`. Older snapshots stay restorable until retention deletes the whole timestamp directory.

### Restore a snapshot

Restore is a one-shot **Job**, rendered only when `backups.restore.enabled` is `true`. It does not run on a schedule. Kubernetes starts it when the Job object is created and does not start it again on a later upgrade unless `backups.restore.snapshot` changes.

The Job replaces the live database from `<snapshot>/postgres/<database>.sql.gz`: it terminates other connections, drops the database, creates it again, and loads the dump. The Postgres user from this chart must be allowed to do that (the user created with the cluster can). With `backups.restore.files` left at `true`, the Job also makes the app bucket match the snapshot and **deletes objects that are not in the snapshot**. Current snapshots are read from `files/<bucket>/`. Snapshots from earlier chart versions are read from `minio/<bucket>/`.

While restore is enabled, the backup CronJob is suspended and the server deployment is scaled to 0. Suspending backups keeps a scheduled run from writing a half-restored snapshot or from pruning the snapshot you are restoring. Scaling the server down keeps the API from connecting while the database is replaced. The upgrade that sets `backups.restore.enabled` back to `false` scales the server to 1 again and resumes the CronJob.

```yaml
backups:
  restore:
    enabled: true
    snapshot: "20261125T020000Z"   # directory name under the backup prefix
    database: true                 # replace Postgres
    files: true                    # sync object storage
```

```bash
helm upgrade localcrag ./helm/localcrag -f my-values.yaml -n <namespace>
kubectl -n <namespace> logs job/localcrag-restore-20261125t020000z --follow
```

The snapshot name is the UTC timestamp printed by the backup as `Bundled backup snapshot:`.

After the Job succeeds, set `backups.restore.enabled` back to `false` and upgrade again. That resumes backups, scales the server back to 1, and removes the restore Job.

If the Job fails, delete it and upgrade again so Kubernetes can create a fresh one:

```bash
kubectl -n <namespace> delete job localcrag-restore-20261125t020000z
helm upgrade localcrag ./helm/localcrag -f my-values.yaml -n <namespace>
```

`backups.restore.enabled=true` without a snapshot name of the form `20261125T020000Z` fails chart rendering. Set `files: false` only when the snapshot has a database dump and no object files. Setting both `database` and `files` to `false` also fails rendering.

## Monitoring backups with Prometheus (recommended)

When backups are enabled, it's **highly recommended** to deploy alerting rules to monitor backup job failures.

### Deploy backup monitoring alerts

If you're using the Prometheus Operator (kube-prometheus-stack), create the following `PrometheusRule` resource:

```yaml
apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: localcrag-backup-alerts
  namespace: monitoring
  labels:
    release: monitoring
spec:
  groups:
    - name: localcrag.backup
      interval: 60s
      rules:
        - alert: CronJobStatusFailed
          expr: |
            (
              max by(cronjob, namespace) (
                label_replace(
                  kube_job_created{job_name=~".*backup.*"}
                    * on(job_name, namespace) group_left()
                    (kube_job_status_failed{job_name=~".*backup.*"} > 0),
                  "cronjob", "$1", "job_name", "^(.+)-[0-9]+$"
                )
              )
              >
              max by(cronjob, namespace) (
                label_replace(
                  kube_job_created{job_name=~".*backup.*"}
                    * on(job_name, namespace) group_left()
                    (kube_job_status_succeeded{job_name=~".*backup.*"} > 0),
                  "cronjob", "$1", "job_name", "^(.+)-[0-9]+$"
                )
              )
            )
            or
            (
              max by(cronjob, namespace) (
                label_replace(
                  kube_job_created{job_name=~".*backup.*"}
                    * on(job_name, namespace) group_left()
                    (kube_job_status_failed{job_name=~".*backup.*"} > 0),
                  "cronjob", "$1", "job_name", "^(.+)-[0-9]+$"
                )
              )
              unless
              max by(cronjob, namespace) (
                label_replace(
                  kube_job_created{job_name=~".*backup.*"}
                    * on(job_name, namespace) group_left()
                    (kube_job_status_succeeded{job_name=~".*backup.*"} > 0),
                  "cronjob", "$1", "job_name", "^(.+)-[0-9]+$"
                )
              )
            )
          labels:
            component: backup
          for: 1m
          annotations:
            description: 'Backup CronJob {{ $labels.job_name }} in namespace {{ $labels.namespace }} has failed.'
```

**Note**: Adjust the `namespace` and `labels.release` to match your Prometheus Operator installation. The alert triggers when any backup job (matching the pattern `.*-backup-.*`) fails and remains in a failed state for more than 1 minute. Make sure to also configure your alertmanager to notify you of such critical alerts.

