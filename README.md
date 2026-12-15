# Kasa — Offline-First Personal Finance App

[![Download Android APK](https://img.shields.io/badge/Download-Android%20APK-18181B?style=for-the-badge&logo=android&logoColor=4ADE80)](https://github.com/hanifaslam/kasa/releases/latest)

Aplikasi pencatat keuangan pribadi berbasis **Expo / React Native** dengan pendekatan **Offline-First**, desain **Dark-First Monokrom** (NativeWind v4 + React Native Reusables / RNR), dan fokus pada pencatatan transaksi di bawah **5 detik** (< 3 tap).

## Download Aplikasi (Android)
Buka halaman [**GitHub Releases Terbaru**](https://github.com/hanifaslam/kasa/releases/latest), unduh file **`Kasa-v*.apk`** di bagian **Assets**, lalu install langsung di HP Android.

## Buka di iPhone (Expo Go — Tanpa Apple Developer Account)
1. Install **Expo Go** di App Store pada iPhone.
2. Buka aplikasi **Expo Go**, login dengan akun Expo yang terdaftar (atau buka dashboard [**EAS Updates**](https://expo.dev/accounts/ccokicokii/projects/kasa/updates) lalu scan QR code dari branch **`preview`**).
3. Tap proyek **Kasa** → branch **`preview`**. Aplikasi bisa langsung dipakai kapan saja tanpa laptop menyala, dan otomatis mendapat update terbaru setiap kali ada perubahan di `main` (via workflow `Publish EAS Update`).

## Fitur Utama

### Fase 1: Core MVP (Offline-First)
- **Quick Entry (< 3 Tap):** Tombol `+` di *thumb-zone* membuka modal dengan custom numpad instan, auto-default ke dompet terakhir dipakai, tanggal hari ini, serta mendukung `EXPENSE`, `INCOME`, dan `TRANSFER` (tanpa dihitung sebagai pengeluaran ganda).
- **Multi-Dompet:** Kelola dompet `CASH`, `BANK`, dan `EWALLET`, lengkap dengan total saldo gabungan, tombol *hide/unhide* privasi (ikon mata), dan mutasi per dompet.
- **Budgeting & Limit Kategori:** Limit bulanan per kategori pengeluaran dengan `Progress` bar RNR yang berubah halus saat >= 80% (peringatan) dan >= 100% (melebihi batas).
- **Laporan & Grafik Cashflow Bulanan:** Ringkasan *Net Cashflow*, grafik tren arus kas harian minimalis (SVG), dan daftar *Top Spending* per kategori.
- **Export Data Lokal:** Ekspor transaksi berdasarkan rentang tanggal ke **CSV/Excel** (`expo-file-system` + `expo-sharing`) dan **PDF** (`expo-print`) langsung dari perangkat.

### Fase 2: Smart Input, Planning & Cloud Sync
- **Target Tabungan / Dana Darurat:** Pos target tabungan dengan progres persentase, deadline, dan riwayat setoran.
- **Utang, Piutang & Tagihan Rutin:** Daftar terpisah dengan status `UNPAID` / `PAID` dan pengingat notifikasi lokal (`expo-notifications`) untuk tagihan rutin.
- **Smart Input (In-App AI & OCR Struk):** Input kalimat natural (contoh: `"kopi kenangan 22rb qris"`, `"gajian 5jt bca"`) yang bekerja secara offline maupun via Gemini Flash API, plus OCR foto/galeri struk belanja.
- **Cloud Sync & Telegram Bot (Opsional):** Aplikasi 100% fungsional tanpa login. Konfigurasi Supabase (`.env`) mengaktifkan sync dua arah (`is_synced`) dan pairing Telegram Bot dengan kode 6 digit sekali pakai (skema 100% portabel ke PostgreSQL mandiri — lihat [supabase/README.md](./supabase/README.md)).

## Menjalankan Proyek

```bash
# Install dependencies
yarn install

# Jalankan Expo dev server
npx expo start -c

# Verifikasi kualitas kode
yarn typecheck
yarn lint
yarn test
```

## Konfigurasi Opsional (Fase 2)

Salin `.env.example` menjadi `.env` untuk mengaktifkan Cloud Sync (Supabase) dan OCR Struk / AI (Gemini Flash):

```bash
cp .env.example .env
```

Detail setup Supabase, Telegram Bot, dan cara migrasi ke PostgreSQL mandiri tersedia di [supabase/README.md](./supabase/README.md).

## Auto-Release APK ke GitHub Releases

Setiap push tag `v*` (atau dijalankan manual di tab **Actions → Release Android APK**) otomatis mem-build APK via EAS Cloud dan mempublikasikannya ke GitHub Releases:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Pastikan secret **`EXPO_TOKEN`** sudah ditambahkan di **GitHub Repo → Settings → Secrets and variables → Actions**.
