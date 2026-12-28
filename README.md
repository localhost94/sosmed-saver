# Sosmed Saver

Aplikasi Android sederhana berbasis **React Native + Expo (SDK 58)** untuk mengunduh foto dan video dari tautan media sosial (TikTok, Instagram, X/Twitter, Reddit, YouTube, Facebook, Pinterest, maupun link media langsung), lengkap dengan **Expo OTA Updates (`expo-updates`)** dan dukungan build APK secara lokal.

## Fitur Utama

- **Deteksi Platform Otomatis**: Tempel teks share langsung dari aplikasi sosmed (URL otomatis diekstrak dari caption).
- **Multi-Provider Media Resolver**:
  - **TikTok**: Video HD/Standar tanpa watermark, slideshow foto, dan audio MP3.
  - **X / Twitter**: Foto kualitas asli, video MP4 bitrate tertinggi, dan GIF.
  - **Reddit**: Video dan foto publik langsung dari postingan.
  - **Instagram**: Embed resolver bawaan + dukungan **Cobalt API** opsional di menu Pengaturan.
  - **YouTube, Facebook, Pinterest, dll.**: Didukung lewat konfigurasi **Cobalt API (v10)** di menu Pengaturan.
  - **Link Langsung**: Mendukung URL `.mp4`, `.jpg`, `.png`, `.webp`, `.mp3`, dll.
- **Unduhan Progresif & Simpan ke Galeri**: Progres unduhan real-time dengan tombol batal, tersimpan otomatis ke album `Sosmed Saver` di Galeri Android.
- **Riwayat Unduhan**: Lihat riwayat file yang sudah diunduh, bagikan ulang ke WhatsApp/Telegram, atau hapus file.
- **Update OTA (Over-The-Air)**:
  - Terintegrasi dengan `expo-updates` (`runtimeVersion: appVersion`, pengecekan otomatis saat aplikasi dibuka, plus tombol cek & pasang manual di menu **Pengaturan**).
  - Pengecekan rilis APK terbaru melalui **GitHub Releases** untuk pembaruan native.

## Struktur Proyek

```text
sosmed-saver/
├── App.tsx                             # Root app, tab navigasi, banner OTA
├── app.json                            # Konfigurasi Expo, izin Android, dan expo-updates
├── eas.json                            # Profil EAS Build & Update channels
├── src/
│   ├── components/
│   │   ├── history-item.tsx            # Kartu item riwayat unduhan
│   │   ├── media-preview-card.tsx      # Preview media & tombol unduh dengan progress bar
│   │   ├── ota-update-card.tsx         # Kartu status & kontrol Update OTA
│   │   └── platform-badge.tsx          # Badge deteksi platform sosmed
│   ├── screens/
│   │   ├── home-screen.tsx             # Layar utama input tautan & unduh
│   │   ├── history-screen.tsx          # Layar riwayat unduhan
│   │   └── settings-screen.tsx         # Layar pengaturan, Cobalt API, & OTA
│   ├── services/
│   │   ├── media-downloader.ts         # DownloadTask (expo-file-system) + MediaLibrary
│   │   ├── media-resolver.ts           # Multi-provider resolver (TikTok, X, IG, Reddit, Cobalt)
│   │   ├── ota-updater.ts              # Wrapper expo-updates + GitHub Releases checker
│   │   ├── platform-detector.ts        # Ekstraktor URL & detektor platform
│   │   └── storage.ts                  # Persistensi riwayat & pengaturan (AsyncStorage)
│   ├── theme/tokens.ts                 # Token desain (warna, spacing, radius)
│   └── types/media.ts                  # Definisi tipe TypeScript
└── tests/
    └── platform-and-resolver.test.ts   # Unit test detektor & resolver
```

## Menjalankan Secara Lokal

```bash
npm install
npm run typecheck
npm test
npm run start
```

## Build APK Android di Lokal

Pastikan **JDK 17** dan **Android SDK (`ANDROID_HOME`)** sudah terpasang:

```bash
# 1. Generate proyek native Android dari konfigurasi Expo
npx expo prebuild --platform android --clean

# 2. Build APK Release lokal
cd android
./gradlew assembleRelease
```

Hasil APK berada di:
`android/app/build/outputs/apk/release/app-release.apk`

## Cara Mengaktifkan & Mengirim Update OTA

Aplikasi ini sudah terkonfigurasi dengan `expo-updates` (`app.json` & `eas.json`). Untuk mulai mengirim update OTA ke perangkat yang sudah menginstall APK:

1. Login ke akun Expo dan hubungkan proyek EAS:
   ```bash
   npx eas-cli login
   npx eas-cli init
   npx eas-cli update:configure
   ```
2. Build ulang APK sekali setelah `updates.url` di `app.json` menunjuk ke project ID EAS milikmu.
3. Setiap kali ada perubahan kode JS/UI, kirim update OTA tanpa build ulang APK:
   ```bash
   npx eas-cli update --branch production --message "Perbaikan tampilan & resolver"
   ```
4. Atau jalankan workflow **CI & Expo OTA Update** di tab GitHub Actions (setelah menambahkan secret `EXPO_TOKEN` di repository).

## Lisensi

MIT
