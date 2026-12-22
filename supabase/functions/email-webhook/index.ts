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
  makan: /makan|resto|restaurant|warung|warteg|cafe|bakmi|ayam|mie|gacoan|sate|soto|bakso|padang|hokben|solaria|kfc|mcd|mcdonald|burger|pizza|richese|yoshinoya|marugame|sushi|ramen|gofood|grabfood|shopeefood|catering|kuliner|sambel|sambal|pecel|geprek|penyet|nasi|bebek|seblak|kebab|dimsum|martabak|warmindo|warkop|angkringan|bubur|lontong|rendang/i,
  'kopi & jajan': /kopi|coffee|kenangan|fore|starbucks|janji jiwa|tuku|point coffee|tomoro|chatime|mixue|haus|boba|tea|teh|jajan|snack|bakery|roti|breadtalk|mako|holland|kue|gelato|ice cream/i,
  transport: /gojek|grab|maxim|indrive|bluebird|taxi|bensin|pertamina|mypertamina|shell|bp |vivo|spbu|parkir|tol|etoll|flazz|kai|whoosh|mrt|lrt|krl|transjakarta|tiket|traveloka|tiket\.com/i,
  belanja: /superindo|hypermart|lottemart|ranch market|farmers|transmart|hero|indomaret|alfamart|alfamidi|lawson|familymart|circle k|supermarket|hypermarket|minimarket|mart\b|shopee|tokopedia|lazada|blibli|zalora|uniqlo|h&m|zara|miniso|mr\.?\s?diy|ikea|ace hardware|azko|mall/i,
  tagihan: /pln|token|listrik|pdam|air|telkom|indihome|biznet|myrepublic|firstmedia|xl|telkomsel|indosat|tri|smartfren|by\.u|pulsa|paket data|bpjs|spotify|netflix|youtube|apple|icloud|google one|tagihan/i,
  hiburan: /xxi|cinema|cgv|cinepolis|bioskop|tix|steam|playstation|psn|nintendo|valorant|mobile legends|game|karaoke|timezone|wisata/i,
  kesehatan: /apotek|kimia farma|k24|century|guardian|watsons|halodoc|alodokter|rumah sakit|rs\s|klinik|dokter|lab|prodia|gym|fitness/i,
  rumah: /kos|kontrakan|sewa rumah|furniture|perabot|tukang|bangunan|depo bangunan|mitra10/i,
  pendidikan: /gramedia|periplus|buku|udemy|coursera|kampus|universitas|sekolah|spp|kursus|bootcamp/i,
  gaji: /gaji|payroll|salary|thr|bonus|tunjangan/i,
  freelance: /freelance|proyek|project|invoice|honor|fee/i,
  investasi: /bibit|bareksa|stockbit|ajaib|pluang|reksadana|obligasi|sbn|dividen|saham/i,
  hadiah: /hadiah|gift|angpao|kado|reward|cashback/i,
};

