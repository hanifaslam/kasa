import type { Category, TransactionType, Wallet } from '@/db/schema';

export interface ParsedTransactionDraft {
  type: TransactionType;
  amount: number;
  walletId: string | null;
  toWalletId: string | null;
  categoryId: string | null;
  note: string;
  date: string;
  confidence: number;
  engine: 'LOCAL' | 'GEMINI';
}

const INCOME_KEYWORDS = [
  'gaji',
  'gajian',
  'bonus',
  'thr',
  'freelance',
  'proyek',
  'project',
  'dividen',
  'cashback',
  'refund',
  'hadiah',
  'pemasukan',
  'masuk',
  'terima',
  'jual',
];

const TRANSFER_KEYWORDS = ['transfer', 'tf', 'pindah', 'topup', 'top up', 'isi saldo'];

const PAYMENT_NOISE_WORDS = [
  'shopeepay',
  'spay',
  'gopay',
  'qris',
  'ovo',
  'dana',
  'linkaja',
  'cash',
  'tunai',
  'bca',
  'mandiri',
  'bri',
  'bni',
  'bsi',
  'jago',
  'seabank',
  'blu',
  'ewallet',
  'e-wallet',
  'debit',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function cleanSmartNote(rawText: string, wallets: Wallet[]): string {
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

const CATEGORY_HINTS: Record<string, string[]> = {
  makan: ['makan', 'nasi', 'ayam', 'bakso', 'mie', 'soto', 'warteg', 'resto', 'gofood', 'grabfood', 'sarapan', 'lunch', 'dinner', 'sate'],
  'kopi & jajan': ['kopi', 'coffee', 'kenangan', 'fore', 'starbucks', 'jajan', 'snack', 'boba', 'teh', 'roti', 'es'],
  transport: ['grab', 'gojek', 'ojol', 'bensin', 'pertamax', 'pertalite', 'parkir', 'tol', 'mrt', 'krl', 'transjakarta', 'kereta', 'taxi', 'bus'],
  belanja: ['beli', 'tokped', 'tokopedia', 'shopee', 'alfamart', 'indomaret', 'supermarket', 'baju', 'sepatu', 'belanja', 'mart'],
  tagihan: ['listrik', 'pln', 'wifi', 'internet', 'indihome', 'biznet', 'pulsa', 'paket data', 'air', 'pdam', 'kos', 'kontrakan', 'cicilan', 'netflix', 'spotify'],
  hiburan: ['bioskop', 'nonton', 'game', 'steam', 'konser', 'liburan', 'karaoke', 'hiburan'],
  kesehatan: ['obat', 'apotek', 'dokter', 'klinik', 'rs', 'rumah sakit', 'vitamin', 'gym'],
  pendidikan: ['buku', 'kursus', 'course', 'kuliah', 'spp', 'seminar', 'udemy'],
  gaji: ['gaji', 'gajian', 'salary', 'thr', 'bonus'],
  freelance: ['freelance', 'proyek', 'project', 'client', 'klien', 'fee'],
  investasi: ['dividen', 'saham', 'reksadana', 'crypto', 'bunga', 'invest'],
  hadiah: ['hadiah', 'angpao', 'gift', 'kado'],
};

/**
 * Extracts Indonesian currency shorthand like:
 * "22rb" -> 22000, "2.5jt" / "2,5jt" -> 2500000, "50k" -> 50000, "Rp 150.000" -> 150000
 */
export function extractIndonesianAmount(text: string): number {
  const normalized = text.toLowerCase();

  // Match number + optional unit (jt/juta/rb/ribu/k)
  const unitRegex = /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(juta|jt|ribu|rb|k)\b/i;
  const unitMatch = normalized.match(unitRegex);
  if (unitMatch) {
    const rawNum = unitMatch[1].replace(',', '.');
    const val = Number.parseFloat(rawNum);
    const unit = unitMatch[2].toLowerCase();
    if (!Number.isNaN(val)) {
      if (unit === 'jt' || unit === 'juta') return Math.round(val * 1_000_000);
      if (unit === 'rb' || unit === 'ribu' || unit === 'k') {
        return Math.round(val * 1_000);
      }
    }
  }

  // Match plain Rupiah numbers with dot separators (e.g. 25.000 or 150000)
  const plainRegex = /(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d{4,})\b/i;
  const plainMatch = normalized.match(plainRegex);
  if (plainMatch) {
    const digits = plainMatch[1].replace(/\./g, '');
    const val = Number.parseInt(digits, 10);
    if (!Number.isNaN(val)) return val;
  }

  return 0;
}

function matchWallet(text: string, wallets: Wallet[]): Wallet | undefined {
  const lower = text.toLowerCase();
  for (const w of wallets) {
    const tokens = w.name
      .toLowerCase()
      .split(/[\s/()-]+/)
      .filter((t) => t.length >= 2);
    if (tokens.some((tok) => lower.includes(tok))) {
      return w;
    }
  }
  if (lower.includes('qris') || lower.includes('ewallet') || lower.includes('ovo') || lower.includes('dana') || lower.includes('gopay')) {
    return wallets.find((w) => w.type === 'EWALLET');
  }
  if (lower.includes('tunai') || lower.includes('cash')) {
    return wallets.find((w) => w.type === 'CASH');
  }
  if (lower.includes('bank') || lower.includes('bca') || lower.includes('mandiri') || lower.includes('bri') || lower.includes('bni') || lower.includes('jago')) {
    return wallets.find((w) => w.type === 'BANK');
  }
  return undefined;
}

function matchCategory(
  text: string,
  type: TransactionType,
  categories: Category[]
): Category | undefined {
  if (type === 'TRANSFER') return undefined;
  const lower = text.toLowerCase();
  const pool = categories.filter((c) => c.type === type);

  // Direct category name match
  for (const cat of pool) {
    if (lower.includes(cat.name.toLowerCase())) {
      return cat;
    }
  }

  // Keyword dictionary match
  for (const cat of pool) {
    const hints = CATEGORY_HINTS[cat.name.toLowerCase()];
    if (hints && hints.some((kw) => lower.includes(kw))) {
      return cat;
    }
  }

  // Fallback to "Lainnya" or first category in pool
  return (
    pool.find((c) => c.name.toLowerCase().includes('lain')) ?? pool[0]
  );
}

/**
 * Offline deterministic natural-language parser for Indonesian finance notes.
 * Works 100% in airplane mode with zero latency.
 */
export function parseNaturalTransactionLocal(
  input: string,
  wallets: Wallet[],
  categories: Category[],
  defaultWalletId?: string | null
): ParsedTransactionDraft {
  const trimmed = input.trim();
  const lower = trimmed.toLowerCase();

  let type: TransactionType = 'EXPENSE';
  if (TRANSFER_KEYWORDS.some((kw) => lower.includes(kw))) {
    type = 'TRANSFER';
  } else if (INCOME_KEYWORDS.some((kw) => lower.includes(kw))) {
    type = 'INCOME';
  }

  const amount = extractIndonesianAmount(trimmed);

  let walletId: string | null =
    matchWallet(trimmed, wallets)?.id ??
    defaultWalletId ??
    wallets[0]?.id ??
    null;
  let toWalletId: string | null = null;

  if (type === 'TRANSFER' && lower.includes(' ke ')) {
    const [fromPart, toPart] = lower.split(' ke ');
    const fromW = matchWallet(fromPart, wallets);
    const toW = matchWallet(toPart, wallets);
    if (fromW) walletId = fromW.id;
    if (toW && toW.id !== walletId) toWalletId = toW.id;
  }

  if (type === 'TRANSFER' && !toWalletId) {
    toWalletId = wallets.find((w) => w.id !== walletId)?.id ?? null;
  }

  const category = matchCategory(trimmed, type, categories);

  // Clean note: remove extracted amount tokens & wallet words for tidy memo
  const cleanedNote =
    type === 'TRANSFER'
      ? trimmed
          .replace(/(?:rp\.?\s*)?\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)\b/gi, '')
          .replace(/(?:rp\.?\s*)?\d{1,3}(?:\.\d{3})+/gi, '')
          .replace(/\s+/g, ' ')
          .trim()
      : cleanSmartNote(trimmed, wallets);

  return {
    type,
    amount,
    walletId,
    toWalletId,
    categoryId: category?.id ?? null,
    note: cleanedNote || trimmed,
    date: new Date().toISOString(),
    confidence: amount > 0 ? 0.92 : 0.4,
    engine: 'LOCAL',
  };
}

function resolveGeminiKey(overrideKey?: string): string | null {
  const key =
    overrideKey?.trim() ||
    process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim() ||
    '';
  return key.length > 0 ? key : null;
}

/**
 * Parses natural Indonesian transaction text using Gemini Flash API when configured,
 * falling back seamlessly to the local offline parser.
 */
export async function parseSmartTransactionText(
  input: string,
  wallets: Wallet[],
  categories: Category[],
  options?: { defaultWalletId?: string | null; geminiApiKey?: string }
): Promise<ParsedTransactionDraft> {
  const localFallback = parseNaturalTransactionLocal(
    input,
    wallets,
    categories,
    options?.defaultWalletId
  );

  const apiKey = resolveGeminiKey(options?.geminiApiKey);
  if (!apiKey) {
    return localFallback;
  }

  try {
    const walletList = wallets.map((w) => `${w.id}:${w.name}(${w.type})`).join(', ');
    const catList = categories.map((c) => `${c.id}:${c.name}(${c.type})`).join(', ');

    const prompt = `Kamu adalah parser transaksi keuangan Indonesia untuk aplikasi Kasa.
Ubah teks pengguna menjadi JSON ketat tanpa markdown:
{"type":"EXPENSE"|"INCOME"|"TRANSFER","amount":number,"wallet_id":string|null,"to_wallet_id":string|null,"category_id":string|null,"note":string}
Aturan:
- Field "note" harus berupa judul transaksi singkat & bersih TANPA nominal dan TANPA nama dompet/bank/e-wallet/metode bayar (contoh: "makan siang 13k bca" -> note: "Makan siang").
Daftar dompet: [${walletList}]
Daftar kategori: [${catList}]
Teks pengguna: "${input}"`;

    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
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

    if (!res.ok) return localFallback;
    const data = await res.json();
    const rawText: string =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = JSON.parse(rawText);

    const resolvedType: TransactionType =
      parsed.type === 'INCOME' || parsed.type === 'TRANSFER'
        ? parsed.type
        : 'EXPENSE';
    const rawNote =
      typeof parsed.note === 'string' && parsed.note.trim()
        ? parsed.note.trim()
        : '';
    const finalNote =
      resolvedType === 'TRANSFER'
        ? rawNote || localFallback.note
        : cleanSmartNote(rawNote, wallets) || localFallback.note;

    return {
      type: resolvedType,
      amount:
        typeof parsed.amount === 'number' && parsed.amount > 0
          ? Math.round(parsed.amount)
          : localFallback.amount,
      walletId:
        wallets.some((w) => w.id === parsed.wallet_id)
          ? parsed.wallet_id
          : localFallback.walletId,
      toWalletId:
        parsed.to_wallet_id && wallets.some((w) => w.id === parsed.to_wallet_id)
          ? parsed.to_wallet_id
          : localFallback.toWalletId,
      categoryId:
        categories.some((c) => c.id === parsed.category_id)
          ? parsed.category_id
          : localFallback.categoryId,
      note: finalNote,
      date: new Date().toISOString(),
      confidence: 0.96,
      engine: 'GEMINI',
    };
  } catch {
    return localFallback;
  }
}

/**
 * Extracts merchant, date, and total nominal from a receipt image (base64)
 * via Gemini Flash Vision API.
 */
export async function parseReceiptImageWithGemini(
  base64Image: string,
  mimeType: string,
  wallets: Wallet[],
  categories: Category[],
  options?: { defaultWalletId?: string | null; geminiApiKey?: string }
): Promise<ParsedTransactionDraft> {
  const apiKey = resolveGeminiKey(options?.geminiApiKey);
  if (!apiKey) {
    throw new Error(
      'API Key Gemini belum diatur. Masukkan EXPO_PUBLIC_GEMINI_API_KEY atau atur di Pengaturan untuk memakai OCR Struk.'
    );
  }

  const catList = categories
    .filter((c) => c.type === 'EXPENSE')
    .map((c) => `${c.id}:${c.name}`)
    .join(', ');

  const prompt = `Ekstrak informasi struk belanja Indonesia ini ke JSON ketat tanpa markdown:
{"merchant":string,"amount":number,"date_iso":string|null,"category_id":string|null}
Ambil total akhir pembayaran (Grand Total / Total Bayar) dalam angka Rupiah bulat.
Pilih category_id paling cocok dari: [${catList}]`;

  const res = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: mimeType || 'image/jpeg',
                  data: base64Image,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`Gagal memindai struk (HTTP ${res.status}).`);
  }

  const data = await res.json();
  const rawText: string =
    data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  const parsed = JSON.parse(rawText);

  const validDate =
    parsed.date_iso && !Number.isNaN(new Date(parsed.date_iso).getTime())
      ? new Date(parsed.date_iso).toISOString()
      : new Date().toISOString();

  return {
    type: 'EXPENSE',
    amount: Math.max(0, Math.round(Number(parsed.amount) || 0)),
    walletId: options?.defaultWalletId ?? wallets[0]?.id ?? null,
    toWalletId: null,
    categoryId: categories.some((c) => c.id === parsed.category_id)
      ? parsed.category_id
      : (categories.find((c) => c.type === 'EXPENSE')?.id ?? null),
    note: parsed.merchant ? `Struk ${parsed.merchant}` : 'Scan Struk Belanja',
    date: validDate,
    confidence: 0.94,
    engine: 'GEMINI',
  };
}
