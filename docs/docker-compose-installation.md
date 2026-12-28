# Installation

For deploying a LocalCrag instance, we provide a Docker Compose setup that includes all necessary services. This setup is designed to be easy to use and requires minimal configuration.

## Clone the Repository

To get started, clone the LocalCrag repository:

```bash
git clone https://github.com/LocalCrag/LocalCragApp.git localcrag
cd localcrag
```
> **Upgrading from LocalCrag 1.x?** Follow the [2.0 upgrade guide](./upgrade-to-v2.md).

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

### Postgres 18

LocalCrag 2.0 runs Postgres 18. Postgres 17 kept its data in the `database` volume; Postgres 18 uses the new `postgresql` volume. On the first start after the upgrade, the one-shot `database_upgrade` service copies the data over with `pg_upgrade`, before the database starts. On fresh installs, and on every later start, it does nothing.

- Postgres must have shut down cleanly before the upgrade, which `docker compose down` or `docker compose up -d` after `git pull` does.
- The disk needs room for a second copy of the database. Uploads are not part of it.
- The `database` volume stays as it was. If the upgrade fails, `docker compose logs database_upgrade` says why, and LocalCrag 1.80.0 still starts from the old volume, with the data as it was before the upgrade. Once the new version has run well for a while, delete it with `docker volume rm <COMPOSE_PROJECT_NAME>_database`.

### Updates

`docker-compose.yml` runs the LocalCrag version it belongs to: every release updates the image tags in it. To update, pull the repository and restart:

```bash
git pull
docker compose pull
docker compose up -d
```

To run a different version, set `LOCALCRAG_VERSION` in `.env` (for example `LOCALCRAG_VERSION=1.80.0`). It sets the server and client images only; the `database_upgrade` image stays at the release version of `docker-compose.yml`.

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

LocalCrag keeps uploaded images in the S3-compatible object store SeaweedFS (`seaweedfs` service). Its S3 port 8333 serves the files; the filer UI on 8888 browses them.

Compose publishes two ports, the client (4200) and the S3 port (8333), and binds both to `127.0.0.1`, so nothing is reachable from outside the server until a reverse proxy on the same host forwards it (see the Nginx example below). Only the S3 port belongs on that proxy, and only for downloads: browsers fetch files with `GET` and `HEAD`, while the server uploads over the internal Docker network (`S3_ENDPOINT`). The example below refuses every other method on the S3 host with `limit_except`, so the `S3_USER` / `S3_PASSWORD` account cannot upload, delete or list from the internet even if its key leaks. Anonymous callers can only download objects of `S3_BUCKET`. The server's account is limited to `S3_BUCKET`; it cannot create buckets or change SeaweedFS settings.

The filer UI on 8888 has no authentication and accepts uploads and deletes, so `docker-compose.yml` does not publish it. Never forward it from a reverse proxy. To browse the stored files, publish it on the server's loopback with the override file `docker-compose.filer.yml`, reach it through an SSH tunnel, and close it again when you are done:

```bash
docker compose -f docker-compose.yml -f docker-compose.filer.yml up -d seaweedfs   # on the server
ssh -L 8888:127.0.0.1:8888 your-server                                             # on your machine, then open http://localhost:8888
docker compose up -d seaweedfs                                                     # on the server: closes the port again
```

Each of the two `up` commands restarts SeaweedFS, so files do not load for a few seconds. While the port is open, every process on the server can reach the filer.

### Secret spots and uploads

Uploads (images, videos and other files) are stored as public objects under random, unguessable names, and anyone with an object's URL can download it without signing in. Secret spots, including the links to their uploads, are hidden from users without member status, but the files themselves are not checked. Anyone who once saw a file's URL can keep opening it, even after the spot is made secret or they lose member status, until the file is deleted. Don't upload truly sensitive images.

