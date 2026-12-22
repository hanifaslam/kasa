// Supabase Edge Function: Telegram Bot Webhook -> Gemini Flash -> Cloud Queue
// Deploy with: supabase functions deploy telegram-webhook
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN, GEMINI_API_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
const inFlightMessageKeys = new Set<string>();

async function deterministicTelegramTxId(
  userId: string,
  chatId: number,
  messageId: number
): Promise<string> {
  const input = new TextEncoder().encode(`telegram:${userId}:${chatId}:${messageId}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

async function sendTelegramMessage(chatId: number, text: string) {
  if (!TELEGRAM_BOT_TOKEN) return;
  await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' }),
  });
}

const GEMINI_MODEL = 'gemini-flash-latest';

const INCOME_KEYWORDS = [
  'gaji', 'gajian', 'bonus', 'thr', 'freelance', 'proyek',
  'dividen', 'cashback', 'refund', 'hadiah', 'pemasukan', 'masuk', 'terima',
];
const TRANSFER_KEYWORDS = ['transfer', 'tf', 'pindah', 'topup', 'top up', 'isi saldo'];

const PAYMENT_NOISE_WORDS = [
  'shopeepay', 'spay', 'gopay', 'qris', 'ovo', 'dana', 'linkaja',
  'cash', 'tunai', 'bca', 'mandiri', 'bri', 'bni', 'bsi', 'jago', 'seabank', 'blu',
  'ewallet', 'e-wallet', 'debit', 'kartu',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanTransactionNote(
  rawText: string,
  wallets: Array<{ id: string; name: string; type: string }>
): string {
  const walletTokens = new Set<string>(PAYMENT_NOISE_WORDS);
  for (const w of wallets) {
    const trimmed = w.name.trim().toLowerCase();
    if (trimmed.length >= 2) walletTokens.add(trimmed);
    for (const part of trimmed.split(/[\s/,-]+/)) {
      if (part.length >= 2) walletTokens.add(part);
    }
  }

  const sortedTokens = [...walletTokens].sort((a, b) => b.length - a.length);
  const tokenPattern = sortedTokens.map(escapeRegex).join('|');

  let cleaned = rawText
    .replace(/(?:rp\.?\s*)?\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)\b/gi, ' ')
    .replace(/(?:rp\.?\s*)?\d{1,3}(?:\.\d{3})+\b/gi, ' ')
    .replace(/(?:rp\.?\s*)?\d{4,}\b/gi, ' ');

  if (tokenPattern) {
    const walletRegex = new RegExp(
      `(?:\\b(?:pakai|pake|via|dari|ke|di|dengan|dg|by)\\s+)?\\b(?:${tokenPattern})\\b`,
      'gi'
    );
    cleaned = cleaned.replace(walletRegex, ' ');
  }

  cleaned = cleaned
    .replace(/\s+/g, ' ')
    .replace(/^[-,:;\s]+|[-,:;\s]+$/g, '')
    .replace(/\b(?:pakai|pake|via|dari|ke|di|dengan|dg|by)$/i, '')
    .trim();

  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function parseLocalFallback(
  message: string,
  wallets: Array<{ id: string; name: string; type: string }>,
  categories: Array<{ id: string; name: string; type: string }>
) {
  const lower = message.toLowerCase();

  let amount = 0;
  const unitMatch = lower.match(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(juta|jt|ribu|rb|k)\b/i);
  if (unitMatch) {
    const val = Number.parseFloat(unitMatch[1].replace(',', '.'));
    const unit = unitMatch[2].toLowerCase();
    if (!Number.isNaN(val)) {
      amount = unit === 'jt' || unit === 'juta' ? Math.round(val * 1_000_000) : Math.round(val * 1_000);
    }
  } else {
    const plainMatch = lower.match(/(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d{4,})\b/i);
    if (plainMatch) {
      amount = Number.parseInt(plainMatch[1].replace(/\./g, ''), 10) || 0;
    }
  }

  let type: 'EXPENSE' | 'INCOME' | 'TRANSFER' = 'EXPENSE';
  if (TRANSFER_KEYWORDS.some((kw) => lower.includes(kw))) type = 'TRANSFER';
  else if (INCOME_KEYWORDS.some((kw) => lower.includes(kw))) type = 'INCOME';

  const matchedWallet =
    wallets.find((w) => lower.includes(w.name.toLowerCase())) ??
    (lower.includes('qris') || lower.includes('gopay') || lower.includes('ovo') || lower.includes('dana')
      ? wallets.find((w) => w.type === 'EWALLET')
      : undefined) ??
    (lower.includes('bca') || lower.includes('mandiri') || lower.includes('bri') || lower.includes('bni')
      ? wallets.find((w) => w.type === 'BANK')
      : undefined) ??
    (lower.includes('tunai') || lower.includes('cash')
      ? wallets.find((w) => w.type === 'CASH')
      : undefined) ??
    wallets[0];

  const matchedCategory = categories.find(
    (c) => c.type === type && lower.includes(c.name.toLowerCase())
  );

  const note = cleanTransactionNote(message, wallets);

  return {
    type,
    amount,
    wallet_id: matchedWallet?.id ?? null,
    to_wallet_id: null,
    category_id: matchedCategory?.id ?? null,
    note: note || message,
  };
}

async function parseWithGemini(
  message: string,
  wallets: Array<{ id: string; name: string; type: string }>,
  categories: Array<{ id: string; name: string; type: string }>
) {
  const fallback = parseLocalFallback(message, wallets, categories);
  if (!GEMINI_API_KEY) return fallback;

  try {
    const prompt = `Parser transaksi keuangan Indonesia untuk Kasa. Kembalikan JSON ketat tanpa markdown:
{"type":"EXPENSE"|"INCOME"|"TRANSFER","amount":number,"wallet_id":string|null,"to_wallet_id":string|null,"category_id":string|null,"note":string}
Aturan:
- Singkatan nominal: k/rb/ribu = x1.000 (mis. 13k = 13000), jt/juta = x1.000.000 (mis. 5jt = 5000000).
- Field "note" wajib berupa judul transaksi singkat & bersih TANPA nominal dan TANPA nama dompet/bank/e-wallet/metode bayar (contoh: "makan siang 13k bca" -> note: "Makan siang", "kopi kenangan 22k qris" -> note: "Kopi kenangan").
Dompet: ${wallets.map((w) => `${w.id}:${w.name}(${w.type})`).join(', ')}
Kategori: ${categories.map((c) => `${c.id}:${c.name}(${c.type})`).join(', ')}
Pesan: "${message}"`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(7000),
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!res.ok) {
      console.error('Gemini API HTTP error:', res.status, await res.text());
      return fallback;
    }

    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsed = JSON.parse(raw);

    const parsedType =
      parsed.type === 'INCOME' || parsed.type === 'TRANSFER' ? parsed.type : fallback.type;
    const rawNote =
      typeof parsed.note === 'string' && parsed.note.trim() ? parsed.note.trim() : '';
    const cleanedNote =
      parsedType === 'TRANSFER'
        ? rawNote || fallback.note
        : cleanTransactionNote(rawNote, wallets) || fallback.note;

    return {
      type: parsedType,
      amount: Math.round(Number(parsed.amount) || 0) || fallback.amount,
      wallet_id: wallets.some((w) => w.id === parsed.wallet_id) ? parsed.wallet_id : fallback.wallet_id,
      to_wallet_id: wallets.some((w) => w.id === parsed.to_wallet_id) ? parsed.to_wallet_id : null,
      category_id: categories.some((c) => c.id === parsed.category_id) ? parsed.category_id : fallback.category_id,
      note: cleanedNote,
    };
  } catch (err) {
    console.error('Gemini parse error, using local fallback:', err);
    return fallback;
  }
}

function expandCompactUuid(hex32: string): string | null {
  if (!/^[0-9a-f]{32}$/i.test(hex32)) return null;
  const h = hex32.toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

async function answerCallbackQuery(callbackQueryId: string, text: string) {
  if (!TELEGRAM_BOT_TOKEN) return;
  await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
  });
}

Deno.serve(async (req) => {
  try {
    const update = await req.json();

    // 0. Handle inline category button tap: c:<32hexTxId>:<8hexCatPrefix>
    const cb = update?.callback_query;
    if (cb?.id && cb?.data && typeof cb.data === 'string' && cb.data.startsWith('c:')) {
      const cbChatId: number | undefined = cb.message?.chat?.id;
      const cbMsgId: number | undefined = cb.message?.message_id;
      const [, compactTxId, catPrefix] = cb.data.split(':');
      const txId = compactTxId ? expandCompactUuid(compactTxId) : null;

      if (!cbChatId || !txId || !catPrefix) {
        await answerCallbackQuery(cb.id, 'Data tombol tidak valid.');
        return new Response('ok', { status: 200 });
      }

      const { data: link } = await supabase
        .from('telegram_links')
        .select('user_id')
        .eq('telegram_chat_id', cbChatId)
        .maybeSingle();

      if (!link) {
        await answerCallbackQuery(cb.id, 'Akun Telegram belum tertaut.');
        return new Response('ok', { status: 200 });
      }

      const { data: userCategories } = await supabase
        .from('categories')
        .select('id, name')
        .eq('user_id', link.user_id);

      const matchedCat = (userCategories ?? []).find((c) =>
        c.id.toLowerCase().startsWith(catPrefix.toLowerCase())
      );

      if (!matchedCat) {
        await answerCallbackQuery(cb.id, 'Kategori tidak ditemukan.');
        return new Response('ok', { status: 200 });
      }

      const now = new Date().toISOString();
      const { error: updErr } = await supabase
        .from('transactions')
        .update({ category_id: matchedCat.id, updated_at: now })
        .eq('id', txId)
        .eq('user_id', link.user_id);

      if (updErr) {
        await answerCallbackQuery(cb.id, 'Gagal mengubah kategori.');
        return new Response('ok', { status: 200 });
      }

      await answerCallbackQuery(cb.id, `Kategori diubah ke ${matchedCat.name}`);

      if (cbMsgId && cb.message?.text) {
        const updatedText = cb.message.text.match(/^Kategori:/m)
          ? cb.message.text.replace(/^Kategori:.*$/m, `Kategori: ${matchedCat.name}`)
          : `${cb.message.text}\nKategori: ${matchedCat.name}`;

        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/editMessageText`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: cbChatId,
            message_id: cbMsgId,
            text: updatedText,
            ...(cb.message.reply_markup ? { reply_markup: cb.message.reply_markup } : {}),
          }),
        });
      }

      return new Response('ok', { status: 200 });
    }

    const msg = update?.message;
    const chatId: number | undefined = msg?.chat?.id;
    const messageId: number | undefined = msg?.message_id;
    const text: string | undefined = msg?.text?.trim();

    if (!chatId || !text) {
      return new Response('ok', { status: 200 });
    }

    if (text === '/start' || text === '/help') {
      await sendTelegramMessage(
        chatId,
        'Halo! Ini *Kasa Bot*.\n\n1. Buka aplikasi Kasa → Pengaturan → Pairing Telegram Bot → buat kode 6 digit.\n2. Kirim `/pair <kode>` di chat ini.\n3. Setelah tertaut, langsung kirim transaksi seperti:\n• `kopi kenangan 22k qris`\n• `makan siang 13k bca`\n• `gajian 5jt bca`'
      );
      return new Response('ok', { status: 200 });
    }

    // 1. Handle 6-digit pairing command: /pair 123456
    if (text.startsWith('/pair')) {
      const code = text.split(/\s+/)[1]?.trim();
      if (!code || !/^\d{6}$/.test(code)) {
        await sendTelegramMessage(chatId, 'Format salah. Gunakan: `/pair 123456`');
        return new Response('ok', { status: 200 });
      }

      const { data: tokenRow } = await supabase
        .from('telegram_pairing_codes')
        .select('*')
        .eq('code', code)
        .eq('used', false)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();

      if (!tokenRow) {
        await sendTelegramMessage(
          chatId,
          'Kode pairing tidak valid atau sudah kedaluwarsa. Generate kode baru di Pengaturan Kasa.'
        );
        return new Response('ok', { status: 200 });
      }

      await supabase.from('telegram_links').upsert({
        telegram_chat_id: chatId,
        user_id: tokenRow.user_id,
        telegram_username: msg.from?.username ?? null,
      });
      await supabase
        .from('telegram_pairing_codes')
        .update({ used: true })
        .eq('code', code);

      await sendTelegramMessage(
        chatId,
        'Akun Kasa berhasil tertaut! Kirim pesan seperti `kopi kenangan 22k qris` atau `makan siang 13k bca` untuk langsung mencatat.'
      );
      return new Response('ok', { status: 200 });
    }

    // 2. Verify linked user
    const { data: link } = await supabase
      .from('telegram_links')
      .select('user_id')
      .eq('telegram_chat_id', chatId)
      .maybeSingle();

    if (!link) {
      await sendTelegramMessage(
        chatId,
        'Akun belum tertaut. Buka Kasa → Pengaturan → Pairing Telegram Bot, lalu kirim `/pair <kode>`.'
      );
      return new Response('ok', { status: 200 });
    }

    const dedupeKey = messageId ? `${chatId}:${messageId}` : null;
    if (dedupeKey) {
      if (inFlightMessageKeys.has(dedupeKey)) {
        return new Response('ok', { status: 200 });
      }
      inFlightMessageKeys.add(dedupeKey);
    }

    try {
      const txId = messageId
        ? await deterministicTelegramTxId(link.user_id, chatId, messageId)
        : crypto.randomUUID();

      if (messageId) {
        const { data: existingTx } = await supabase
          .from('transactions')
          .select('id')
          .eq('id', txId)
          .maybeSingle();
        if (existingTx) {
          return new Response('ok', { status: 200 });
        }
      }

      const [{ data: userWallets }, { data: userCategories }] = await Promise.all([
        supabase.from('wallets').select('id, name, type').eq('user_id', link.user_id),
        supabase.from('categories').select('id, name, type').eq('user_id', link.user_id),
      ]);

      const parsed = await parseWithGemini(
        text,
        userWallets ?? [],
        userCategories ?? []
      );

      const amount = Math.round(Number(parsed.amount) || 0);
      const walletId = parsed.wallet_id || userWallets?.[0]?.id;

      if (amount <= 0 || !walletId) {
        await sendTelegramMessage(
          chatId,
          'Nominal tidak terbaca. Contoh format: `makan siang 13k bca`'
        );
        return new Response('ok', { status: 200 });
      }

      const now = new Date().toISOString();
      const { error: insertErr } = await supabase.from('transactions').insert({
        id: txId,
        user_id: link.user_id,
        type: parsed.type === 'INCOME' || parsed.type === 'TRANSFER' ? parsed.type : 'EXPENSE',
        amount,
        wallet_id: walletId,
        to_wallet_id: parsed.to_wallet_id ?? null,
        category_id: parsed.category_id ?? null,
        note: parsed.note || text,
        date: now,
        source: 'TELEGRAM',
        created_at: now,
        updated_at: now,
      });

      // Ignore duplicate webhook retries that hit Postgres PK constraint concurrently
      if (insertErr) {
        if (insertErr.code === '23505') {
          return new Response('ok', { status: 200 });
        }
        throw insertErr;
      }

      const walletName =
        userWallets?.find((w) => w.id === walletId)?.name ?? 'Dompet';
      const categoryName = parsed.category_id
        ? userCategories?.find((c) => c.id === parsed.category_id)?.name
        : null;
      await sendTelegramMessage(
        chatId,
        `Tercatat: *${parsed.note || text}*\nNominal: *Rp${amount.toLocaleString('id-ID')}*\nDompet: ${walletName}${categoryName ? `\nKategori: ${categoryName}` : ''}`
      );

      // Also notify registered Kasa mobile devices via Expo Push Notification (Android APK)
      try {
        const { data: pushRows } = await supabase
          .from('user_push_tokens')
          .select('token')
          .eq('user_id', link.user_id);

        if (pushRows && pushRows.length > 0) {
          const sign = parsed.type === 'INCOME' ? '+' : parsed.type === 'TRANSFER' ? '' : '-';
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
                title: 'Kasa • Tercatat dari Telegram',
                body: `${parsed.note || text} • ${sign}Rp${amount.toLocaleString('id-ID')} (${walletName})`,
                data: { source: 'TELEGRAM', transactionId: txId },
              }))
            ),
          });
        }
      } catch (pushErr) {
        console.error('Expo push notification error (non-fatal):', pushErr);
      }

      return new Response('ok', { status: 200 });
    } finally {
      if (dedupeKey) {
        inFlightMessageKeys.delete(dedupeKey);
      }
    }
  } catch (err) {
    console.error('Telegram webhook error:', err);
    return new Response('ok', { status: 200 });
  }
});
