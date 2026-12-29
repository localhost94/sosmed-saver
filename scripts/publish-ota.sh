#!/usr/bin/env bash
set -euo pipefail

SERVER_URL="${1:?Usage: ./scripts/publish-ota.sh <SERVER_URL> <ADMIN_TOKEN> [RUNTIME_VERSION]}"
ADMIN_TOKEN="${2:?Usage: ./scripts/publish-ota.sh <SERVER_URL> <ADMIN_TOKEN> [RUNTIME_VERSION]}"
RUNTIME_VERSION="${3:-1.0.0}"

echo "==> 1. Export bundle Expo untuk Android..."
npx expo export --platform android --output-dir dist --clear

ZIP_PATH="$(mktemp /tmp/sosmed-ota-XXXXXX.zip)"
trap 'rm -f "$ZIP_PATH"' EXIT

echo "==> 2. Kompres folder dist..."
(cd dist && zip -qr "$ZIP_PATH" .)

ENDPOINT="${SERVER_URL%/}/ota/publish?runtimeVersion=${RUNTIME_VERSION}"
echo "==> 3. Upload OTA ke ${ENDPOINT}..."
curl -fsS -X POST \
  -H "Authorization: Bearer ${ADMIN_TOKEN}" \
  -H "Content-Type: application/zip" \
  --data-binary "@${ZIP_PATH}" \
  "$ENDPOINT"
echo ""
echo "==> Selesai!"
