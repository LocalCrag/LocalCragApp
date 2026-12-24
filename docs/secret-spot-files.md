# Files of secret spots

Uploaded files are public objects in the bucket, and browsers load them straight from object storage. An image of a secret spot would then be protected only by its unguessable URL: anyone who once had the URL could keep loading it, also after losing the member role.

So LocalCrag keeps the files of secret spots apart:

- Their objects are moved under the key prefix `private/` in the same bucket, without the `public-read` ACL.
- The API serves them at `/api/files/private/<name>`, only to users who may see secret spots (members, moderators and admins). Everyone else gets a `404`.
- The old storage URL stops working as soon as the file is moved.

## Which files are private

A file is private when a secret crag, sector, area or line uses it and nothing public does:

| Use of the file | Private when |
| --- | --- |
| Topo image | its area is secret |
| Header image of a crag, sector or area | that crag, sector or area is secret |
| Gallery image | it is tagged with at least one secret crag, sector, area or line |

These stay public, also when they belong to a secret spot:

- Images embedded in a description or another rich text. The stored text contains the storage URL.
- Uploaded videos.
- Files that also have a public use, for example an image that is the topo image of a secret area and the header image of a public crag.
- Avatars, the region image and the instance logos.

A background job checks every minute. It moves files into `private/` when a spot becomes secret or a new file is attached to a secret spot, and moves them back when the spot becomes public. After the upgrade, the first runs move the files of all existing secret spots. Until a new upload is attached and moved, it is a public object like any other upload.

## What the storage has to do

The move only helps if anonymous clients cannot read `private/`. Before the job moves anything into the prefix, it writes `private/access-probe` and requests it without credentials. If storage answers anything but `401` or `403`, nothing is moved and the server logs an error once an hour that names this page.

| Storage | What is needed |
| --- | --- |
| Bundled SeaweedFS, Docker Compose | The `anonymous` identity may only read keys that start with a hex digit. The current `docker-compose.yml` writes it like that. After an upgrade, take over the `seaweedfs_config` service from the new file, then run `docker compose up -d` and `docker compose restart seaweedfs`. |
| Bundled SeaweedFS, Helm | Nothing. The chart writes the identity file. |
| AWS S3, DigitalOcean Spaces and other stores that enforce object ACLs | Nothing, as long as no bucket policy makes the whole bucket public. |
| Stores that publish the bucket by policy, such as MinIO | Change the policy so that anonymous clients cannot read `private/*`. |

Uploads are named by a random hex id, so the SeaweedFS rule covers every public file. If you put objects with other names into the bucket yourself and need them public, add a read action for them to the `anonymous` identity.

## Turning it off

Set `S3_PRIVATE_SECRET_FILES=false`. The job then moves all private files back to their public place.

## Limits

- A reverse proxy or CDN in front of the bucket may keep serving a copy of a file it cached before the file was moved, until that copy expires.
- The API streams private files from object storage itself. Browsers cache them for an hour.
- Backups of the bucket include `private/`. Treat them accordingly.
