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

{{- define "localcrag.s3.validate" -}}
{{- $backend := default "minio" .Values.s3.backend -}}
{{- if not (or (eq $backend "seaweedfs") (eq $backend "minio")) -}}
{{- fail "s3.backend must be \"seaweedfs\" or \"minio\"." -}}
{{- end -}}
{{- if not (include "localcrag.minio.installed" .) -}}
{{- if eq $backend "minio" -}}
{{- fail "s3.minioEnabled=false would delete the MinIO PVC while s3.backend=minio still serves from it. Copy your objects and set s3.backend=seaweedfs first (see MIGRATION-MINIO-SEAWEEDFS.md)." -}}
{{- end -}}
{{- if .Values.s3.migration.enabled -}}
{{- fail "s3.migration.enabled=true needs MinIO as the copy source, but s3.minioEnabled=false. Finish the copy before removing MinIO." -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{/*
Whether the MinIO subchart is part of this release. Empty string means no,
so it can be used directly in an `if`.
*/}}
{{- define "localcrag.minio.installed" -}}
{{- if ne .Values.s3.minioEnabled false -}}
true
{{- end -}}
{{- end -}}

{{- define "localcrag.s3.backend" -}}
{{- include "localcrag.s3.validate" . -}}
{{- default "minio" .Values.s3.backend -}}
{{- end -}}

{{- define "localcrag.s3.fullname" -}}
{{- if eq (include "localcrag.s3.backend" .) "minio" -}}
{{- printf "%s-s3" .Release.Name -}}
{{- else -}}
{{- printf "%s-seaweedfs" .Release.Name -}}
{{- end -}}
{{- end -}}

{{- define "localcrag.s3.port" -}}
{{- if eq (include "localcrag.s3.backend" .) "minio" -}}
9000
{{- else -}}
8333
{{- end -}}
{{- end -}}

{{/*
Storage console. Always the MinIO console, which requires a login, regardless of
the active backend. The SeaweedFS filer UI is deliberately never routed here: it
has no authentication whatsoever, so anyone who reached the URL could upload and
delete objects. Browse SeaweedFS with `kubectl port-forward` instead.
*/}}
{{- define "localcrag.s3.console.fullname" -}}
{{- printf "%s-s3-console" .Release.Name -}}
{{- end -}}

{{- define "localcrag.s3.console.port" -}}
9001
{{- end -}}

{{/*
Whether the MinIO console gets a public Ingress. Off unless s3.ingress.consoleEnabled
is true: a guessed console login is the storage root account. Empty string means no.
*/}}
{{- define "localcrag.s3.console.published" -}}
{{- if and (include "localcrag.minio.installed" .) .Values.s3.ingress.consoleEnabled -}}
true
{{- end -}}
{{- end -}}

{{/*
Secret keys for the server's own SeaweedFS account. It may only read, write, list and
tag objects in appS3.bucket; rootUser/rootPassword stay the admin account for the
backup, restore and migration jobs.
*/}}
{{- define "localcrag.s3.appUserKey" -}}
{{- default "appS3User" .Values.existingSecret.keys.appS3User -}}
{{- end -}}

{{- define "localcrag.s3.appPasswordKey" -}}
{{- default "appS3Password" .Values.existingSecret.keys.appS3Password -}}
{{- end -}}

{{/*
Fails an install or upgrade against a live cluster when the server would use SeaweedFS
but the Secret lacks the app account keys, before any pod is replaced. `helm template`
and `helm lint` cannot read the Secret and skip this check.
*/}}
{{- define "localcrag.s3.validateAppCredentials" -}}
{{- if eq (include "localcrag.s3.backend" .) "seaweedfs" -}}
{{- $secret := lookup "v1" "Secret" .Release.Namespace (include "localcrag.secrets.name" .) -}}
{{- if $secret -}}
{{- range $key := list (include "localcrag.s3.appUserKey" $) (include "localcrag.s3.appPasswordKey" $) -}}
{{- if not (hasKey ($secret.data | default dict) $key) -}}
{{- fail (printf "Secret %s has no %s. With s3.backend=seaweedfs the server uses its own storage account: add appS3User and appS3Password (different from rootUser/rootPassword) to the Secret, see the chart README." (include "localcrag.secrets.name" $) $key) -}}
{{- end -}}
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

{{- define "localcrag.minio.fullname" -}}
{{- printf "%s-s3" .Release.Name -}}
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
Helper to get/set s3 existingSecret (for the MinIO subchart when enabled).
Returns the secret name that should be used by the s3/MinIO subchart.
*/}}
{{- define "localcrag.s3.secretName" -}}
{{- .Values.s3.existingSecret | default (include "localcrag.secrets.name" .) -}}
{{- end -}}

{{/*
Validate required configuration values.
This template is included in the main deployments to ensure all mandatory values are set.
*/}}
{{- define "localcrag.validateRequiredValues" -}}
{{- if not .Values.smtp.host }}
{{- fail "smtp.host is required but not set. Please provide an SMTP server hostname." }}
{{- end }}
{{- if not .Values.smtp.port }}
{{- fail "smtp.port is required but not set. Please provide an SMTP server port." }}
{{- end }}
{{- if not .Values.smtp.type }}
{{- fail "smtp.type is required but not set. Please provide an SMTP connection type (starttls, ssl, or plain)." }}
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
{{- if and (include "localcrag.s3.console.published" .) (not .Values.s3.ingress.consoleHost) }}
{{- fail "s3.ingress.consoleHost is required when s3.ingress.consoleEnabled is true. Please provide the public hostname for the MinIO console." }}
{{- end }}
{{- include "localcrag.s3.validate" . }}
{{- include "localcrag.s3.validateAppCredentials" . }}
{{- include "localcrag.postgres.validateAppCredentials" . }}
{{- if eq .Values.server.database.user .Values.postgres.auth.username }}
{{- fail "server.database.user must differ from postgres.auth.username, which is the Postgres superuser." }}
{{- end }}
{{- end -}}

{{/*
Security contexts. Every pod uses the runtime's default seccomp profile, and no
container may gain privileges or keep Linux capabilities. The server and client
images also run as their unprivileged users on a read-only root filesystem, with
an emptyDir at /tmp for everything they write.
*/}}
{{- define "localcrag.podSecurityContext" -}}
seccompProfile:
  type: RuntimeDefault
{{- end -}}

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
