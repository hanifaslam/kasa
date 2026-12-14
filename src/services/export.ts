import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { Category, Transaction, Wallet } from '@/db/schema';
import { formatDateOnly, formatIDR, toISODateKey } from '@/lib/format';

export interface ExportFilter {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export function filterTransactionsByDateRange(
  allTransactions: Transaction[],
  filter: ExportFilter
): Transaction[] {
  return allTransactions.filter((tx) => {
    const key = toISODateKey(tx.date);
    return key >= filter.startDate && key <= filter.endDate;
  });
}

function escapeCSV(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildTransactionsCSV(
  rows: Transaction[],
  wallets: Wallet[],
  categories: Category[]
): string {
  const walletMap = new Map(wallets.map((w) => [w.id, w.name]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const header = [
    'Tanggal',
    'Tipe',
    'Kategori',
    'Dompet',
    'Dompet Tujuan',
    'Nominal (IDR)',
    'Catatan',
    'Sumber',
  ].join(',');

  const lines = rows.map((tx) => {
    const cols = [
      tx.date,
      tx.type,
      tx.category_id ? (catMap.get(tx.category_id) ?? '') : tx.type === 'TRANSFER' ? 'Transfer' : '',
      walletMap.get(tx.wallet_id) ?? tx.wallet_id,
      tx.to_wallet_id ? (walletMap.get(tx.to_wallet_id) ?? tx.to_wallet_id) : '',
      String(Math.round(tx.amount)),
      tx.note ?? '',
      tx.source,
    ];
    return cols.map(escapeCSV).join(',');
  });

  // Prepend UTF-8 BOM so Microsoft Excel opens Indonesian characters cleanly
  return `\uFEFF${header}\n${lines.join('\n')}`;
}

export function buildTransactionsHTML(
  rows: Transaction[],
  wallets: Wallet[],
  categories: Category[],
  filter: ExportFilter
): string {
  const walletMap = new Map(wallets.map((w) => [w.id, w.name]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const totalIncome = rows
    .filter((r) => r.type === 'INCOME')
    .reduce((sum, r) => sum + r.amount, 0);
  const totalExpense = rows
    .filter((r) => r.type === 'EXPENSE')
    .reduce((sum, r) => sum + r.amount, 0);
  const net = totalIncome - totalExpense;

  const tableRows = rows
    .map((tx) => {
      const cat =
        tx.type === 'TRANSFER'
          ? 'Transfer'
          : tx.category_id
            ? (catMap.get(tx.category_id) ?? 'Lainnya')
            : 'Lainnya';
      const walletLabel =
        tx.type === 'TRANSFER' && tx.to_wallet_id
          ? `${walletMap.get(tx.wallet_id) ?? '-'} → ${walletMap.get(tx.to_wallet_id) ?? '-'}`
          : (walletMap.get(tx.wallet_id) ?? '-');
      const color =
        tx.type === 'INCOME'
          ? '#16A34A'
          : tx.type === 'EXPENSE'
            ? '#DC2626'
            : '#2563EB';
      const prefix = tx.type === 'INCOME' ? '+' : tx.type === 'EXPENSE' ? '-' : '';

      return `
        <tr>
          <td>${formatDateOnly(tx.date)}</td>
          <td>${tx.type}</td>
          <td>${cat}</td>
          <td>${walletLabel}</td>
          <td>${(tx.note ?? '-').replace(/</g, '&lt;')}</td>
          <td style="text-align:right;font-variant-numeric:tabular-nums;color:${color};font-weight:600;">
            ${prefix}${formatIDR(tx.amount)}
          </td>
        </tr>
      `;
    })
    .join('');

  return `
    <!DOCTYPE html>
    <html lang="id">
      <head>
        <meta charset="utf-8" />
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111; padding: 28px; }
          .header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 20px; }
          .brand { font-size: 24px; font-weight: 700; letter-spacing: -0.5px; }
          .period { font-size: 12px; color: #555; }
          .summary { display: flex; gap: 12px; margin-bottom: 20px; }
          .card { flex: 1; border: 1px solid #E5E7EB; border-radius: 8px; padding: 12px; }
          .card-label { font-size: 11px; color: #6B7280; text-transform: uppercase; letter-spacing: 0.5px; }
          .card-value { font-size: 18px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th { text-align: left; border-bottom: 1px solid #111; padding: 8px 6px; font-size: 11px; text-transform: uppercase; color: #555; }
          td { border-bottom: 1px solid #E5E7EB; padding: 8px 6px; vertical-align: top; }
          .footer { margin-top: 24px; font-size: 10px; color: #888; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="brand">Kasa — Laporan Transaksi</div>
          <div class="period">Periode: ${filter.startDate} s/d ${filter.endDate}</div>
        </div>
        <div class="summary">
          <div class="card">
            <div class="card-label">Pemasukan</div>
            <div class="card-value" style="color:#16A34A;">+${formatIDR(totalIncome)}</div>
          </div>
          <div class="card">
            <div class="card-label">Pengeluaran</div>
            <div class="card-value" style="color:#DC2626;">-${formatIDR(totalExpense)}</div>
          </div>
          <div class="card">
            <div class="card-label">Net Cashflow</div>
            <div class="card-value">${formatIDR(net, { showSign: true })}</div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Tipe</th>
              <th>Kategori</th>
              <th>Dompet</th>
              <th>Catatan</th>
              <th style="text-align:right;">Nominal</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows || '<tr><td colspan="6" style="text-align:center;color:#888;padding:24px;">Tidak ada transaksi pada rentang ini.</td></tr>'}
          </tbody>
        </table>
        <div class="footer">Diekspor secara lokal dari Kasa • ${new Date().toLocaleString('id-ID')}</div>
      </body>
    </html>
  `;
}

export async function exportTransactionsToCSV(
  allTransactions: Transaction[],
  wallets: Wallet[],
  categories: Category[],
  filter: ExportFilter
): Promise<{ uri: string; count: number }> {
  const rows = filterTransactionsByDateRange(allTransactions, filter);
  const csv = buildTransactionsCSV(rows, wallets, categories);
  const filename = `kasa-transaksi-${filter.startDate}_${filter.endDate}.csv`;

  const file = new File(Paths.cache, filename);
  if (file.exists) {
    file.delete();
  }
  file.create();
  await file.write(csv);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export Transaksi CSV (Kasa)',
      UTI: 'public.comma-separated-values-text',
    });
  }

  return { uri: file.uri, count: rows.length };
}

export async function exportTransactionsToPDF(
  allTransactions: Transaction[],
  wallets: Wallet[],
  categories: Category[],
  filter: ExportFilter
): Promise<{ uri: string; count: number }> {
  const rows = filterTransactionsByDateRange(allTransactions, filter);
  const html = buildTransactionsHTML(rows, wallets, categories, filter);
  const { uri } = await Print.printToFileAsync({ html });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'Export Laporan PDF (Kasa)',
      UTI: 'com.adobe.pdf',
    });
  }

  return { uri, count: rows.length };
}
