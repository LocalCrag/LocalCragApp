# Environment Variables

This document provides an overview of the environment variables used in the server application. Each variable is described with its type, possible values, and purpose.

Boolean variables accept `true`, `false`, `1`, `0`, `yes`, `no`, `on` and `off` in any case. The server refuses to start on any other value, so a typo cannot switch a setting off. An empty variable keeps the default.

| **Variable**              | **Type (Possible Values)**                                | **Description**                                                                        |
|---------------------------|-----------------------------------------------------------|----------------------------------------------------------------------------------------|
| `SQLALCHEMY_DATABASE_URI` | `string` (e.g., `postgresql://user:password@host/dbname`) | Database connection string for SQLAlchemy.                                             |
| `SECRET_KEY`              | `string` (at least 32 characters unless `FRONTEND_HOST` is a local `http://` address such as `http://localhost:4200`, e.g. `openssl rand -hex 32`) | Secret key used for application security. Signs the session cookies.                    |
| `TOTP_ENCRYPTION_KEY`     | `string` (at least 32 characters, e.g. `openssl rand -hex 32`) | Encrypts authenticator (TOTP) secrets in the database. Required once anyone uses an authenticator app: without it, setting one up is refused, and the upgrade stops if users already have one. Keep it safe and do not change it, or every authenticator has to be set up again. |
| `SESSION_COOKIE_SECURE`   | `boolean` (default `true`)                                | Secure flag on session cookies. Keep `true` for HTTPS production. **Must be `false` for local HTTP** (e.g. `dev.cfg` / docker-compose.dev), or the browser will not store session cookies and login will not persist. The server refuses `false` when `FRONTEND_HOST` starts with `https://`. |
| `SESSION_COOKIE_SAMESITE` | `Lax` / `Strict` / `None` (default `Lax`)                 | Use `Lax` for same-origin prod. Cross-origin SPA needs `None` and Secure=true.          |
| `SYSTEM_EMAIL`            | `string` (e.g., `noreply@example.com`)                    | Email address used for system notifications.                                           |
| `SMTP_HOST`               | `string` (e.g., `smtp.example.com`)                       | Hostname of the SMTP server.                                                           |
| `SMTP_USER`               | `string`                                                  | Username for the SMTP server.                                                          |
| `SMTP_PASSWORD`           | `string`                                                  | Password for the SMTP server.                                                          |
| `SMTP_PORT`               | `integer` (e.g., `465`, `587`)                            | Port number for the SMTP server.                                                       |
| `SMTP_TYPE`               | `string` (`smtps`, `starttls`, `plain`, `disabled`)       | Type of SMTP connection. If set to disabled, no emails are sent.                       |
| `S3_PASSWORD`             | `string` (at least 16 characters unless `FRONTEND_HOST` is a local `http://` address such as `http://localhost:4200`) | Password / secret key for accessing object storage (e.g., SeaweedFS or S3).            |
| `S3_USER`                 | `string`                                                  | User / access key for object storage.                                                  |
| `S3_ENDPOINT`             | `string` (e.g., `https://s3.example.com`)                 | Endpoint URL for object storage.                                                       |
| `S3_REGION`               | `string` (e.g., `us-east-1`)                              | Region for object storage.                                                             |
| `S3_BUCKET`               | `string`                                                  | Name of the bucket in object storage.                                                  |
| `S3_ACCESS_ENDPOINT`      | `string` (e.g., `http://localhost:9000`)                  | Endpoint for accessing object storage from the client (may differ from `S3_ENDPOINT`). |
| `S3_ADDRESSING`           | `string` (`path`, `virtual`)                              | Addressing style for object storage (path-based or virtual-hosted).                    |
| `STORAGE_DISK_SPACE`      | `string` (e.g., `100Gi`, `100GB`, or a byte count)        | Total size of the upload disk for installations that do not use SeaweedFS. Scales the admin storage bar. An upload is refused when the new file would not fit. |
| `UPLOAD_PENDING_BYTES_LIMIT` | `string` (e.g., `4Gi`, `500MB`, or a byte count; default `4Gi`) | Total size of the uploads of one user that are not used anywhere yet. Unused uploads are deleted after a week. Further uploads are refused until the user's files are used or cleaned up. Moderators and admins have no limit. `0` turns it off. |
| `UPLOAD_RATE_LIMIT_PER_HOUR` | `integer` (default `60`)                              | Upload requests per user and hour, counting image edits that store a new copy. Moderators and admins have no limit. `0` turns it off, and it is also skipped while `RATE_LIMIT_ENABLED` is off. |
| `UPLOAD_MAX_FILES_PER_REQUEST` | `integer` (default `20`)                            | Files in one upload request. Moderators and admins have no limit. `0` turns it off. While video uploads are disabled, the server also refuses upload requests larger than this many images of `MAX_IMAGE_SIZE`, before it reads them. |
| `FRONTEND_HOST`           | `string` (e.g., `http://localhost:4200`)                  | Base URL of the frontend application. Required: the server does not start without it. |
| `SENTRY_DSN`              | `string`                                                  | Data Source Name (DSN) for Sentry error tracking (server + client).                    |
| `RATE_LIMIT_ENABLED`      | `boolean` (default `true`)                                | Rate limits on login, two-factor and mail endpoints. `false` turns off every limit; only for test installs. |
| `SENTRY_ENABLED`          | `boolean` (`true`, `false`)                               | Enable or disable Sentry for server and client.                                        |
| `SUPERADMIN_EMAIL`        | `string` (e.g., `admin@example.com`)                      | Email address of the initial superadmin user.                                          |
| `SUPERADMIN_FIRSTNAME`    | `string`                                                  | First name of the initial superadmin user.                                             |
| `SUPERADMIN_LASTNAME`     | `string`                                                  | Last name of the initial superadmin user.                                              |