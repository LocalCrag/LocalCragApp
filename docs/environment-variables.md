# Environment Variables

This document provides an overview of the environment variables used in the server application. Each variable is described with its type, possible values, and purpose.

| **Variable**              | **Type (Possible Values)**                                | **Description**                                                                        |
|---------------------------|-----------------------------------------------------------|----------------------------------------------------------------------------------------|
| `SQLALCHEMY_DATABASE_URI` | `string` (e.g., `postgresql://user:password@host/dbname`) | Database connection string for SQLAlchemy.                                             |
| `SECRET_KEY`              | `string`                                                  | Secret key used for application security.                                              |
| `TOTP_ENCRYPTION_KEY`     | `string` (at least 32 characters, e.g. `openssl rand -hex 32`) | Encrypts authenticator (TOTP) secrets in the database. Required once anyone uses an authenticator app: without it, setting one up is refused, and the upgrade stops if users already have one. Keep it safe and do not change it, or every authenticator has to be set up again. |
| `SESSION_COOKIE_SECURE`   | `boolean` (default `true`)                                | Secure flag on session cookies. Keep `true` for HTTPS production. **Must be `false` for local HTTP** (e.g. `dev.cfg` / docker-compose.dev), or the browser will not store session cookies and login will not persist. |
| `SESSION_COOKIE_SAMESITE` | `Lax` / `Strict` / `None` (default `Lax`)                 | Use `Lax` for same-origin prod. Cross-origin SPA needs `None` and Secure=true.          |
| `SYSTEM_EMAIL`            | `string` (e.g., `noreply@example.com`)                    | Email address used for system notifications.                                           |
| `SMTP_HOST`               | `string` (e.g., `smtp.example.com`)                       | Hostname of the SMTP server.                                                           |
| `SMTP_USER`               | `string`                                                  | Username for the SMTP server.                                                          |
| `SMTP_PASSWORD`           | `string`                                                  | Password for the SMTP server.                                                          |
| `SMTP_PORT`               | `integer` (e.g., `465`, `587`)                            | Port number for the SMTP server.                                                       |
| `SMTP_TYPE`               | `string` (`smtps`, `starttls`, `plain`, `disabled`)       | Type of SMTP connection. If set to disabled, no emails are sent.                       |
| `S3_PASSWORD`             | `string`                                                  | Password / secret key for accessing object storage (e.g., SeaweedFS or S3).            |
| `S3_USER`                 | `string`                                                  | User / access key for object storage.                                                  |
| `S3_ENDPOINT`             | `string` (e.g., `https://s3.example.com`)                 | Endpoint URL for object storage.                                                       |
| `S3_REGION`               | `string` (e.g., `us-east-1`)                              | Region for object storage.                                                             |
| `S3_BUCKET`               | `string`                                                  | Name of the bucket in object storage.                                                  |
| `S3_ACCESS_ENDPOINT`      | `string` (e.g., `http://localhost:9000`)                  | Endpoint for accessing object storage from the client (may differ from `S3_ENDPOINT`). |
| `S3_ADDRESSING`           | `string` (`path`, `virtual`)                              | Addressing style for object storage (path-based or virtual-hosted).                    |
| `STORAGE_DISK_SPACE`      | `string` (e.g., `100Gi`, `100GB`, or a byte count)        | Total size of the upload disk for installations that do not use SeaweedFS. Scales the admin storage bar. An upload is refused when the new file would not fit. |
| `FRONTEND_HOST`           | `string` (e.g., `http://localhost:4200`)                  | Base URL of the frontend application                                                   |
| `SENTRY_DSN`              | `string`                                                  | Data Source Name (DSN) for Sentry error tracking (server + client).                    |
| `RATE_LIMIT_ENABLED`      | `boolean` (default `true`)                                | Rate limits on login, two-factor and mail endpoints. `false` turns off every limit; only for test installs. |
| `MAIL_RATE_LIMIT_ENABLED` | `boolean` (default `true`)                                | Rate limits on endpoints that send mail (sign-up, password reset, login codes). `false` turns off only these; login and two-factor stay limited. |
| `SENTRY_ENABLED`          | `boolean` (`true`, `false`)                               | Enable or disable Sentry for server and client.                                        |
| `SUPERADMIN_EMAIL`        | `string` (e.g., `admin@example.com`)                      | Email address of the initial superadmin user.                                          |
| `SUPERADMIN_FIRSTNAME`    | `string`                                                  | First name of the initial superadmin user.                                             |
| `SUPERADMIN_LASTNAME`     | `string`                                                  | Last name of the initial superadmin user.                                              |