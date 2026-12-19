# Installation

For deploying a LocalCrag instance, we provide a Docker Compose setup that includes all necessary services. This setup is designed to be easy to use and requires minimal configuration.

## Clone the Repository

To get started, clone the LocalCrag repository:

```bash
git clone https://github.com/LocalCrag/LocalCragApp.git localcrag
cd localcrag
```
## Configuration

Create an environment file by copying the example file:

```bash
cp .env.example .env
```

Set the environment variables in the `.env` file according to your needs. 

You can also create a `docker-compose.override.yml` file to override specific settings without modifying the original `docker-compose.yml` file.

A full list of available environment variables can be found [here](./environment-variables.md). Setting variables that are not included in the `.env.example` file has to be done in the `docker-compose.override.yml` file.

### Database role

The server does not connect to Postgres as the superuser `POSTGRES_USER`. On every start, the one-shot `database_app_role` service creates the role `POSTGRES_APP_USER` (default `localcrag_app`). It sets the role's password from `POSTGRES_APP_PASSWORD` and hands it the database and all its tables. The server connects with that role, which owns its data but cannot read files, run programs or reach other databases. Use a URL-safe password, e.g. `openssl rand -hex 32`.

**Upgrading an existing installation:** add `POSTGRES_APP_PASSWORD` (and optionally `POSTGRES_APP_USER`) to `.env` before `docker compose up -d`. Compose refuses to start without it. The first start hands the existing tables to the new role; nothing else needs to be done.

### Updates

`docker-compose.yml` runs the LocalCrag version it belongs to: every release updates the image tags in it. To update, pull the repository and restart:

```bash
git pull
docker compose pull
docker compose up -d
```

To run a different version, set `LOCALCRAG_VERSION` in `.env` (for example `LOCALCRAG_VERSION=1.80.0`).

### Automated updates (optional)

