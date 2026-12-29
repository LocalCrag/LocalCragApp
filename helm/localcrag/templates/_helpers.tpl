{{/*
Common template helpers for this chart.
*/}}

{{- define "localcrag.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "localcrag.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s" .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "localcrag.labels" -}}
app.kubernetes.io/name: {{ include "localcrag.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
{{- end -}}

{{- define "localcrag.selectorLabels" -}}
app.kubernetes.io/name: {{ include "localcrag.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{/*
Helper templates for dependency service names.
*/}}
{{- define "localcrag.postgres.fullname" -}}
{{- printf "%s-postgres" .Release.Name -}}
{{- end -}}

{{/*
Uploads live in SeaweedFS. s3.backend must say so explicitly: chart releases before
LocalCrag 2.0 defaulted to MinIO, and upgrading such a release would delete the MinIO
PVC with the uploads in it while the server switched to an empty SeaweedFS.
*/}}
{{- define "localcrag.s3.validate" -}}
{{- if ne .Values.s3.backend "seaweedfs" -}}
{{- fail "s3.backend must be \"seaweedfs\". LocalCrag 2.0 removed MinIO. If your release still serves uploads from MinIO, migrate them on LocalCrag 1.80.0 first (helm/localcrag/MIGRATION-MINIO-SEAWEEDFS.md in that release), because this upgrade deletes the MinIO PVC. New installs set s3.backend: seaweedfs." -}}
{{- end -}}
{{- end -}}

{{- define "localcrag.s3.fullname" -}}
{{- printf "%s-seaweedfs" .Release.Name -}}
{{- end -}}

{{- define "localcrag.s3.port" -}}
8333
{{- end -}}

{{/*
Secret keys for the server's own SeaweedFS account. It may only read, write, list and
tag objects in appS3.bucket; rootUser/rootPassword stay the admin account for the
restore job.
*/}}
{{- define "localcrag.s3.appUserKey" -}}
{{- default "appS3User" .Values.existingSecret.keys.appS3User -}}
{{- end -}}

{{- define "localcrag.s3.appPasswordKey" -}}
{{- default "appS3Password" .Values.existingSecret.keys.appS3Password -}}
{{- end -}}

{{/*
Fails an install or upgrade against a live cluster when the Secret lacks the server's
storage account keys, before any pod is replaced. `helm template` and `helm lint`
cannot read the Secret and skip this check.
*/}}
{{- define "localcrag.s3.validateAppCredentials" -}}
{{- $secret := lookup "v1" "Secret" .Release.Namespace (include "localcrag.secrets.name" .) -}}
{{- if $secret -}}
{{- range $key := list (include "localcrag.s3.appUserKey" $) (include "localcrag.s3.appPasswordKey" $) -}}
{{- if not (hasKey ($secret.data | default dict) $key) -}}
{{- fail (printf "Secret %s has no %s. The server uses its own storage account: add appS3User and appS3Password (different from rootUser/rootPassword) to the Secret, see the chart README." (include "localcrag.secrets.name" $) $key) -}}
{{- end -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{/*
Secret key with the password of the server's own database role (server.database.user).
*/}}
{{- define "localcrag.postgres.appPasswordKey" -}}
{{- default "APP_DB_PASSWORD" .Values.existingSecret.keys.appDbPassword -}}
{{- end -}}

{{/*
Image for the busybox init containers.
*/}}
{{- define "localcrag.busyboxImage" -}}
{{- printf "%s:%s" .Values.busybox.image.repository .Values.busybox.image.tag -}}
{{- end -}}

{{/*
psql for the db-app-role init container: the image the Postgres subchart runs.
*/}}
{{- define "localcrag.postgres.clientImage" -}}
{{- $image := .Values.postgres.image | default dict -}}
{{- printf "%s/%s:%s" ($image.registry | default "docker.io") ($image.repository | default "postgres") (required "postgres.image.tag is required" $image.tag) -}}
{{- end -}}

{{/*
Fails an install or upgrade against a live cluster when the Secret lacks the password
of the server's database role. `helm template` and `helm lint` skip this check.
*/}}
{{- define "localcrag.postgres.validateAppCredentials" -}}
{{- $secret := lookup "v1" "Secret" .Release.Namespace (include "localcrag.secrets.name" .) -}}
{{- if $secret -}}
{{- $key := include "localcrag.postgres.appPasswordKey" . -}}
{{- if not (hasKey ($secret.data | default dict) $key) -}}
{{- fail (printf "Secret %s has no %s. The server now connects to Postgres with its own role (server.database.user) instead of the superuser: add a password for it under %s, see the chart README." (include "localcrag.secrets.name" .) $key $key) -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{/*
Read-only accounts of the backup CronJob: a SeaweedFS identity that may only read and
list appS3.bucket, and a Postgres role (backups.database.user) that may only read. The
restore Job keeps rootUser and the Postgres superuser, because it replaces the bucket
and the database.
*/}}
{{- define "localcrag.backups.s3UserKey" -}}
{{- default "backupS3User" .Values.existingSecret.keys.backupS3User -}}
{{- end -}}

{{- define "localcrag.backups.s3PasswordKey" -}}
{{- default "backupS3Password" .Values.existingSecret.keys.backupS3Password -}}
{{- end -}}

{{- define "localcrag.backups.dbPasswordKey" -}}
{{- default "BACKUP_DB_PASSWORD" .Values.existingSecret.keys.backupDbPassword -}}
{{- end -}}

{{/*
Fails an install or upgrade with backups enabled when backups.database.user names
another role of the chart, or, against a live cluster, when the Secret lacks the
backup accounts. `helm template` and `helm lint` cannot read the Secret and skip that
part.
*/}}
{{- define "localcrag.backups.validateReadOnlyCredentials" -}}
{{- $user := required "backups.database.user is required when backups are enabled" .Values.backups.database.user -}}
{{- if or (eq $user .Values.postgres.auth.username) (eq $user .Values.server.database.user) -}}
{{- fail "backups.database.user must differ from postgres.auth.username and server.database.user: the backup CronJob uses its own read-only role." -}}
{{- end -}}
{{- $secret := lookup "v1" "Secret" .Release.Namespace (include "localcrag.secrets.name" .) -}}
{{- if $secret -}}
{{- range $key := list (include "localcrag.backups.s3UserKey" $) (include "localcrag.backups.s3PasswordKey" $) (include "localcrag.backups.dbPasswordKey" $) -}}
{{- if not (get ($secret.data | default dict) $key | b64dec) -}}
{{- fail (printf "Secret %s has no %s, or it is empty. The backup CronJob reads with its own read-only accounts: add backupS3User, backupS3Password and BACKUP_DB_PASSWORD to the Secret, see the chart README." (include "localcrag.secrets.name" $) $key) -}}
{{- end -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{/*
Secret keys that hold passwords or keys, as a list of (Secret name, key) pairs. Backup
destination credentials count only when backups or a restore are on.
*/}}
{{- define "localcrag.secrets.sensitiveKeys" -}}
{{- $main := include "localcrag.secrets.name" . -}}
{{- $keys := .Values.existingSecret.keys | default dict -}}
{{- $pairs := list
  (list (include "localcrag.postgres.secretName" .) .Values.postgres.auth.secretKeys.adminPasswordKey)
  (list $main (default "POSTGRES_PASSWORD" $keys.postgresPassword))
  (list $main (include "localcrag.postgres.appPasswordKey" .))
  (list $main (default "SECRET_KEY" $keys.secretKey))
  (list $main (default "TOTP_ENCRYPTION_KEY" $keys.totpEncryptionKey))
  (list $main (default "SMTP_PASSWORD" $keys.smtpPassword))
  (list $main (default "rootPassword" $keys.s3Password))
  (list $main (include "localcrag.s3.appPasswordKey" .))
-}}
{{- if or .Values.backups.enabled .Values.backups.restore.enabled -}}
{{- $backupKeys := .Values.backups.target.secretKeys | default dict -}}
{{- $pairs = append $pairs (list $main (default "BACKUP_S3_ACCESS_KEY" $backupKeys.accessKeyKey)) -}}
{{- $pairs = append $pairs (list $main (default "BACKUP_S3_SECRET_KEY" $backupKeys.secretKeyKey)) -}}
{{- $pairs = append $pairs (list $main (include "localcrag.backups.encryptionPasswordKey" .)) -}}
{{- end -}}
{{- if .Values.backups.enabled -}}
{{- $pairs = append $pairs (list $main (include "localcrag.backups.dbPasswordKey" .)) -}}
{{- $pairs = append $pairs (list $main (include "localcrag.backups.s3PasswordKey" .)) -}}
{{- end -}}
{{- toJson $pairs -}}
{{- end -}}

{{/*
Fails when a secret value still starts with "changeme", the placeholder of the README
example. Takes a dict with "name" (the Secret's name), "key" and "data" (the Secret's
base64-encoded data). The value itself never appears in the message.
*/}}
{{- define "localcrag.secrets.rejectPlaceholder" -}}
{{- $value := get (.data | default dict) .key | b64dec | trim | lower -}}
{{- if hasPrefix "changeme" $value -}}
{{- fail (printf "Secret %s key %s still holds a placeholder value (\"changeme...\"). Replace it with a random value, e.g. the output of `openssl rand -hex 32`, see the chart README." .name .key) -}}
{{- end -}}
{{- end -}}

{{/*
Fails an install or upgrade against a live cluster when a password or key in the Secret
still holds the README's "changeme" placeholder. `helm template` and `helm lint` cannot
read the Secret and skip this check; the server also refuses such values at startup.
*/}}
{{- define "localcrag.secrets.validateNoPlaceholders" -}}
{{- $secrets := dict -}}
{{- range $pair := include "localcrag.secrets.sensitiveKeys" . | fromJsonArray -}}
{{- $name := index $pair 0 -}}
{{- if not (hasKey $secrets $name) -}}
{{- $_ := set $secrets $name (lookup "v1" "Secret" $.Release.Namespace $name) -}}
{{- end -}}
{{- $secret := get $secrets $name -}}
{{- if $secret -}}
{{- include "localcrag.secrets.rejectPlaceholder" (dict "name" $name "key" (index $pair 1) "data" $secret.data) -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{/*
Minimum lengths of secrets in the Secret, as a list of (key, length) pairs: SECRET_KEY
signs the session cookies, and the SeaweedFS secret keys guard the storage accounts.
The README generates each with `openssl rand -hex 32` (64 characters). The server
checks SECRET_KEY and its storage password again at startup, and the render-s3-config
init container checks the storage passwords, so releases rendered with `helm template`
or Argo CD are covered as well.
*/}}
{{- define "localcrag.secrets.minLengths" -}}
{{- $keys := .Values.existingSecret.keys | default dict -}}
{{- $pairs := list
  (list (default "SECRET_KEY" $keys.secretKey) 32)
  (list (default "rootPassword" $keys.s3Password) 16)
  (list (include "localcrag.s3.appPasswordKey" .) 16)
-}}
{{- if .Values.backups.enabled -}}
{{- $pairs = append $pairs (list (include "localcrag.backups.s3PasswordKey" .) 16) -}}
{{- end -}}
{{- toJson $pairs -}}
{{- end -}}

{{/*
Fails an install or upgrade against a live cluster when one of the secrets above is
shorter than its minimum. Missing keys are reported by the checks for each account.
`helm template` and `helm lint` cannot read the Secret and skip this check.
*/}}
{{- define "localcrag.secrets.validateMinLengths" -}}
{{- $name := include "localcrag.secrets.name" . -}}
{{- $secret := lookup "v1" "Secret" .Release.Namespace $name -}}
{{- if $secret -}}
{{- range $pair := include "localcrag.secrets.minLengths" . | fromJsonArray -}}
{{- $key := index $pair 0 -}}
{{- $min := index $pair 1 | int -}}
{{- $value := get ($secret.data | default dict) $key | b64dec -}}
{{- if and $value (lt (len $value) $min) -}}
{{- fail (printf "Secret %s key %s is shorter than %d characters. Replace it with a random value, e.g. the output of `openssl rand -hex 32`, see the chart README." $name $key $min) -}}
{{- end -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{- define "localcrag.seaweedfs.fullname" -}}
{{- printf "%s-seaweedfs" .Release.Name -}}
{{- end -}}

{{- define "localcrag.secrets.name" -}}
{{- required "existingSecret.name is required" .Values.existingSecret.name -}}
{{- end -}}

{{/*
Helper to get/set postgres auth existingSecret (for subchart).
Returns the secret name that should be used by the postgres subchart.
*/}}
{{- define "localcrag.postgres.secretName" -}}
{{- .Values.postgres.auth.existingSecret | default (include "localcrag.secrets.name" .) -}}
{{- end -}}

{{/*
Validate required configuration values.
This template is included in the main deployments to ensure all mandatory values are set.
*/}}
{{- define "localcrag.validateRequiredValues" -}}
{{- if not .Values.smtp.type }}
{{- fail "smtp.type is required but not set. Please provide an SMTP connection type (smtps, starttls, plain, or disabled)." }}
{{- end }}
{{- if eq .Values.smtp.type "ssl" }}
{{- fail "smtp.type \"ssl\" is not supported by the server. Use \"smtps\" for SMTP over implicit TLS (usually port 465)." }}
{{- end }}
{{- if not (has .Values.smtp.type (list "smtps" "starttls" "plain" "disabled")) }}
{{- fail (printf "smtp.type %q is not supported. Use smtps, starttls, plain, or disabled." .Values.smtp.type) }}
{{- end }}
{{- if ne .Values.smtp.type "disabled" }}
{{- if not .Values.smtp.host }}
{{- fail "smtp.host is required but not set. Please provide an SMTP server hostname." }}
{{- end }}
{{- if not .Values.smtp.port }}
{{- fail "smtp.port is required but not set. Please provide an SMTP server port." }}
{{- end }}
{{- end }}
{{- if not .Values.systemEmail }}
{{- fail "systemEmail is required but not set. Please provide a system email address." }}
{{- end }}
{{- if not .Values.server.frontendHost }}
{{- fail "server.frontendHost is required but not set. Please provide the public URL of your frontend." }}
{{- end }}
{{- if not .Values.client.ingress.host }}
{{- fail "client.ingress.host is required but not set. Please provide the public hostname for the application." }}
{{- end }}
{{- if not .Values.client.ingress.clusterIssuer }}
{{- fail "client.ingress.clusterIssuer is required but not set. Please provide a cert-manager ClusterIssuer name." }}
{{- end }}
{{- if not .Values.s3.ingress.s3Host }}
{{- fail "s3.ingress.s3Host is required but not set. Please provide the public hostname for S3 API access." }}
{{- end }}
{{- include "localcrag.s3.validate" . }}
{{- include "localcrag.s3.validateAppCredentials" . }}
{{- include "localcrag.postgres.validateAppCredentials" . }}
{{- include "localcrag.secrets.validateNoPlaceholders" . }}
{{- include "localcrag.secrets.validateMinLengths" . }}
{{- if eq .Values.server.database.user .Values.postgres.auth.username }}
{{- fail "server.database.user must differ from postgres.auth.username, which is the Postgres superuser." }}
{{- end }}
{{- end -}}

{{/*
Security contexts. Every pod uses the runtime's default seccomp profile, and no
container may gain privileges or keep Linux capabilities. The server, client and
backup images also run as their unprivileged users on a read-only root filesystem,
with an emptyDir at /tmp for everything they write.
*/}}
{{- define "localcrag.containerSecurityContext" -}}
allowPrivilegeEscalation: false
capabilities:
  drop:
    - ALL
{{- end -}}

{{- define "localcrag.nonRootPodSecurityContext" -}}
runAsNonRoot: true
runAsUser: {{ . }}
runAsGroup: {{ . }}
seccompProfile:
  type: RuntimeDefault
{{- end -}}

{{- define "localcrag.readOnlyContainerSecurityContext" -}}
{{ include "localcrag.containerSecurityContext" . }}
readOnlyRootFilesystem: true
{{- end -}}

{{/*
Shell lines for the backup and restore jobs, after rclone_run is defined: wait until
Postgres and the app's object storage answer. With NetworkPolicies, the network plugin
admits a new pod's address only a moment after the pod starts, so the first connection
of a job is refused. On timeout the check runs once more with its output, to show why.
*/}}
{{- define "localcrag.jobs.waitForDependencies" -}}
wait_for() {
  what="$1"; shift
  tries=0
  until "$@" >/dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "${tries}" -ge 60 ]; then
      echo "${what} is not reachable after 2 minutes:" >&2
      "$@" || true
      return 1
    fi
    sleep 2
  done
}
echo "Waiting for Postgres and object storage..."
wait_for "Postgres at ${PGHOST}:${PGPORT}" pg_isready -h "${PGHOST}" -p "${PGPORT}" -t 2
wait_for "Object storage at ${SRC_ENDPOINT}" rclone_run lsd src: --contimeout 2s --timeout 5s --retries 1 --low-level-retries 1
{{- end -}}

{{/*
Secret key with the passphrase that encrypts backups (rclone crypt).
*/}}
{{- define "localcrag.backups.encryptionPasswordKey" -}}
{{- default "BACKUP_ENCRYPTION_PASSWORD" .Values.backups.target.secretKeys.encryptionPasswordKey -}}
{{- end -}}

{{/*
Fails an install or upgrade against a live cluster when backups or a restore are on
and the Secret has no backup passphrase, or names a plain-HTTP backup endpoint that
backups.target.allowInsecureEndpoint does not allow. `helm template` and `helm lint`
cannot read the Secret and skip this check; the jobs check the same at runtime.
*/}}
{{- define "localcrag.backups.validate" -}}
{{- $secret := lookup "v1" "Secret" .Release.Namespace (include "localcrag.secrets.name" .) -}}
{{- if $secret -}}
{{- $data := $secret.data | default dict -}}
{{- $key := include "localcrag.backups.encryptionPasswordKey" . -}}
{{- if not (get $data $key | b64dec) -}}
{{- fail (printf "Secret %s has no %s, or it is empty. Backups are encrypted before they leave the cluster: add a random passphrase, e.g. `openssl rand -base64 32`, under %s and keep a copy outside the cluster. Without it, backups cannot be read. See the chart README." (include "localcrag.secrets.name" .) $key $key) -}}
{{- end -}}
{{- $endpointKey := default "BACKUP_S3_ENDPOINT" .Values.backups.target.secretKeys.endpointKey -}}
{{- $endpoint := get $data $endpointKey | b64dec | trim | lower -}}
{{- if and (hasPrefix "http://" $endpoint) (not .Values.backups.target.allowInsecureEndpoint) -}}
{{- fail (printf "The backup endpoint in Secret %s (%s) uses plain http://. Use https://, or set backups.target.allowInsecureEndpoint=true if the endpoint is reached over a trusted network." (include "localcrag.secrets.name" .) $endpointKey) -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{/*
Env entries shared by the backup and restore jobs for encryption and the endpoint check.
*/}}
{{- define "localcrag.backups.encryptionEnv" -}}
# Passphrase of the rclone crypt layer. Losing it makes every backup unreadable.
- name: BACKUP_ENCRYPTION_PASSWORD
  valueFrom:
    secretKeyRef:
      name: {{ include "localcrag.secrets.name" . | quote }}
      key: {{ include "localcrag.backups.encryptionPasswordKey" . | quote }}
- name: BACKUP_ALLOW_INSECURE_ENDPOINT
  value: {{ .Values.backups.target.allowInsecureEndpoint | default false | toString | quote }}
{{- end -}}

{{/*
Shell lines for the backup and restore jobs: refuse a plain-HTTP endpoint unless allowed,
and normalize BACKUP_S3_PREFIX into PREFIX. Retention deletes directories under the
prefix, so an empty prefix (the bucket root) or one with . or .. segments is refused.
*/}}
{{- define "localcrag.backups.checkTarget" -}}
case "${BACKUP_S3_ENDPOINT}" in
  https://*) ;;
  http://*)
    if [ "${BACKUP_ALLOW_INSECURE_ENDPOINT:-false}" != "true" ]; then
      echo "BACKUP_S3_ENDPOINT uses plain http://. Use https://, or set backups.target.allowInsecureEndpoint=true." >&2
      exit 1
    fi
    echo "WARNING: backup endpoint uses plain http:// (backups.target.allowInsecureEndpoint=true)."
    ;;
  *)
    echo "BACKUP_S3_ENDPOINT must start with https:// (got ${BACKUP_S3_ENDPOINT})." >&2
    exit 1
    ;;
esac

PREFIX="${BACKUP_S3_PREFIX}"
while [ "${PREFIX#/}" != "${PREFIX}" ]; do PREFIX="${PREFIX#/}"; done
while [ "${PREFIX%/}" != "${PREFIX}" ]; do PREFIX="${PREFIX%/}"; done
if [ -z "${PREFIX}" ]; then
  echo "BACKUP_S3_PREFIX must name a directory in the bucket, not the bucket root (got '${BACKUP_S3_PREFIX}')." >&2
  exit 1
fi
case "/${PREFIX}/" in
  *//*|*/./*|*/../*)
    echo "BACKUP_S3_PREFIX must not contain empty, . or .. path segments (got '${BACKUP_S3_PREFIX}')." >&2
    exit 1
    ;;
esac
{{- end -}}

{{/*
Shell lines for the backup and restore jobs, after the "dst" remote is configured: an
rclone crypt remote "enc:" over dst:<bucket>/<prefix>. Crypt encrypts every file with
an authenticated cipher (XSalsa20-Poly1305), so a changed or foreign file fails to
decrypt. File and directory names stay readable (file names get a .bin suffix), so
snapshot directories can still be listed, pruned and picked by name. rclone expects
the passphrase obscured; it is read from stdin to keep it off the command line.
*/}}
{{- define "localcrag.backups.cryptRemote" -}}
export RCLONE_CONFIG_ENC_TYPE=crypt
export RCLONE_CONFIG_ENC_REMOTE="dst:${BACKUP_S3_BUCKET}/${PREFIX}"
export RCLONE_CONFIG_ENC_FILENAME_ENCRYPTION=off
export RCLONE_CONFIG_ENC_DIRECTORY_NAME_ENCRYPTION=false
RCLONE_CONFIG_ENC_PASSWORD="$(printf '%s' "${BACKUP_ENCRYPTION_PASSWORD}" | rclone obscure -)"
export RCLONE_CONFIG_ENC_PASSWORD
unset BACKUP_ENCRYPTION_PASSWORD
{{- end -}}
