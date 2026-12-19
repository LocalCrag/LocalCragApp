#!/bin/bash
# Upgrades a Postgres 17 data directory to Postgres 18 before Postgres starts. The
# entrypoint of the localcrag-postgres-upgrade image (Dockerfile next to it), which has
# the binaries of both versions; runs as the postgres user. pg_upgrade copies the data:
# the old directory stays as it was and remains the fallback until the admin deletes it.
#
#   OLD_PGDATA  the Postgres 17 data directory; missing or empty on a fresh install
#   NEW_PGDATA  the data directory the Postgres 18 image uses
#
# Does nothing when NEW_PGDATA already holds a cluster or there is no old one.
set -euo pipefail

: "${OLD_PGDATA:?}" "${NEW_PGDATA:?}"
OLD_BIN=/usr/lib/postgresql/17/bin
NEW_BIN=/usr/lib/postgresql/18/bin

if [ -s "$NEW_PGDATA/PG_VERSION" ]; then
  echo "Postgres $(cat "$NEW_PGDATA/PG_VERSION") data found in $NEW_PGDATA, no upgrade needed."
  exit 0
fi
if [ ! -s "$OLD_PGDATA/PG_VERSION" ]; then
  echo "No earlier Postgres data in $OLD_PGDATA, no upgrade needed."
  exit 0
fi
old_version=$(cat "$OLD_PGDATA/PG_VERSION")
if [ "$old_version" != 17 ]; then
  echo "Found Postgres $old_version data in $OLD_PGDATA. Only Postgres 17 can be upgraded here." >&2
  exit 1
fi

# A lock file means Postgres 17 is still running on this data, possibly in another
# container, or it was killed. Either way pg_upgrade must not touch the data yet.
if [ -e "$OLD_PGDATA/postmaster.pid" ]; then
  echo "Postgres 17 is still running on $OLD_PGDATA, or it did not shut down cleanly ($OLD_PGDATA/postmaster.pid exists)." >&2
  echo "Stop the old database and start again. If it crashed, start the previous LocalCrag version once and stop it cleanly." >&2
  exit 1
fi

# Postgres refuses a data directory that others can write to. Kubernetes widens the
# mode when the pod sets fsGroup, and the official entrypoint narrows it again before
# each start, so do the same here.
chmod 700 "$OLD_PGDATA"

# The new cluster needs the old one's install user, encoding, locale and checksum
# setting, or pg_upgrade refuses. Single-user mode reads them without a password.
settings=$(
  "$OLD_BIN/postgres" --single -D "$OLD_PGDATA" -j template1 <<'SQL'
SELECT r.rolname, pg_encoding_to_char(d.encoding) AS enc, d.datcollate, d.datctype
FROM pg_authid r, pg_database d WHERE r.oid = 10 AND d.datname = 'template0';
SQL
)
field() { printf '%s\n' "$settings" | sed -n "/[0-9]: $1 = \"/{s/^[^\"]*\"\\([^\"]*\\)\".*/\\1/p;q;}"; }
install_user=$(field rolname)
encoding=$(field enc)
collate=$(field datcollate)
ctype=$(field datctype)
if [ -z "$install_user" ] || [ -z "$encoding" ] || [ -z "$collate" ] || [ -z "$ctype" ]; then
  printf 'Could not read the settings of the old cluster:\n%s\n' "$settings" >&2
  exit 1
fi
controldata=$("$OLD_BIN/pg_controldata" "$OLD_PGDATA")
if printf '%s\n' "$controldata" | grep -q '^Data page checksum version:[[:space:]]*0$'; then
  checksums=--no-data-checksums
else
  checksums=--data-checksums
fi

# Work in a directory of its own and rename it only once everything succeeded, so an
# interrupted upgrade starts over on the next start instead of leaving half a cluster.
work="$NEW_PGDATA.upgrading"
rm -rf "$work"
mkdir -p "$work"
chmod 700 "$work"
cd "$(dirname "$work")"

echo "Upgrading Postgres 17 data in $OLD_PGDATA to Postgres 18 in $NEW_PGDATA."
"$NEW_BIN/initdb" -D "$work" -U "$install_user" --encoding="$encoding" \
  --lc-collate="$collate" --lc-ctype="$ctype" "$checksums"
"$NEW_BIN/pg_upgrade" -b "$OLD_BIN" -B "$NEW_BIN" -d "$OLD_PGDATA" -D "$work" \
  -U "$install_user" --copy

# Access rules are not part of pg_upgrade. The old ones allowed password logins over
# the network, which the Postgres image sets up only when it creates a cluster itself.
cp "$OLD_PGDATA/pg_hba.conf" "$OLD_PGDATA/pg_ident.conf" "$work/"

# Start the new cluster once, on a socket only this script uses: apply the extension
# updates pg_upgrade asks for, and collect the planner statistics it does not carry over.
"$NEW_BIN/pg_ctl" -D "$work" -w -o "-c listen_addresses='' -c unix_socket_directories='$PWD'" start
if [ -s update_extensions.sql ]; then
  "$NEW_BIN/psql" -h "$PWD" -U "$install_user" -d postgres -v ON_ERROR_STOP=1 -f update_extensions.sql
fi
"$NEW_BIN/vacuumdb" -h "$PWD" -U "$install_user" --all --analyze-in-stages --missing-stats-only
"$NEW_BIN/pg_ctl" -D "$work" -w stop
rm -f update_extensions.sql delete_old_cluster.sh

mv "$work" "$NEW_PGDATA"
echo "Upgrade complete. The Postgres 17 data in $OLD_PGDATA is unchanged; delete it once the upgrade has proven itself."
