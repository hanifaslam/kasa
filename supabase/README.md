# Konfigurasi Supabase & Migrasi ke PostgreSQL Mandiri (Kasa)

Kasa dirancang **zero vendor lock-in**: Supabase digunakan sebagai PostgreSQL managed + Auth + Edge Functions, namun seluruh skema bisnis (`public.*`) ditulis 100% dalam **PostgreSQL standar** tanpa ketergantungan pada skema internal `auth.users`.

## Arsitektur Migrasi 2 Lapisan
1. `supabase/migrations/0001_kasa_schema.sql` — **Pure PostgreSQL** (`public.users`, `wallets`, `categories`, `transactions`, `budgets`, `saving_goals`, `saving_goal_contributions`, `debts_and_bills`, `telegram_*`). Bisa langsung dijalankan di Supabase, Neon, Railway, AWS RDS, atau Docker PostgreSQL.
2. `supabase/migrations/0002_supabase_auth_rls.sql` — **Adaptor tipis khusus Supabase** (trigger sinkronisasi `auth.users` → `public.users` + policy RLS). Tidak perlu dijalankan jika nanti pindah ke PostgreSQL mandiri.

---

## A. Cara Setup Supabase Cloud (3 Menit)

1. Buat project baru di [supabase.com](https://supabase.com).
2. Buka **Project Settings → API**, salin:
   - `Project URL` → `EXPO_PUBLIC_SUPABASE_URL`
   - `anon public key` → `EXPO_PUBLIC_SUPABASE_ANON_KEY`
3. Salin `.env.example` menjadi `.env` di root project dan isi kedua variabel tersebut.
4. Jalankan migrasi SQL dengan salah satu cara:
   - **Cara 1 (Supabase Dashboard — paling cepat):** Buka **SQL Editor**, jalankan isi `supabase/migrations/0001_kasa_schema.sql`, lalu jalankan `supabase/migrations/0002_supabase_auth_rls.sql`.
   - **Cara 2 (Supabase CLI):**
     ```bash
     npx supabase login
     npx supabase link --project-ref <PROJECT_REF>
     npx supabase db push
     ```
5. *(Opsional — Telegram Bot)* Deploy Edge Function:
   ```bash
   npx supabase secrets set TELEGRAM_BOT_TOKEN=<TOKEN_BOT> GEMINI_API_KEY=<GEMINI_KEY>
   npx supabase functions deploy telegram-webhook --no-verify-jwt
   ```
   Lalu set webhook Telegram:
   ```bash
   curl "https://api.telegram.org/bot<TOKEN_BOT>/setWebhook?url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-webhook"
   ```
6. *(Opsional — Auto-Catat Notifikasi Email BCA via Gmail)*:
   - Jalankan `supabase/migrations/0003_email_source.sql` di **SQL Editor** Supabase.
   - Set secret dan deploy Edge Function `email-webhook`:
     ```bash
     npx supabase secrets set EMAIL_WEBHOOK_SECRET="<SECRET_ACAK_KAMU>"
     npx supabase functions deploy email-webhook --no-verify-jwt
     ```
   - Buka [script.google.com](https://script.google.com) dengan akun Gmail yang menerima email BCA → buat project baru → paste isi [supabase/scripts/gmail-bca-apps-script.js](./scripts/gmail-bca-apps-script.js) → isi `WEBHOOK_SECRET` dan `KASA_USER_EMAIL` → tambahkan Time-driven Trigger setiap 5 menit untuk fungsi `syncBcaEmailsToKasa`.
7. Restart Expo (`npx expo start -c`), lalu buka **Pengaturan → Cloud Sync** di aplikasi Kasa untuk Daftar / Masuk dan Sync.

---

## B. Cara Migrasi dari Supabase ke PostgreSQL Mandiri Nanti

Karena seluruh data dan foreign key berada di schema `public` (bukan `auth.users`), migrasi ke PostgreSQL lain (VPS Docker, Neon, Railway, RDS) cukup 2 perintah standar PostgreSQL:

```bash
# 1. Dump schema & data murni dari Supabase (hanya schema public)
pg_dump --schema=public --no-owner --no-privileges \
  "postgresql://postgres:<SUPABASE_DB_PASSWORD>@db.<PROJECT_REF>.supabase.co:5432/postgres" \
  -Fc -f kasa_backup.dump

# 2. Restore ke PostgreSQL target
pg_restore --no-owner --no-privileges -d "postgresql://user:pass@host:5432/kasa" kasa_backup.dump
```

Di sisi aplikasi mobile, cukup buat implementasi baru untuk interface `CloudSyncAdapter` di `src/services/syncAdapter.ts` (misalnya `RestPostgresSyncAdapter` yang memanggil backend Express/Hono/Fastify milikmu) tanpa perlu mengubah satupun layar UI atau database lokal SQLite.