[Watchtower](https://containrrr.dev/watchtower/) can update LocalCrag automatically, by default daily at 4 AM. It is off unless you enable it, because it controls Docker through the Docker socket, which gives it root access to the host. It replaces containers only when their tag points to a newer image, so it needs the `latest` tag. To turn it on, set both in `.env`:

```bash
COMPOSE_PROFILES=autoupdate
LOCALCRAG_VERSION=latest
```

It is recommended to set up Watchtower [notifications](https://containrrr.dev/watchtower/notifications) to keep informed about updates and failures during the automated update process. For this, set `WATCHTOWER_NOTIFICATION_URL` in `.env`. Use `WATCHTOWER_MONITOR_ONLY=true` to only get notified when new versions are available.

**Upgrading from an older `docker-compose.yml`:** earlier versions started Watchtower by default and ran `latest`. After pulling, `docker compose up -d` no longer starts it, but leaves an existing Watchtower container running. If you don't enable the profile, remove it with `docker rm -f <COMPOSE_PROJECT_NAME>_watchtower`.

## Start the containers

Once you have configured the environment variables, you can start the LocalCrag application using Docker Compose:

```bash 
docker compose up -d
```

On first startup, your initial admin user will be created based on the `SUPERADMIN_FIRSTNAME`, `SUPERADMIN_LASTNAME`, and `SUPERADMIN_EMAIL` variables you set in the `docker-compose.override.yml` file.
You will get an E-Mail with the initial password for this user.

## Object storage

LocalCrag keeps uploaded images in an S3-compatible object store. The Compose setup starts two of them:

| Service | Ports | Purpose |
| --- | --- | --- |
| `storage` (MinIO) | 9000 (S3), 9001 (console) | Discontinued upstream. Still the default so existing installations keep serving their data. |
| `seaweedfs` | 8333 (S3), 8888 (filer UI, loopback only) | The replacement. |

Compose binds every port to `127.0.0.1`, so nothing is reachable from outside the server until a reverse proxy on the same host forwards it (see the Nginx example below). Only the S3 port belongs on that proxy: anonymous callers can only download objects, and uploads, deletes and listing require the `S3_USER` / `S3_PASSWORD` credentials. Never proxy the MinIO console on 9001, whose login is the storage root account, or the SeaweedFS filer UI on 8888, which has no authentication and accepts uploads and deletes. Reach them through an SSH tunnel instead (`ssh -L 9001:127.0.0.1:9001 your-server`, or `8888` for the filer).

> **MinIO installations from before this change:** the `storage` service used to run `mc anonymous set public`, which also let anonymous callers upload, delete and list objects. Pull the current `docker-compose.yml` and restart the service (`docker compose up -d storage`). Its start script replaces the bucket policy with a download-only one on every start. To check, run `docker exec <project>_minio mc anonymous get-json minio/<bucket>`: the only action listed should be `s3:GetObject`.

Which one the application actually uses is decided by `S3_ENDPOINT` in your `.env`. It defaults to MinIO. **If you are setting up a brand new instance**, put `S3_ENDPOINT=http://seaweedfs:8333` in your `.env` before the first start and point your reverse proxy at port 8333 — you then never touch MinIO at all.

### Migrating from MinIO to SeaweedFS

Existing instances need their objects copied before switching. Plan for a few minutes of downtime: the app has to be stopped while copying, otherwise uploads that arrive mid-copy are lost.

1. Get the current Compose setup, which adds the `seaweedfs` service:

   ```bash
   git pull
   docker compose up -d
   ```

2. Stop the parts of the application that accept uploads. MinIO and SeaweedFS keep running:

   ```bash
   docker compose stop server client
   ```

3. Copy every object from MinIO to SeaweedFS. This is a one-shot container that is not part of a normal `docker compose up`:

   ```bash
   docker compose --profile migration run --rm s3_migration
   ```

   It prints a listing of the copied objects and ends with `MinIO -> SeaweedFS copy complete.`. Re-running it is safe — it only transfers what changed.

4. Switch the application over by setting the endpoint in your `.env`:

   ```dotenv
   S3_ENDPOINT=http://seaweedfs:8333
   ```

5. If you serve object storage through a reverse proxy, repoint it from port 9000 to 8333. With the Nginx example further down, that means changing `proxy_pass http://localhost:9000;` to `proxy_pass http://localhost:8333;` in the `s3.your-domain.com` server block and reloading Nginx (`sudo nginx -t && sudo systemctl reload nginx`). `S3_ACCESS_ENDPOINT` itself does not change.

6. Start everything again and check that images load in the web interface:

   ```bash
   docker compose up -d
   ```

Leave MinIO running until you are confident the migration worked — it still holds the original copy of your files. A future LocalCrag release will drop the `storage` service, and only then should you remove its volume.

## Post-Installation Steps

> **Upgrading from a release that published ports on all interfaces:** `docker-compose.yml` now binds the client (4200), MinIO (9000, 9001) and SeaweedFS (8333) to `127.0.0.1`, like the API (5000) already was. With a reverse proxy on the same server, as below, nothing changes. If visitors or another machine reached those ports directly, put a reverse proxy with HTTPS on the server first.

For production use in a server environment you should follow up with e.g. setting up nginx as a reverse proxy and securing your instance with HTTPS. You can find more information on how to do this in the [Nginx documentation](https://nginx.org/en/docs/). Below we also provide a step-by-step guide for a simple example deployment on an Ubuntu server.

### Example Deployment on Ubuntu Server

Make sure all services are running on your server:

```bash
curl localhost:4200/api/health
```

This command should return a JSON response indicating that the server and all services are healthy.

#### Install Nginx

```bash
sudo apt update
sudo apt install nginx
``` 

#### Configure Nginx

Create a new Nginx configuration file for LocalCrag:

```bash 
sudo nano /etc/nginx/sites-available/localcrag
```

Add the following configuration to the file:

```nginx
server {
    listen 80;
    server_name your-domain.com  www.your-domain.com;
    
    client_max_body_size 50M; # Adjust as needed for your application

    location / {
        proxy_pass http://localhost:4200;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        # Needed for the per-client rate limits (login, password reset, sign-up).
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}

server {
    listen 80;
    server_name s3.your-domain.com;
    
    client_max_body_size 50M; # Adjust as needed for your S3 storage

    location / {
        # Port 9000 is MinIO. Use 8333 if S3_ENDPOINT points at SeaweedFS.
        proxy_pass http://localhost:9000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Also make sure that there are no other Nginx configuration files that conflict with this setup.

#### Client addresses for rate limits

Login, password reset, sign-up and the two-factor mails are rate-limited per client address. The `client` container accepts the client address from `X-Forwarded-For` only when the request comes from a loopback or private address (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `::1`, `fc00::/7`). That covers a reverse proxy on the same server, like the Nginx example above. It passes exactly that one address on to the API, which is why `TRUSTED_PROXY_HOPS` defaults to `1` in `docker-compose.yml`. Leave it at `1`.

- Your reverse proxy must send `X-Forwarded-For`. Nginx needs the `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` line shown above. Caddy and Traefik send it by default. Without it, every visitor shares one limit, and a few requests can block password reset for everyone.
- A proxy or CDN that reaches the server from a public address is not trusted. Its visitors then also share one limit.
- The API port 5000 is bound to `127.0.0.1`. Do not publish it, because a direct caller could send its own `X-Forwarded-For`.


#### Enable the Nginx Configuration

```bash
sudo ln -s /etc/nginx/sites-available/localcrag /etc/nginx/sites-enabled/
```

#### Test the Nginx Configuration

```bash
sudo nginx -t
```

If the test is successful, you will see a message indicating that the configuration is OK.  

#### Restart Nginx

```bash
sudo systemctl restart nginx
```

#### Secure Nginx with Let's Encrypt

To secure your Nginx server with HTTPS, you can use Let's Encrypt. First, install Certbot:

```bash
sudo apt install certbot python3-certbot-nginx
```

Then, run the following command to obtain and install a certificate:

```bash
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

This command will automatically configure Nginx to use the obtained certificate.

Do the same for the s3 endpoint:

```bash
sudo certbot --nginx -d s3.your-domain.com
```

#### Verify HTTPS Configuration

After obtaining the certificate, you can verify that your Nginx server is serving LocalCrag over HTTPS by visiting `https://your-domain.com` in your web browser.

#### Backup Configuration

For production deployments, it is recommended to set up regular backups of your LocalCrag instance. You can use the LocalCrag backup tool for this purpose: https://github.com/LocalCrag/LocalCragBackup

#### Final Steps

After completing the above steps, your LocalCrag instance should be up and running, accessible via your domain name with HTTPS enabled. You can now start using LocalCrag to manage your climbing routes and share them with the community.

The login credentials for the initial admin user will be sent to the email address you configured in the `docker-compose.override.yml` file. You can log in to the LocalCrag web interface using these credentials.