> **Upgrading from MinIO:** LocalCrag 2.0 no longer ships MinIO or the tools to copy its files. If your `.env` does not set `S3_ENDPOINT=http://seaweedfs:8333`, your uploads are probably still in MinIO. Migrate on LocalCrag 1.80.0 first, following [its migration steps](https://github.com/LocalCrag/LocalCragApp/blob/v1.80.0/docs/docker-compose-installation.md#migrating-from-minio-to-seaweedfs), then upgrade. The MinIO volume (`<project>_storage`) is no longer part of `docker-compose.yml`, so Compose leaves it alone. Delete it with `docker volume rm` once you no longer need it.

## Post-Installation Steps

> **Upgrading from a release that published ports on all interfaces:** `docker-compose.yml` now binds the client (4200) and SeaweedFS (8333) to `127.0.0.1`, and no longer publishes the API (5000) or the SeaweedFS filer UI (8888) at all. With a reverse proxy on the same server that forwards to 4200 and 8333, as below, nothing changes. If visitors or another machine reached those ports directly, put a reverse proxy with HTTPS on the server first. If something on the server called the API on `localhost:5000`, point it at `localhost:4200`, which serves the same `/api/...` paths. The filer UI is available through `docker-compose.filer.yml`, see [Object storage](#object-storage).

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

    # Uploads (up to 2 GiB for videos) are streamed to the client container instead of
    # buffered here. It checks the session before it stores the body, so anonymous
    # clients cannot fill this server's disk.
    location /api/upload {
        client_max_body_size 2050M;
        proxy_request_buffering off;
        proxy_pass http://localhost:4200;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}

server {
    listen 80;
    server_name s3.your-domain.com;

    location / {
        # Browsers only download files here; the server uploads over the internal
        # network. Refuse every other method (PUT, POST, DELETE, ...), so the storage
        # account cannot be used from the internet even if its key leaks.
        limit_except GET HEAD {
            deny all;
        }
        proxy_pass http://localhost:8333;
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
- The API port 5000 is not published on the server. Do not publish it, not even on `127.0.0.1`, because a direct caller could send its own `X-Forwarded-For`. The API is reachable through the client on port 4200 (`/api/...`).

The `client` container also limits uploads per client address: 10 at a time, and 5 requests per second with bursts of 50. It buffers an upload in its `/tmp` only after the API has confirmed the session, and answers `401` to anonymous uploads before reading their body. Your reverse proxy should not buffer uploads itself; the `location /api/upload` block above turns that off.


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

#### Enable HSTS (recommended)

The `client` container already sends a Content-Security-Policy, `X-Frame-Options`, `X-Content-Type-Options` and `Referrer-Policy` with every response. Strict-Transport-Security (HSTS) has to come from the proxy that terminates HTTPS, because the container only sees plain HTTP. It tells browsers to use HTTPS for your domain from then on, so an attacker on the network can't downgrade a visitor to HTTP.

Once HTTPS works, add this line to each `server` block that Certbot set up with `listen 443 ssl` (the LocalCrag domain and the S3 domain):

```nginx
add_header Strict-Transport-Security "max-age=31536000" always;
```

Then run `sudo nginx -t` and `sudo systemctl reload nginx`. With Caddy, add `header Strict-Transport-Security "max-age=31536000"` to the site block. With Traefik, use a `headers` middleware with `stsSeconds: 31536000`.

Browsers remember the header for `max-age` seconds (one year here). Add it only once you plan to keep the domain on HTTPS. Leave out `includeSubDomains` and `preload` unless every subdomain of your domain serves HTTPS.

#### Backup Configuration

For production deployments, it is recommended to set up regular backups of your LocalCrag instance. You can use the LocalCrag backup tool for this purpose: https://github.com/LocalCrag/LocalCragBackup

#### Final Steps

After completing the above steps, your LocalCrag instance should be up and running, accessible via your domain name with HTTPS enabled. You can now start using LocalCrag to manage your climbing routes and share them with the community.

The login credentials for the initial admin user will be sent to the email address you configured in the `docker-compose.override.yml` file. You can log in to the LocalCrag web interface using these credentials.
