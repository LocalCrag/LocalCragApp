# LocalCrag Helm chart

LocalCrag stores uploads in SeaweedFS, an S3-compatible object store that this chart deploys.

## Upgrade notes

Upgrading from LocalCrag 1.x? Follow the [2.0 upgrade guide](../../docs/upgrade-to-v2.md); the notes below are the chart's part of it.

- **MinIO removed:** this chart no longer deploys MinIO or the jobs that copied its files to SeaweedFS. If your release still serves uploads from MinIO, migrate them on LocalCrag 1.80.0 first, following [that release's migration guide](https://github.com/LocalCrag/LocalCragApp/blob/v1.80.0/helm/localcrag/MIGRATION-MINIO-SEAWEEDFS.md). Upgrading deletes the MinIO Deployment and its PVC `<release>-s3`. To make sure that never happens to uploads that are still in MinIO, the chart only installs with `s3.backend: seaweedfs` set; your values have that once you've switched. Leftover MinIO settings in your values (`s3.minioEnabled`, `s3.existingSecret`, `s3.ingress.consoleEnabled`, `consoleHost`, `s3.diskSpace`) are ignored. With Argo CD and pruning off, delete the old MinIO resources yourself.
- **SeaweedFS app account:** the server no longer uses `rootUser` / `rootPassword`. Add `appS3User` / `appS3Password` to the Secret before upgrading (see [the Secret](#2-create-the-secret-required)); the upgrade stops with a message naming the missing key otherwise.
- **Database role:** the server now connects to Postgres with its own role (`server.database.user`, default `localcrag_app`) instead of the superuser `postgres.auth.username`. Add `APP_DB_PASSWORD` to the Secret before upgrading; the upgrade stops with a message naming the key otherwise. Use a URL-safe value, e.g. `openssl rand -hex 32`. On every start, the server pod's `db-app-role` init container creates the role and hands it the database and its tables. The superuser stays in use only for that init container and the restore job.
- **Read-only backup accounts:** with backups enabled (the default), the backup CronJob no longer uses the Postgres superuser and `rootUser`. Add `BACKUP_DB_PASSWORD` and `backupS3User` / `backupS3Password` to the Secret before upgrading (see [Read-only accounts](#read-only-accounts)); the upgrade stops with a message naming the missing key otherwise.
- **Session cookies:** the server no longer starts with `SESSION_COOKIE_SECURE=false` in the Secret while `server.frontendHost` starts with `https://`. Remove the key or set it to `true`.
- **Postgres 18:** the chart now runs Postgres 18 (`postgres.image.tag`), which keeps its data in `18/docker` on the PVC instead of `pgdata`. On the first start, the Postgres pod's `postgres-upgrade` init container copies the Postgres 17 data over with `pg_upgrade`. Before the upgrade, make sure the PVC has room for a second copy of the database (uploads are not part of it). The Postgres 17 data stays in `pgdata` as a fallback: if the init container fails, its log says why, and the previous chart version still starts from it, with the data as it was before the upgrade. Once the new version has run well, delete it with `kubectl -n <ns> exec <release>-postgres-0 -- rm -rf /var/lib/postgresql/pgdata`. If you override `postgres.initContainers`, keep the `postgres-upgrade` entry until the upgrade is done, with the image tag from this chart version's `values.yaml` (each release publishes the upgrade image under its own version). Backups need the backup image of this release, whose `pg_dump` matches Postgres 18; an older one cannot dump the new database.
- **Server environment:** the server no longer loads every key of the Secret (`envFrom`), so it stops seeing the storage admin and backup credentials. It reads the keys listed under [Required Secret Keys](#required-secret-keys). Any other variable you kept in the Secret for the server is no longer passed on.
- **Security contexts:** the server (uid 10001), client (uid 101), SeaweedFS (uid 1000) and the backup and restore jobs (uid 999) now run as non-root users. Server, client and the jobs also have a read-only root filesystem with an `emptyDir` at `/tmp`. Every container of this chart drops all Linux capabilities and runs with the `RuntimeDefault` seccomp profile, and no pod gets a Kubernetes API token (`automountServiceAccountToken: false`). The client needs a client image from this release or later, which writes its nginx config to `/tmp`. Pinning `client.image.tag` to an older image makes the client fail to start.
- **Security headers:** every ingress now sends `Strict-Transport-Security` (one year), `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy` through a Traefik middleware. The chart already redirected HTTP to HTTPS; with HSTS, browsers also remember that for a year. If a host might have to serve plain HTTP again, set `client.ingress.hsts.enabled: false` before upgrading. See [Security headers](#security-headers).
- **Orphaned uploads are deleted:** a daily job now deletes objects in the app bucket (`appS3.bucket`) that no file in the database references and that are older than 7 days. These are leftovers of interrupted uploads, which no storage limit counted. Deleting is permanent. If the bucket also holds data that LocalCrag did not upload, set `server.orphanSweep.enabled: false` before upgrading, or move that data to another bucket. The job deletes nothing and logs an error when more than 20% of the objects are unreferenced or the database holds no files. After restoring an older database backup without the matching files, set `server.orphanSweep.enabled: false` until you have checked the bucket: uploads made after that backup are unreferenced and are deleted once they are 7 days old. A restore with `backups.restore.files: true` makes the bucket match the snapshot, so it needs no extra step.
- **Public S3 host is download-only:** `s3.ingress.s3Host` is now served by two Traefik `IngressRoute`s (`<release>-s3` for HTTP, `<release>-s3-tls` for HTTPS) that pass only `GET` and `HEAD` to SeaweedFS; every other method gets Traefik's `404`. The host stays on the main ingress's certificate. Anything that wrote to the bucket through the public host must use the in-cluster Service `<release>-seaweedfs:8333` instead; the server, backups and restore already do. See [Storage host](#storage-host).
- **Ingress class:** the chart's Ingresses now set `ingressClassName: traefik` (`client.ingress.className`), so a cluster whose default class belongs to another controller no longer serves them without the Traefik middlewares. Traefik on k3s uses that class name, so k3s installs need no change. If your Traefik's IngressClass has another name (`kubectl get ingressclass`), set `client.ingress.className` to it before upgrading, or Traefik stops serving the site. See [Ingress controller](#ingress-controller).
- **Secret lengths:** `SECRET_KEY` must have at least 32 characters, and `rootPassword`, `appS3Password` and `backupS3Password` at least 16. `helm upgrade` stops with a message naming a shorter key, SeaweedFS's `render-s3-config` init container refuses a short storage key (also under Argo CD), and the server refuses a short `SECRET_KEY` or storage password when `server.frontendHost` starts with `https://`. Values made with `openssl rand -hex 32`, as below, have 64.
- **Image pinning:** third-party images (Postgres, SeaweedFS and the busybox init containers) are pinned by digest (`tag@sha256:…`). The busybox image moved from the templates to `busybox.image`. Server and client now default to `pullPolicy: IfNotPresent`, because release tags never move. If you point `server.image.tag` or `client.image.tag` at a moving tag such as `latest` or `next`, also set their `pullPolicy: Always`. If you override `postgres.image.tag`, the digest is optional.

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
  port: "587"                  # SMTP port (587 for STARTTLS, 465 for SMTPS)
  type: "starttls"             # Connection type: "smtps", "starttls", "plain", or "disabled" (sends no emails)

# REQUIRED: Email address used as sender for system emails
systemEmail: "noreply@example.com"

# REQUIRED: Public URL of your frontend application (with trailing slash)
server:
  frontendHost: "https://localcrag.example.com/"
  # Optional: Sentry (disabled by default)
  # sentryEnabled: true
  # sentryDsn: "https://examplePublicKey@o0.ingest.sentry.io/0"
  # Optional: upload limits for users who are not moderators (defaults shown, 0 = off)
  # uploadLimits:
  #   pendingBytes: "4Gi"
  #   ratePerHour: 60
  #   maxFilesPerRequest: 20
  # Optional: daily deletion of objects in the app bucket that no file in the database
  # references and that are older than minAgeDays (defaults shown). Set enabled: false
  # if the app bucket also holds data that LocalCrag did not upload.
  # orphanSweep:
  #   enabled: true
  #   minAgeDays: 7
  #   maxPercent: 20
  # Optional: rate limits on login, two-factor and mail endpoints (on by default).
  # false turns off every limit; only for test installs.
  # rateLimitEnabled: true

# REQUIRED: S3 / SeaweedFS configuration
appS3:
  # Public URL for accessing S3 objects
  accessEndpoint: "https://s3.example.com"

s3:
  # Must be seaweedfs (see the upgrade notes above)
  backend: seaweedfs
  # Public hostname for the S3 API, exposed via Ingress. The SeaweedFS filer UI is
  # unauthenticated and stays internal (kubectl port-forward).
  ingress:
    s3Host: "s3.example.com"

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

You must set two secret references in your values file:

1. **`existingSecret.name`** - Secret for the application: server, SeaweedFS, backups
2. **`postgres.auth.existingSecret`** - Secret for PostgreSQL credentials

**Typical setup:** Use the same secret for both (recommended for simplicity):
```yaml
existingSecret:
  name: "localcrag-secrets"
postgres:
  auth:
    existingSecret: "localcrag-secrets"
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
- `SESSION_COOKIE_SECURE` / `SESSION_COOKIE_SAMESITE` (optional; `SESSION_COOKIE_SECURE` defaults to `true`, and the server refuses `false` when `server.frontendHost` starts with `https://`)
- `SMTP_USER`
- `SMTP_PASSWORD`
- `SUPERADMIN_FIRSTNAME`
- `SUPERADMIN_LASTNAME`
- `SUPERADMIN_EMAIL`
- `rootUser` (SeaweedFS admin access key; used by the restore job)
- `rootPassword` (storage admin account secret)
- `appS3User` / `appS3Password` (the server's own SeaweedFS account, limited to reading, writing and listing objects in `appS3.bucket`; must differ from `rootUser` / `rootPassword`)
- With backups enabled: `BACKUP_DB_PASSWORD` and `backupS3User` / `backupS3Password` (the backup CronJob's read-only accounts, see [Read-only accounts](#read-only-accounts)), plus the backup target keys under [Backups](#backups-optional)

The server container does not get the whole Secret. It reads only `APP_DB_PASSWORD`, `SECRET_KEY`, `TOTP_ENCRYPTION_KEY`, `SMTP_USER`, `SMTP_PASSWORD`, the `SUPERADMIN_*` keys and its storage account, plus these optional settings if present: `SESSION_COOKIE_SECURE`, `SESSION_COOKIE_SAMESITE`, `S3_REGION`, `UPLOAD_TMP_DIR`, and `SENTRY_ENABLED` / `SENTRY_DSN` when `server.sentryEnabled` is off. If your Secret uses other key names for the secrets, map them with `existingSecret.keys.appDbPassword`, `secretKey`, `totpEncryptionKey`, `smtpUser`, `smtpPassword`, `superadminFirstname`, `superadminLastname` and `superadminEmail`. The Postgres superuser password (`POSTGRES_PASSWORD`) goes only to the `db-app-role` init container (key `postgres.auth.secretKeys.adminPasswordKey`) and the restore job (key `existingSecret.keys.postgresPassword`).

Create a file (e.g., `localcrag-secrets.yaml`). Fill in every empty value before you apply it. Generate each password and key with its own run of `openssl rand -hex 32`; hex output is URL-safe, which `APP_DB_PASSWORD` needs.

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: localcrag-secrets  # Use your chosen secret name
  namespace: <your-namespace>
type: Opaque
stringData:
  # Postgres
  POSTGRES_PASSWORD: ""                            # openssl rand -hex 32
  APP_DB_PASSWORD: ""                              # openssl rand -hex 32 (URL-safe)

  # LocalCrag server
  SECRET_KEY: ""                                   # openssl rand -hex 32
  TOTP_ENCRYPTION_KEY: ""                          # openssl rand -hex 32; do not change it later
  SESSION_COOKIE_SECURE: "true"
  SESSION_COOKIE_SAMESITE: "Lax"

  # SeaweedFS admin account (restore)
  rootUser: "localcrag"
  rootPassword: ""                                 # openssl rand -hex 32
  # The server's own SeaweedFS account, limited to the app bucket
  appS3User: "localcrag-app"
  appS3Password: ""                                # openssl rand -hex 32

  # SMTP auth
  SMTP_USER: "noreply@example.com"
  SMTP_PASSWORD: ""                                # From your mail provider

  # First user created by the server
  SUPERADMIN_FIRSTNAME: "Admin"
  SUPERADMIN_LASTNAME: "User"
  SUPERADMIN_EMAIL: "admin@example.com"

  # Backup S3 destination (only needed if backups.enabled=true)
  BACKUP_S3_ENDPOINT: "https://s3.example.com"     # Your S3-compatible endpoint
  BACKUP_S3_BUCKET: "localcrag-backups"
  BACKUP_S3_PREFIX: "localcrag"                    # Directory for this installation's snapshots
  BACKUP_S3_ACCESS_KEY: ""                         # From your backup storage provider
  BACKUP_S3_SECRET_KEY: ""                         # From your backup storage provider
  BACKUP_ENCRYPTION_PASSWORD: ""                   # openssl rand -base64 32; keep a copy outside the cluster
  # Read-only accounts of the backup CronJob (only needed if backups.enabled=true)
  BACKUP_DB_PASSWORD: ""                           # openssl rand -hex 32
  backupS3User: "localcrag-backup"
  backupS3Password: ""                             # openssl rand -hex 32
```

`helm install`/`upgrade` fails when one of these passwords or keys still starts with `changeme`, and the server refuses to start when `SECRET_KEY`, `TOTP_ENCRYPTION_KEY`, `SMTP_PASSWORD` or its storage password does. It also fails when `SECRET_KEY` is shorter than 32 characters or `rootPassword`, `appS3Password` or `backupS3Password` is shorter than 16; the SeaweedFS pod's `render-s3-config` init container and the server check the same at startup.

Apply the secret:

```bash
kubectl apply -f localcrag-secrets.yaml -n <my-namespace>
```

**Note:** The chart passes `appS3User`/`appS3Password` to the server as LocalCrag's `S3_USER`/`S3_PASSWORD`. `helm install`/`upgrade` fails with a message naming the missing key if the app account is not in the Secret.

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
  --set postgres.auth.existingSecret=my-custom-secret
```

## Storage host

Browsers load uploaded files from `s3.ingress.s3Host` (`appS3.accessEndpoint`) with anonymous `GET` and `HEAD` requests. The server, the backup CronJob and the restore Job talk to SeaweedFS through its in-cluster Service. So the public host passes only `GET` and `HEAD` on: a plain Ingress cannot match HTTP methods, so the chart routes the host with two Traefik `IngressRoute`s, `<release>-s3` (HTTP, redirected to HTTPS) and `<release>-s3-tls` (HTTPS, with the certificate of the main ingress, which still lists the host for cert-manager). Uploads, deletes, listings and admin calls from the internet get Traefik's `404`, even with valid storage credentials.

## Security headers

All ingresses of the chart (client, `www.` redirect, API and S3 host) use a Traefik `headers` middleware, `<release>-security-headers`. It sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: strict-origin-when-cross-origin`. API calls go from Traefik straight to the server, so this middleware is what gives them these headers. The client's nginx sets the same headers and the Content-Security-Policy for the app itself.

The middleware also sends `Strict-Transport-Security: max-age=31536000` on HTTPS responses. Once a browser has seen it, it refuses plain HTTP for the host for that long, so turn it on only when the host stays on HTTPS. Configure it under `client.ingress.hsts`:

```yaml
client:
  ingress:
    hsts:
      enabled: true            # false: no Strict-Transport-Security header
      maxAge: 31536000         # seconds (one year)
      includeSubDomains: false # true: also every subdomain of the host
      preload: false           # true: adds "preload", for hstspreload.org
```

Leave `includeSubDomains` and `preload` off unless every subdomain of your domain serves HTTPS. A preload listing is hard to undo.

## Uploads

Traefik routes `/api/upload` straight to the server and buffers each upload before passing it on, on its own disk once a body is larger than 2 MiB. Two middlewares run before that buffering:

- `upload-auth` (`forwardAuth`) asks the server whether the request's session cookie is valid (`GET /api/session-check`). Requests without a valid session get the server's `401` and nothing is buffered.
- `upload-in-flight` (`inFlightReq`) caps the uploads one client address may have in flight at once. Clients over the cap get `429`.

| Value | Default | Description |
| --- | --- | --- |
| `client.ingress.uploads.maxInFlightPerClient` | `10` | Uploads one client address may have in flight at once. Each can occupy up to 2 GiB of Traefik's disk. |
| `client.tmpSizeLimit` | `3Gi` | Size limit of the client pod's `/tmp` emptyDir, where its nginx buffers request bodies. Fits one upload of the default maximum size (2048 MiB) plus room for other requests. |

Traefik counts client addresses as it sees them. If a load balancer in front of Traefik hides them (for example a cloud load balancer without the PROXY protocol or `externalTrafficPolicy: Local`), all visitors share one cap; raise `maxInFlightPerClient` in that case.

## Client addresses

The server's rate limits for login, password reset and sign-up count requests per client address. It takes that address from the `X-Forwarded-For` header Traefik adds, so Traefik has to see the visitor's real address.

On k3s, Traefik's Service is of type `LoadBalancer` and k3s's built-in ServiceLB (klipper-lb) serves it. With the default `externalTrafficPolicy: Cluster`, ServiceLB and kube-proxy rewrite the source address of every incoming connection to an address of the node. Traefik then sees the same few addresses for everyone, so all visitors share one rate limit: a single client that fails to log in a few times locks login for everyone, and the upload cap above is shared too. The Docker Compose setup has the same problem when the reverse proxy does not pass `X-Forwarded-For`.

To check, turn on Traefik's access log (`logs.access.enabled: true` in its values), open the site from a phone on mobile data, and look at the client address Traefik logs. If it is a node or cluster address instead of the phone's public address, set `externalTrafficPolicy: Local` on Traefik's Service. On k3s, do that with a `HelmChartConfig`:

```yaml
apiVersion: helm.cattle.io/v1
kind: HelmChartConfig
metadata:
  name: traefik
  namespace: kube-system
spec:
  valuesContent: |-
    service:
      spec:
        externalTrafficPolicy: Local
```

With `Local`, a node only accepts traffic for Traefik if a Traefik pod runs on it. On a single-node cluster that changes nothing else. On several nodes, point DNS only at nodes that run Traefik, or run Traefik as a DaemonSet (`deployment.kind: DaemonSet` in the same `valuesContent`).

Behind another load balancer (a cloud load balancer, or a proxy in front of the cluster), it must either keep the client address (`externalTrafficPolicy: Local`, or the PROXY protocol with Traefik's `proxyProtocol.trustedIPs`) or send `X-Forwarded-For` that Traefik trusts (`forwardedHeaders.trustedIPs`).

## Network policies

The chart adds NetworkPolicies so that each component accepts connections only from the pods that use it. Without them, any pod in the cluster could reach Postgres and the API directly, and SeaweedFS's filer, master and volume ports, which have no authentication: a pod could read, overwrite or delete every upload. A pod that reaches the server directly could also fake its client address and get around the per-address rate limits.

| Component | Accepts connections from |
| --- | --- |
| client (4200) | the ingress controller |
| server (5000) | the ingress controller, the client |
| Postgres (5432) | the server, the backup and restore jobs |
| SeaweedFS S3 API (8333) | the ingress controller, the server, the backup and restore jobs |
| SeaweedFS volume status (9340) | the server, which reads the disk usage for the admin storage bar |

SeaweedFS's other ports (filer, master, gRPC) accept connections only from the SeaweedFS pod itself. Pods are matched by their release label (`app.kubernetes.io/instance`), so a second release in the same namespace cannot reach this one.

Outgoing traffic is not restricted: the server connects to your SMTP server, Sentry and weather services by host name, and the backup jobs to your backup target, which a NetworkPolicy can only express as IP ranges. The policies only take effect with a CNI that enforces them (Calico, Cilium, or the kube-router controller built into k3s). On other clusters they have no effect.

### Ingress controller

The chart needs Traefik: its Ingresses use Traefik middlewares (HTTPS redirect, security headers, upload checks), and the storage host is routed by Traefik `IngressRoute`s. The Ingresses set `ingressClassName` from `client.ingress.className`, `traefik` by default, which is the class of Traefik on k3s and of the Traefik Helm chart installed as release `traefik`. If your Traefik's IngressClass has another name, set it here; `kubectl get ingressclass` lists the classes and their controllers. `className: ""` leaves the field out, so the cluster's default class applies. The `IngressRoute`s carry no class: Traefik serves them unless its `providers.kubernetesCRD.ingressClass` option is set, which neither k3s nor the Traefik Helm chart does by default.

`networkPolicy.ingressController` selects the ingress controller's pods. The defaults match Traefik as shipped with k3s (namespace `kube-system`, label `app.kubernetes.io/name: traefik`). Check yours with:

```bash
kubectl get pods -A -l app.kubernetes.io/name=traefik
```

If your controller runs elsewhere, set both selectors, or the site and the uploads become unreachable. For example, Traefik installed in its own namespace `traefik`:

```yaml
networkPolicy:
  ingressController:
    namespaceSelector:
      matchLabels:
        kubernetes.io/metadata.name: traefik
    podSelector:
      matchLabels:
        app.kubernetes.io/name: traefik
```

Anything else that talks to these pods needs its own policy, for example a Prometheus that scrapes them.

### Turning them off

If you restrict traffic to these pods some other way, or your CNI cannot handle them, turn them off:

```yaml
networkPolicy:
  enabled: false
```

## Backups (optional)

This chart can create a **CronJob** that backs up both:

- Postgres (logical dump via `pg_dump`)
- Object storage (bucket copy via rclone, streamed between the two endpoints)

The backup job bundles both database and files into a single snapshot per run.

The backup CronJob only reads, see [Read-only accounts](#read-only-accounts).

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

- `BACKUP_S3_ENDPOINT` (S3-compatible endpoint URL, `https://...`)
- `BACKUP_S3_BUCKET`
- `BACKUP_S3_PREFIX` (directory within the bucket for this installation's snapshots, e.g. `localcrag`. It must not be empty or `/`: retention deletes old snapshot directories under it. Use a prefix no other installation writes to.)
- `BACKUP_S3_ACCESS_KEY`
- `BACKUP_S3_SECRET_KEY`
- `BACKUP_ENCRYPTION_PASSWORD` (passphrase that encrypts the backups, see [Encryption](#encryption))

You can change those key names via `backups.target.secretKeys.*` (`encryptionPasswordKey` for the passphrase). `helm install`/`upgrade` stops with a message if backups or a restore are enabled and the passphrase is missing or empty. `helm template` and Argo CD cannot read the Secret and skip that check; the job then fails at start.

The endpoint must use `https://`: the S3 credentials travel with every request. If the backup storage is only reachable over plain HTTP on a network you trust, set `backups.target.allowInsecureEndpoint: true`. The backup files stay encrypted either way.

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
  BACKUP_ENCRYPTION_PASSWORD: "..."                 # openssl rand -base64 32
```

### Read-only accounts

The backup CronJob reads the database and the uploads with accounts that cannot change anything. The restore Job keeps the Postgres superuser and `rootUser`, because it replaces the database and the bucket. It uses the superuser only to drop and create the database and to set up the server's role; the dump is loaded with the server's role.

| Account | Secret keys | What it may do |
| --- | --- | --- |
| Postgres role `backups.database.user` (default `localcrag_backup`) | `BACKUP_DB_PASSWORD` | Read every table (`pg_read_all_data`); its sessions are read-only. The server pod's `db-app-role` init container creates it on every start while backups are enabled. |
| SeaweedFS identity | `backupS3User` / `backupS3Password` | Read and list `appS3.bucket`. Must differ from `rootUser` and `appS3User`. |

Rename the keys with `existingSecret.keys.backupDbPassword`, `backupS3User` and `backupS3Password`. `helm install`/`upgrade` stops with a message naming a missing key; `helm template` and Argo CD skip that check, and the server and SeaweedFS pods then stay in `CreateContainerConfigError` until the keys exist.

### Encryption

The jobs encrypt every file before it leaves the cluster, with an [rclone crypt](https://rclone.org/crypt/) remote layered over the backup bucket. Crypt uses authenticated encryption (XSalsa20-Poly1305), so the restore Job rejects a file that was changed in the bucket or written with another passphrase before it reaches Postgres or the app bucket. The restore also checks that the database dump is complete before it drops the database.

- Generate the passphrase with `openssl rand -base64 32` and store it as `BACKUP_ENCRYPTION_PASSWORD`.
- **Keep a copy outside the cluster**, for example in your password manager. If the Secret is lost together with the cluster, the passphrase is the only way to read the backups. **Without it, no backup can be restored.**
- Do not change it: snapshots are read with the passphrase in the Secret at restore time, so older snapshots become unreadable after a change. To rotate it, start a new `BACKUP_S3_PREFIX`, and keep the old prefix and passphrase until its snapshots are no longer needed.

File and directory names are not encrypted, so snapshot directories can be listed, pruned and picked by name; the bucket shows the names and sizes of uploaded files, but not their contents. Files get a `.bin` suffix. To read a snapshot by hand, configure a crypt remote with the same passphrase, `filename_encryption = off`, `directory_name_encryption = false` and no `password2`:

```bash
export RCLONE_CONFIG_BK_TYPE=s3 RCLONE_CONFIG_BK_PROVIDER=Other \
  RCLONE_CONFIG_BK_ENDPOINT=https://s3.example.com \
  RCLONE_CONFIG_BK_ACCESS_KEY_ID=... RCLONE_CONFIG_BK_SECRET_ACCESS_KEY=...
export RCLONE_CONFIG_DEC_TYPE=crypt RCLONE_CONFIG_DEC_REMOTE=bk:localcrag-backups/localcrag \
  RCLONE_CONFIG_DEC_FILENAME_ENCRYPTION=off RCLONE_CONFIG_DEC_DIRECTORY_NAME_ENCRYPTION=false
export RCLONE_CONFIG_DEC_PASSWORD="$(printf '%s' "$BACKUP_ENCRYPTION_PASSWORD" | rclone obscure -)"
rclone copy dec:20261125T020000Z/postgres ./restore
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

- `s3://<bucket>/<prefix>/<timestamp>/postgres/<database>.sql.gz.bin`
- `s3://<bucket>/<prefix>/<timestamp>/files/<app-bucket>/....bin`

`<timestamp>` is the UTC time of the run, such as `20261125T020000Z`. Retention is applied at the snapshot level: it keeps the newest `backups.retention.keep` directories whose names have exactly that form and deletes the older ones. Other files and directories under the prefix are left alone.

Snapshots written before LocalCrag 2.0 are not encrypted (`postgres/<database>.sql.gz` without `.bin`), and the oldest ones keep the object files under `minio/<app-bucket>/`. Retention counts and deletes them like the others. See [Restore a snapshot](#restore-a-snapshot) for restoring one.

### Restore a snapshot

Restore is a one-shot **Job**, rendered only when `backups.restore.enabled` is `true`. It does not run on a schedule. Kubernetes starts it when the Job object is created and does not start it again on a later upgrade unless `backups.restore.snapshot` changes.

The Job replaces the live database from `<snapshot>/postgres/<database>.sql.gz.bin`: it terminates other connections, drops the database, creates it again, and loads the dump. The Postgres user from this chart must be allowed to drop and create the database (the user created with the cluster can). The dump itself is loaded with the server's role (`server.database.user`), so nothing in a dump runs as the superuser. With `backups.restore.files` left at `true`, the Job also makes the app bucket match the snapshot and **deletes objects that are not in the snapshot**. Current snapshots are read from `files/<bucket>/`. Snapshots from earlier chart versions are read from `minio/<bucket>/`.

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

The Job decrypts the snapshot with `BACKUP_ENCRYPTION_PASSWORD`. A file that fails authentication stops the Job: a damaged or foreign database dump before the database is dropped, an object file during the sync, in which case no objects are deleted from the live bucket.

**Unencrypted snapshots from before LocalCrag 2.0** are refused by default. Nothing proves they were written by your installation, and the restore replaces the whole database with the dump, so anyone who could write to the backup bucket could change any data, including accounts. To restore one anyway, set `backups.restore.allowUnencrypted: true` for that restore, only if you trust everyone who could write to the bucket, and set it back to `false` afterwards. Encrypted snapshots are always authenticated, whatever this value is.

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

