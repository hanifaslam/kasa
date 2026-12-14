// Supabase Edge Function: Telegram Bot Webhook -> Gemini Flash -> Cloud Queue
// Deploy with: supabase functions deploy telegram-webhook
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN, GEMINI_API_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

async function sendTelegramMessage(chatId: number, text: string) {
  if (!TELEGRAM_BOT_TOKEN) return;
  await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' }),
  });
}

async function parseWithGemini(
  message: string,
  wallets: Array<{ id: string; name: string; type: string }>,
  categories: Array<{ id: string; name: string; type: string }>
) {
  const prompt = `Parser transaksi keuangan Indonesia untuk Kasa. Kembalikan JSON ketat:
{"type":"EXPENSE"|"INCOME"|"TRANSFER","amount":number,"wallet_id":string|null,"to_wallet_id":string|null,"category_id":string|null,"note":string}
Dompet: ${wallets.map((w) => `${w.id}:${w.name}(${w.type})`).join(', ')}
Kategori: ${categories.map((c) => `${c.id}:${c.name}(${c.type})`).join(', ')}
Pesan: "${message}"`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    }
  );
  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  return JSON.parse(raw);
}

Deno.serve(async (req) => {
  try {
    const update = await req.json();
    const msg = update?.message;
    const chatId: number | undefined = msg?.chat?.id;
    const text: string | undefined = msg?.text?.trim();

    if (!chatId || !text) {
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
        'Akun Kasa berhasil tertaut! Kirim pesan seperti `kopi kenangan 22rb qris` untuk langsung mencatat.'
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
        'Nominal tidak terbaca. Contoh format: `makan siang 35rb gopay`'
      );
      return new Response('ok', { status: 200 });
    }

    const now = new Date().toISOString();
    await supabase.from('transactions').insert({
      id: crypto.randomUUID(),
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

    const walletName =
      userWallets?.find((w) => w.id === walletId)?.name ?? 'Dompet';
    await sendTelegramMessage(
      chatId,
      `Tercatat: *${parsed.note || text}*\nNominal: *Rp${amount.toLocaleString('id-ID')}*\nDompet: ${walletName}`
    );

    return new Response('ok', { status: 200 });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    return new Response('ok', { status: 200 });
  }
});