function extractMerchantHint(subject: string, body: string): string {
  const combined = `${subject}\n${body}`;
  const labeledMatch = combined.match(
    /(?:Pembayaran Ke|Nama Merchant|Merchant|Penerima|Kepada|Tujuan|Keterangan|Berita|Lokasi Merchant|Lokasi)\s*[:\-]\s*([^\r\n]+)/i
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

function matchCategoryForEmail(
  note: string,
  combinedLower: string,
  type: 'EXPENSE' | 'INCOME',
  categories: Array<{ id: string; name: string; type: string }>
): { id: string; name: string; type: string } | null {
  const noteLower = note.toLowerCase();
  const candidates = categories.filter((c) => c.type === type);

  const matchAgainstText = (text: string) =>
    candidates.find((c) => {
      const catLower = c.name.toLowerCase();
      if (catLower === 'lainnya') return false;
      if (text.includes(catLower)) return true;
      const regex = CATEGORY_KEYWORDS[catLower];
      return regex ? regex.test(text) : false;
    });

  return (
    matchAgainstText(noteLower) ??
    matchAgainstText(combinedLower) ??
    candidates.find((c) => c.name.toLowerCase() === 'lainnya') ??
    null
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

  const note = extractMerchantHint(subject, body);
  const matchedCategory = matchCategoryForEmail(note, lower, type, categories);

  return {
    is_transaction: amount > 0,
    type,
    amount,
    wallet_id: matchedWallet?.id ?? null,
    category_id: matchedCategory?.id ?? null,
    note,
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
    const looksLikeSuccessTx =
      /status\s*[:\-]\s*berhasil/i.test(lowerCombined) ||
      lowerCombined.includes('internet transaction journal');
    if (!looksLikeSuccessTx && NON_TRANSACTION_KEYWORDS.some((kw) => lowerCombined.includes(kw))) {
      return new Response(JSON.stringify({ ok: true, skipped: 'non-transaction' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    let resolvedUserId: string | null = null;
    const { data: userRows } = await supabase
      .from('users')
      .select('id')
      .ilike('email', targetEmail)
      .order('updated_at', { ascending: false })
      .limit(1);

    if (userRows && userRows.length > 0) {
      resolvedUserId = userRows[0].id;
    } else {
      // Fallback: look up directly in Supabase Auth if public.users row wasn't synced yet
      const { data: authList } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 });
      const matchedAuthUser = authList?.users?.find(
        (u) => u.email?.toLowerCase() === targetEmail.toLowerCase()
      );
      if (matchedAuthUser) {
        resolvedUserId = matchedAuthUser.id;
        await supabase.from('users').upsert(
          {
            id: matchedAuthUser.id,
            email: matchedAuthUser.email ?? targetEmail,
            display_name: targetEmail.split('@')[0],
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      }
    }

    if (!resolvedUserId) {
      return new Response(
        JSON.stringify({ error: `User with email ${targetEmail} not found` }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const txId = await deterministicEmailTxId(resolvedUserId, messageId);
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
      supabase.from('wallets').select('id, name, type').eq('user_id', resolvedUserId),
      supabase.from('categories').select('id, name, type').eq('user_id', resolvedUserId),
    ]);

    const parsed = parseBankEmailLocally(
      subject,
      body,
      userWallets ?? [],
      userCategories ?? []
    );

    // Auto-learn: if regex fell back to "Lainnya" (or null), reuse category from past transactions with same merchant
    const lainnyaCat = (userCategories ?? []).find(
      (c) => c.type === parsed.type && c.name.toLowerCase() === 'lainnya'
    );
    if (!parsed.category_id || parsed.category_id === lainnyaCat?.id) {
      const { data: pastRows } = await supabase
        .from('transactions')
        .select('category_id')
        .eq('user_id', resolvedUserId)
        .eq('type', parsed.type)
        .ilike('note', parsed.note)
        .not('category_id', 'is', null)
        .order('updated_at', { ascending: false })
        .limit(5);

      const learnedCatId = pastRows?.find(
        (r) =>
          r.category_id &&
          r.category_id !== lainnyaCat?.id &&
          (userCategories ?? []).some((c) => c.id === r.category_id)
      )?.category_id;

      if (learnedCatId) {
        parsed.category_id = learnedCatId;
      }
    }

    if (!parsed.is_transaction || parsed.amount <= 0 || !parsed.wallet_id) {
      return new Response(
        JSON.stringify({ ok: true, skipped: 'no-amount-or-wallet' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const now = new Date().toISOString();
    const { error: insertErr } = await supabase.from('transactions').insert({
      id: txId,
      user_id: resolvedUserId,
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
        .eq('user_id', resolvedUserId);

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
          .eq('user_id', resolvedUserId);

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

          const quickCats = (userCategories ?? [])
            .filter((c) => c.type === parsed.type && c.name.toLowerCase() !== 'lainnya')
            .slice(0, 6);
          const compactTxId = txId.replace(/-/g, '');
          const inlineKeyboard: Array<Array<{ text: string; callback_data: string }>> = [];
          for (let i = 0; i < quickCats.length; i += 3) {
            inlineKeyboard.push(
              quickCats.slice(i, i + 3).map((c) => ({
                text: c.name,
                callback_data: `c:${compactTxId}:${c.id.slice(0, 8)}`,
              }))
            );
          }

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
                  ...(inlineKeyboard.length > 0
                    ? { reply_markup: { inline_keyboard: inlineKeyboard } }
                    : {}),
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
