#!/usr/bin/env bash
# Called by the production backend release with the Compose environment already set.
set -euo pipefail
base=$1
bundle=$(cd "$(dirname "$0")" && pwd)
installed=/opt/rha/compose.override.yaml
candidate="$bundle/compose.override.yaml"

db_compose() {
  local override=$1
  shift
  docker compose -f "$base" -f "$override" "$@"
}

# Never replace unrelated host customizations as part of an image update.
config_fingerprint() {
  db_compose "$1" config --format json | python3 -c '
import hashlib, json, sys
config = json.load(sys.stdin)
del config["services"]["postgres"]["image"]
print(hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest())'
}

image_name() {
  db_compose "$1" config --format json | python3 -c 'import json, sys; print(json.load(sys.stdin)["services"]["postgres"]["image"])'
}

desired=$(image_name "$candidate")
running=$(docker inspect -f '{{.Config.Image}}' rha-postgres)
if [[ $running == "$desired" ]] && cmp -s "$candidate" "$installed"; then
  db_compose "$installed" up -d --no-deps --no-recreate --wait --wait-timeout 100 postgres
  exit 0
fi
previous_definition=$(config_fingerprint "$installed")
next_definition=$(config_fingerprint "$candidate")
[[ "$previous_definition" == "$next_definition" ]] || { echo 'PostgreSQL configuration differs from the release'; exit 1; }
previous=$(image_name "$installed")
[[ $running == "$previous" || $running == "$desired" ]] || { echo 'PostgreSQL image differs from Compose'; exit 1; }

volume=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' rha-postgres)
[[ "$volume" == "rha-postgres-data" ]] || { echo 'Unexpected PostgreSQL data volume'; exit 1; }
docker build -t "$desired" "$bundle"
exec 9>/run/rha-postgres-backup.lock
flock -w 300 9
cluster_id() {
  docker exec -u postgres rha-postgres psql -XAtq -U rha -d rha -c 'select system_identifier from pg_control_system()'
}
backup_check() {
  docker exec -u postgres rha-postgres pgbackrest --stanza=rha check
}
identifier=$(cluster_id)
[[ "$identifier" =~ ^[0-9]+$ ]]
docker exec -u postgres rha-postgres pgbackrest --stanza=rha --output=json info |
  python3 -c '
import json, sys
ok = any(s["name"] == "rha" and s["status"]["code"] == 0 and
         any(b["type"] == "full" and not b.get("error") for b in s["backup"])
         for s in json.load(sys.stdin))
sys.exit(0 if ok else "No healthy full backup")'
backup_check
# Keep the old override and image available until the cluster and WAL archive are verified.
apply_db() {
  db_compose "$1" up -d --no-deps --no-build --wait --wait-timeout 120 postgres
}
if apply_db "$candidate" && [[ $(cluster_id) == "$identifier" ]] && backup_check; then
  install -m 0644 "$bundle/Dockerfile" "$bundle/pgbackrest.conf" /opt/rha/postgres-backup/image/
  staged=$(mktemp /opt/rha/.postgres-override.XXXXXX)
  install -m 0600 "$candidate" "$staged"
  mv -f "$staged" "$installed"
  echo "PostgreSQL image and WAL archive verified: $desired"
else
  echo 'Database patch verification failed, restoring the previous image' >&2
  apply_db "$installed"
  [[ $(cluster_id) == "$identifier" ]]
  backup_check
  exit 1
fi
