# Sosmed Saver

Aplikasi Android sederhana berbasis **React Native + Expo (SDK 58)** untuk mengunduh foto dan video dari tautan media sosial (TikTok, Instagram, X/Twitter, Reddit, Facebook, Pinterest, maupun link langsung), dilengkapi **Self-Hosted Go Server (Zero Dependencies)** untuk **Expo OTA Updates v1** dan **Media Extractor**.

## Arsitektur (Zero External Runtime Dependencies)

Proyek ini terdiri dari 2 bagian:

1. **Aplikasi Android (`App.tsx`, `src/`)** — React Native + Expo SDK 58.
2. **Backend Mandiri (`server/`)** — **1 binary Go murni (`stdlib` saja, 0 library pihak ketiga, tanpa `yt-dlp`, tanpa Node.js, tanpa Python, tanpa Docker)**:
   - **Expo OTA Updates v1 Server** (`/ota/manifest`, `/ota/assets`, `/ota/publish`, `/ota/status`)
   - **Native Media Extractor** (`POST /api/resolve` dan `POST /`, kompatibel kontrak **Cobalt API v10**) untuk TikTok, X/Twitter, Instagram, Reddit, Facebook, Pinterest, & Link Langsung
   - Dilengkapi **SSRF Protection** (blokir IP lokal/privat & DNS rebinding), **Per-IP Rate Limiter**, **In-Memory TTL Cache (10 menit)**, dan **API Key auth** opsional.
   - Jejak resource sangat kecil: **~10–15 MB RAM saat idle**, cocok untuk VPS kecil seperti Server Kusuma.

## Struktur Proyek

```text
sosmed-saver/
├── App.tsx                                 # Root app, tab navigasi, banner OTA
├── app.json                                # Konfigurasi Expo, izin Android, expo-updates
├── eas.json                                # Profil build opsional
├── scripts/
│   ├── publish-ota.ps1                     # Script Windows: expo export + upload OTA ke server Go
│   └── publish-ota.sh                      # Script Linux/macOS/CI: expo export + upload OTA
├── server/                                 # Zero-dependency Go server (stdlib only)
│   ├── go.mod                              # 0 external require
│   ├── cmd/sosmedserver/main.go            # Entry point HTTP server
│   ├── internal/
│   │   ├── cache/ttl_cache.go              # Bounded in-memory TTL cache
│   │   ├── extractor/                      # Native HTTP extractor (Cobalt v10 compatible)
│   │   ├── ota/                            # Expo Updates v1 manifest, assets, zip publisher
│   │   └── security/                       # SSRF-safe HTTP client & per-IP rate limiter
│   └── deploy/
│       ├── sosmedserver.service            # Unit systemd untuk Linux (Server Kusuma)
│       ├── Caddyfile                       # Contoh reverse proxy Caddy (HTTPS otomatis)
│       └── nginx-sosmed.conf               # Contoh reverse proxy Nginx
├── src/                                    # Source code React Native Expo
└── tests/                                  # Unit test aplikasi React Native
```

## Menjalankan & Menguji di Lokal

### 1. Aplikasi React Native
```bash
npm install
npm run typecheck
npm test
npm run start
```

### 2. Server Go (Zero Dependencies)
```bash
cd server
go vet ./...
go test -v ./...

# Jalankan lokal
OTA_ADMIN_TOKEN=rahasia-lokal PORT=8090 go run ./cmd/sosmedserver
```

### 3. Cross-Compile Binary Linux untuk Server Kusuma
```bash
cd server
# Untuk VPS x86_64 (amd64)
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o bin/sosmedserver-linux-amd64 ./cmd/sosmedserver

# Untuk VPS ARM64
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath -ldflags="-s -w" -o bin/sosmedserver-linux-arm64 ./cmd/sosmedserver
```

## Deploy ke Server Kusuma (Linux)

1. Unduh binary `sosmedserver-linux-amd64` dari **GitHub Releases** (atau hasil build lokal) ke `/opt/sosmedserver/sosmedserver` lalu `chmod +x /opt/sosmedserver/sosmedserver`.
2. Salin `server/deploy/sosmedserver.service` ke `/etc/systemd/system/sosmedserver.service`, sesuaikan `PUBLIC_URL`, `OTA_ADMIN_TOKEN`, dan `API_KEY`.
3. Aktifkan service:
   ```bash
   sudo mkdir -p /opt/sosmedserver/data
   sudo chown -R www-data:www-data /opt/sosmedserver
   sudo systemctl daemon-reload
   sudo systemctl enable --now sosmedserver
   ```
4. Pasang reverse proxy HTTPS menggunakan `server/deploy/Caddyfile` atau `server/deploy/nginx-sosmed.conf`.
5. Uji endpoint kesehatan: `curl https://sosmed.domain-kusuma.com/healthz`.

## Cara Kirim Update OTA ke Server Kusuma

1. Pastikan `updates.url` di `app.json` menunjuk ke `https://sosmed.domain-kusuma.com/ota/manifest` (lalu build APK sekali).
2. Setiap ada perubahan kode JS/UI, kirim update OTA cukup dengan 1 perintah:
   - **Windows (PowerShell):**
     ```powershell
     .\scripts\publish-ota.ps1 -ServerUrl "https://sosmed.domain-kusuma.com" -AdminToken "TOKEN_ADMIN_KAMU" -RuntimeVersion "1.0.0"
     ```
   - **Linux/macOS:**
     ```bash
     ./scripts/publish-ota.sh "https://sosmed.domain-kusuma.com" "TOKEN_ADMIN_KAMU" "1.0.0"
     ```
   - **GitHub Actions:** Tambahkan secrets `OTA_SERVER_URL` dan `OTA_ADMIN_TOKEN` di repository, lalu jalankan workflow **CI & Self-Hosted OTA Publish**.

## Build APK Android di Lokal

```bash
npx expo prebuild --platform android --clean
cd android
./gradlew assembleRelease
```

Hasil APK: `android/app/build/outputs/apk/release/app-release.apk`

## Lisensi

MIT
