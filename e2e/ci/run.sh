#!/usr/bin/env bash
# From the repository root, with prebuilt frontend, backend and PostgreSQL images.
set -euo pipefail
: "${FRONTEND_IMAGE:?}" "${BACKEND_IMAGE:?}" "${POSTGRES_IMAGE:?}"
run_id="rha-qa-$(openssl rand -hex 6)"
export POSTGRES_PASSWORD="$(openssl rand -hex 20)"
export DB_PASSWORD="$POSTGRES_PASSWORD"
export JWT_SECRET="$(openssl rand -hex 40)"
cleanup() {
  docker rm -fv "$run_id-web" "$run_id-api" "$run_id-db" >/dev/null 2>&1 || true
  docker network rm "$run_id" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker network create "$run_id" >/dev/null
docker run -d --name "$run_id-db" --network "$run_id" --network-alias postgres \
  -e POSTGRES_PASSWORD -e POSTGRES_USER=rha -e POSTGRES_DB=rha "$POSTGRES_IMAGE" >/dev/null
for ((i=0;i<60;i++)); do
  if docker exec "$run_id-db" pg_isready -h localhost -U rha >/dev/null 2>&1; then break; fi
  sleep 1
done
docker run -d --name "$run_id-api" --network "$run_id" --network-alias backend \
  -e SPRING_PROFILES_ACTIVE=prod -e DB_URL=jdbc:postgresql://postgres:5432/rha \
  -e DB_USERNAME=rha -e DB_PASSWORD -e JWT_SECRET -e MAIL_HOST=mail.invalid \
  -e MAIL_USERNAME=qa -e MAIL_PASSWORD=unused -e MAIL_FROM=qa@example.invalid "$BACKEND_IMAGE" >/dev/null
docker run -d --name "$run_id-web" --network "$run_id" -p 127.0.0.1::80 "$FRONTEND_IMAGE" >/dev/null
export BASE_URL="http://$(docker port "$run_id-web" 80/tcp)"
for ((i=0;i<150;i++)); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/v1/lessons" || true)
  if [[ "$code" == 401 ]]; then break; fi
  sleep 1
done
[[ "$code" == 401 ]] || { echo "Test stack did not become ready"; exit 1; }
pw="$(openssl rand -hex 18)Aa1"
hash=$(printf '%s\n' "$pw" | htpasswd -inB qa | cut -d: -f2 | tr -d '\n')
docker exec -i "$run_id-db" psql -X -v ON_ERROR_STOP=1 -U rha -v "hash=$hash" <e2e/ci/seed.sql
for role in ADMIN MEMBER INSTRUCTOR; do
  export "E2E_${role}_EMAIL=$(echo "$role" | tr '[:upper:]' '[:lower:]')@example.invalid"
  export "E2E_${role}_PASSWORD=$pw"
done
export QA_LESSON_ID="$(docker exec "$run_id-db" psql -U rha -Atc 'SELECT id FROM lessons')"
cd e2e
npm test -- --workers=3
npm run test:timetable -- --workers=3
npx --no-install playwright test --config playwright.lifecycle.config.ts
