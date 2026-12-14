# Kasa — Offline-First Personal Finance App

Aplikasi pencatat keuangan pribadi berbasis **Expo / React Native** dengan pendekatan **Offline-First**, desain **Dark-First Monokrom** (NativeWind v4 + React Native Reusables / RNR), dan fokus pada pencatatan transaksi di bawah **5 detik** (< 3 tap).

## Fitur Utama

### Fase 1: Core MVP (Offline-First)
- **Quick Entry (< 3 Tap):** Tombol `+` di *thumb-zone* membuka modal dengan custom numpad siap pakai, auto-default ke dompet terakhir dipakai, tanggal hari ini, serta mendukung `EXPENSE`, `INCOME`, dan `TRANSFER` (tanpa dihitung sebagai pengeluaran ganda).
- **Multi-Dompet:** Kelola dompet `CASH`, `BANK`, dan `EWALLET`, lengkap dengan total saldo gabungan, tombol *hide/unhide* privasi (ikon mata), dan mutasi per dompet.
- **Budgeting & Limit Kategori:** Limit bulanan per kategori pengeluaran dengan `Progress` bar RNR yang berubah halus saat >= 80% (peringatan) dan >= 100% (melebihi batas).
- **Laporan & Grafik Cashflow Bulanan:** Ringkasan *Net Cashflow*, grafik tren arus kas harian minimalis (SVG), dan daftar *Top Spending* per kategori.
- **Export Data Lokal:** Ekspor transaksi berdasarkan rentang tanggal ke **CSV/Excel** (`expo-file-system` + `expo-sharing`) dan **PDF** (`expo-print`) langsung dari perangkat.

### Fase 2: Smart Input, Planning & Cloud Sync
- **Target Tabungan / Dana Darurat:** Pos target tabungan dengan progres persentase, deadline, dan riwayat setoran.
- **Utang, Piutang & Tagihan Rutin:** Daftar terpisah dengan status `UNPAID` / `PAID` dan pengingat notifikasi lokal (`expo-notifications`) untuk tagihan rutin.
- **Smart Input (In-App AI & OCR Struk):** Input kalimat natural (contoh: `"kopi kenangan 22rb qris"`, `"gajian 5jt bca"`) yang bekerja secara offline maupun via Gemini Flash API, plus OCR foto/galeri struk belanja.
- **Cloud Sync & Telegram Bot (Opsional):** Aplikasi 100% fungsional tanpa login. Konfigurasi Supabase (`.env`) mengaktifkan sync dua arah (`is_synced`) dan pairing Telegram Bot dengan kode 6 digit sekali pakai (`supabase/migrations/0001_kasa_schema.sql` & `supabase/functions/telegram-webhook/index.ts`).

## Menjalankan Proyek

```bash
# Install dependencies
npm install

# Jalankan Expo dev server
npx expo start

# Verifikasi kualitas kode
npm run typecheck
npm run lint
npm test
```

## Konfigurasi Opsional (Fase 2)

Salin `.env.example` menjadi `.env` untuk mengaktifkan Cloud Sync (Supabase) dan OCR Struk / AI (Gemini Flash):

```bash
cp .env.example .env
```
