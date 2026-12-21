// Supabase Edge Function: Bank/BCA Email Notification -> Local Regex Parser -> Cloud Queue
// Deploy with: npx supabase functions deploy email-webhook --no-verify-jwt
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EMAIL_WEBHOOK_SECRET

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const EMAIL_WEBHOOK_SECRET = Deno.env.get('EMAIL_WEBHOOK_SECRET') ?? '';
const DEFAULT_USER_EMAIL = Deno.env.get('EMAIL_USER_EMAIL') ?? '';
const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const NON_TRANSACTION_KEYWORDS = [
  'kode otp',
  'otp',
  'kode verifikasi',
  'verification code',
  'one time password',
  'aktivasi',
  'reset password',
  'ubah password',
  'perubahan pin',
  'login berhasil',
  'perangkat baru',
  'promo',
  'diskon',
  'cashback hingga',
  'newsletter',
];

const INCOME_KEYWORDS = [
  'kredit',
  'uang masuk',
  'dana masuk',
  'transfer masuk',
  'setoran',
  'penerimaan',
  'terima transfer',
  'refund',
];

function constantTimeEquals(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function deterministicEmailTxId(
  userId: string,
  messageId: string
): Promise<string> {
  const input = new TextEncoder().encode(`email:${userId}:${messageId}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function extractBankAmount(text: string): number {
  // Matches: IDR 25.000,00 | IDR 1.500.000 | Rp 25.000 | Rp25.000,00
  const idrMatch = text.match(
    /(?:IDR|Rp\.?)\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,](\d{2}))?/i
  );
  if (!idrMatch) return 0;

  let raw = idrMatch[1];
  // If comma is used as thousands separator (e.g. IDR 25,000.00), strip commas
  if (/^\d{1,3}(,\d{3})+$/.test(raw)) {
    raw = raw.replace(/,/g, '');
  } else {
    raw = raw.replace(/\./g, '');
  }
  return Number.parseInt(raw, 10) || 0;
}

const CATEGORY_KEYWORDS: Record<string, RegExp> = {
  makan: /makan|resto|warung|warteg|cafe|bakmi|ayam|mie|sate|gofood|grabfood|shopeefood/i,
  'kopi & jajan': /kopi|coffee|kenangan|fore|starbucks|janji jiwa|boba|jajan|snack|bakery|roti/i,
  transport: /gojek|grab|maxim|bluebird|bensin|pertamina|shell|spbu|parkir|tol|kai|mrt|krl|tiket/i,
  belanja: /indomaret|alfamart|alfamidi|supermarket|hypermarket|shopee|tokopedia|lazada|blibli|uniqlo|mall/i,
  tagihan: /pln|listrik|pdam|telkom|indihome|biznet|myrepublic|xl|telkomsel|indosat|spotify|netflix|youtube|apple/i,
  hiburan: /xxi|cinema|cgv|cinepolis|bioskop|steam|playstation|nintendo|game|tix/i,
  kesehatan: /apotek|kimia farma|k24|halodoc|rumah sakit|rs |klinik|dokter|gym|fitness/i,
  pendidikan: /gramedia|buku|udemy|coursera|kampus|spp|kursus/i,
  gaji: /gaji|payroll|salary|thr|bonus/i,
  investasi: /bibit|bareksa|stockbit|ajaib|reksadana|dividen/i,
};

function extractMerchantHint(subject: string, body: string): string {
  const combined = `${subject}\n${body}`;
  const labeledMatch = combined.match(
    /(?:Nama Merchant|Merchant|Penerima|Kepada|Tujuan|Keterangan|Berita|Lokasi)\s*[:\-]\s*([^\r\n]+)/i
  );
  if (labeledMatch?.[1]) {
    const cleaned = labeledMatch[1]
      .replace(/\b(?:IDR|Rp\.?)\s*[\d.,]+/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 2) return cleaned.slice(0, 60);
  }

  const qrisMatch = combined.match(/(?:QRIS|di|ke)\s+([A-Z0-9][A-Za-z0-9\s.&'-]{2,40})/i);
  if (qrisMatch?.[1]) {
    return qrisMatch[1].trim().slice(0, 60);
  }

  return (
    subject
      .replace(/^(?:Re|Fwd|Notifikasi|Info)\s*[:\-]\s*/i, '')
      .trim()
      .slice(0, 60) || 'Transaksi Bank'
  );
}

function parseBankEmailLocally(
  subject: string,
  body: string,
  wallets: Array<{ id: string; name: string; type: string }>,
  categories: Array<{ id: string; name: string; type: string }>
) {
  const combined = `${subject}\n${body}`;
  const lower = combined.toLowerCase();

  const amount = extractBankAmount(combined);
  const type: 'EXPENSE' | 'INCOME' = INCOME_KEYWORDS.some((kw) => lower.includes(kw))
    ? 'INCOME'
    : 'EXPENSE';

  const matchedWallet =
    wallets.find((w) => lower.includes(w.name.toLowerCase())) ??
    wallets.find((w) => w.type === 'BANK') ??
    wallets[0];

  const matchedCategory =
    categories.find((c) => {
      if (c.type !== type) return false;
      const catLower = c.name.toLowerCase();
      if (lower.includes(catLower)) return true;
      const regex = CATEGORY_KEYWORDS[catLower];
      return regex ? regex.test(lower) : false;
    }) ?? null;

  return {
    is_transaction: amount > 0,
    type,
    amount,
    wallet_id: matchedWallet?.id ?? null,
    category_id: matchedCategory?.id ?? null,
    note: extractMerchantHint(subject, body),
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const payload = await req.json();
    const providedSecret =
      req.headers.get('x-kasa-secret') ??
      (typeof payload.secret === 'string' ? payload.secret : '');

    if (!EMAIL_WEBHOOK_SECRET || !constantTimeEquals(providedSecret, EMAIL_WEBHOOK_SECRET)) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const messageId = String(payload.messageId ?? '').trim();
    const subject = String(payload.subject ?? '').trim();
    const body = String(payload.body ?? '').trim();
    const targetEmail = String(payload.userEmail ?? DEFAULT_USER_EMAIL).trim();
    const txDateRaw = payload.date ? new Date(String(payload.date)) : new Date();
    const txDate = Number.isNaN(txDateRaw.getTime())
      ? new Date().toISOString()
      : txDateRaw.toISOString();

    if (!messageId || !body || !targetEmail) {
      return new Response(
        JSON.stringify({ error: 'messageId, body, and userEmail are required' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const lowerCombined = `${subject}\n${body}`.toLowerCase();
    if (NON_TRANSACTION_KEYWORDS.some((kw) => lowerCombined.includes(kw))) {
      return new Response(JSON.stringify({ ok: true, skipped: 'non-transaction' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('id')
      .ilike('email', targetEmail)
      .maybeSingle();

    if (userErr || !userRow) {
      return new Response(
        JSON.stringify({ error: `User with email ${targetEmail} not found` }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const txId = await deterministicEmailTxId(userRow.id, messageId);
    const { data: existingTx } = await supabase
      .from('transactions')
      .select('id')
      .eq('id', txId)
      .maybeSingle();

    if (existingTx) {
      return new Response(JSON.stringify({ ok: true, skipped: 'duplicate', id: txId }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const [{ data: userWallets }, { data: userCategories }] = await Promise.all([
      supabase.from('wallets').select('id, name, type').eq('user_id', userRow.id),
      supabase.from('categories').select('id, name, type').eq('user_id', userRow.id),
    ]);

    const parsed = parseBankEmailLocally(
      subject,
      body,
      userWallets ?? [],
      userCategories ?? []
    );

    if (!parsed.is_transaction || parsed.amount <= 0 || !parsed.wallet_id) {
      return new Response(
        JSON.stringify({ ok: true, skipped: 'no-amount-or-wallet' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const now = new Date().toISOString();
    const { error: insertErr } = await supabase.from('transactions').insert({
      id: txId,
      user_id: userRow.id,
      type: parsed.type,
      amount: parsed.amount,
      wallet_id: parsed.wallet_id,
      to_wallet_id: null,
      category_id: parsed.category_id ?? null,
      note: parsed.note,
      date: txDate,
      source: 'EMAIL',
      created_at: now,
      updated_at: now,
    });

    if (insertErr) {
      if (insertErr.code === '23505') {
        return new Response(JSON.stringify({ ok: true, skipped: 'duplicate', id: txId }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw insertErr;
    }

    // Notify registered Kasa mobile devices directly via Expo Push Notification (Android APK)
    try {
      const { data: pushRows } = await supabase
        .from('user_push_tokens')
        .select('token')
        .eq('user_id', userRow.id);

      if (pushRows && pushRows.length > 0) {
        const walletName =
          userWallets?.find((w) => w.id === parsed.wallet_id)?.name ?? 'BCA';
        const sign = parsed.type === 'INCOME' ? '+' : '-';
        await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          signal: AbortSignal.timeout(5000),
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(
            pushRows.map((p) => ({
              to: p.token,
              sound: 'default',
              priority: 'high',
              channelId: 'transactions',
              title: 'Kasa • Tercatat dari Email BCA',
              body: `${parsed.note} • ${sign}Rp${parsed.amount.toLocaleString('id-ID')} (${walletName})`,
              data: { source: 'EMAIL', transactionId: txId },
            }))
          ),
        });
      }
    } catch (pushErr) {
      console.error('Expo push notification error (non-fatal):', pushErr);
    }

    // Notify user on Telegram (gives instant lock-screen push notification on iPhone & Android)
    if (TELEGRAM_BOT_TOKEN) {
      try {
        const { data: links } = await supabase
          .from('telegram_links')
          .select('telegram_chat_id')
          .eq('user_id', userRow.id);

        if (links && links.length > 0) {
          const walletName =
            userWallets?.find((w) => w.id === parsed.wallet_id)?.name ?? 'BCA';
          const categoryName = parsed.category_id
            ? userCategories?.find((c) => c.id === parsed.category_id)?.name
            : null;
          const sign = parsed.type === 'INCOME' ? '+' : '-';
          const msgText =
            `📧 *Tercatat dari Email:* *${parsed.note}*\n` +
            `Nominal: *${sign}Rp${parsed.amount.toLocaleString('id-ID')}*\n` +
            `Dompet: ${walletName}` +
            (categoryName ? `\nKategori: ${categoryName}` : '');

          await Promise.all(
            links.map((l) =>
              fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
                method: 'POST',
                signal: AbortSignal.timeout(5000),
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  chat_id: l.telegram_chat_id,
                  text: msgText,
                  parse_mode: 'Markdown',
                }),
              })
            )
          );
        }
      } catch (notifyErr) {
        console.error('Telegram notification error (non-fatal):', notifyErr);
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        id: txId,
        type: parsed.type,
        amount: parsed.amount,
        note: parsed.note,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    console.error('Email webhook error:', err);
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
});
