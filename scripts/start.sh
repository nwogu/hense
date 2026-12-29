#!/bin/sh
set -eu
sh setup.sh
docker compose up -d --wait db
arch=$(docker info --format '{{.Architecture}}')
case "$arch" in
  aarch64|arm64) arch=arm64 ;;
  x86_64|amd64) arch=amd64 ;;
  *) echo "Unsupported local architecture $arch"; exit 1 ;;
esac
mkdir -p .local storage/uploads
# Linux bind mounts retain the developer's UID, which can differ from node's.
if [ "$(uname -s)" = Linux ] && [ "$(id -u)" != 0 ]; then
    export HENSE_LOCAL_USER="$(id -u):$(id -g)"
fi
docker compose build web
docker compose up -d mail
GOOS=linux GOARCH=$arch CGO_ENABLED=0 go build -o .local/app .
GOOS=linux GOARCH=$arch CGO_ENABLED=0 go build -o .local/media ./cmd/media
docker compose up -d --force-recreate media
npm run build:ssr
docker compose up -d --force-recreate --no-deps ssr web
url="http://localhost:${HENSE_PORT:-8097}/"
for attempt in $(seq 1 45); do
    if curl -fs --max-time 4 "$url" >/dev/null; then
        echo "Hense is ready at $url"
        exit 0
    fi
    sleep 1
done
echo 'Hense did not start. Check docker compose logs web ssr.' >&2
exit 1
