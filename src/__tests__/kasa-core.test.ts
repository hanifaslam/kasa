import { describe, expect, it } from 'vitest';
import {
  computeBudgetStatuses,
  computeMonthlyCashflow,
  computeTopSpendingByCategory,
  computeWalletBalanceDeltas,
  getBudgetTone,
  invertWalletBalanceDeltas,
} from '@/lib/finance';
import {
  formatIDR,
  formatNumberInput,
  parseNumberInput,
  shiftMonthKey,
} from '@/lib/format';
import {
  extractIndonesianAmount,
  parseNaturalTransactionLocal,
} from '@/services/smartInput';
import {
  planCategoryDeduplication,
  planWalletDeduplication,
} from '@/lib/dedupe';
import type { Budget, Category, Transaction, Wallet } from '@/db/schema';

const sampleWallets: Wallet[] = [
  {
    id: 'w-cash',
    name: 'Cash',
    type: 'CASH',
    balance: 200_000,
    created_at: '2026-11-01T00:00:00.000Z',
    updated_at: '2026-11-01T00:00:00.000Z',
    is_synced: 0,
  },
  {
    id: 'w-bca',
    name: 'BCA',
    type: 'BANK',
    balance: 5_000_000,
    created_at: '2026-11-01T00:00:00.000Z',
    updated_at: '2026-11-01T00:00:00.000Z',
    is_synced: 0,
  },
  {
    id: 'w-gopay',
    name: 'GoPay / QRIS',
    type: 'EWALLET',
    balance: 350_000,
    created_at: '2026-11-01T00:00:00.000Z',
    updated_at: '2026-11-01T00:00:00.000Z',
    is_synced: 0,
  },
];

const sampleCategories: Category[] = [
  {
    id: 'c-makan',
    name: 'Makan',
    type: 'EXPENSE',
    icon: 'utensils',
    is_default: 1,
    updated_at: '2026-11-01T00:00:00.000Z',
    is_synced: 0,
  },
  {
    id: 'c-kopi',
    name: 'Kopi & Jajan',
    type: 'EXPENSE',
    icon: 'coffee',
    is_default: 1,
    updated_at: '2026-11-01T00:00:00.000Z',
    is_synced: 0,
  },
  {
    id: 'c-gaji',
    name: 'Gaji',
    type: 'INCOME',
    icon: 'briefcase',
    is_default: 1,
    updated_at: '2026-11-01T00:00:00.000Z',
    is_synced: 0,
  },
];

describe('Kasa formatting utilities', () => {
  it('formats IDR with dot separators and privacy masking', () => {
    expect(formatIDR(1_500_000)).toBe('Rp1.500.000');
    expect(formatIDR(-22_000, { showSign: true })).toBe('-Rp22.000');
    expect(formatIDR(50_000, { showSign: true })).toBe('+Rp50.000');
    expect(formatIDR(500_000, { hidden: true })).toBe('Rp •••••••');
  });

  it('parses and formats numpad inputs cleanly', () => {
    expect(formatNumberInput('0025000')).toBe('25.000');
    expect(parseNumberInput('1.250.000')).toBe(1_250_000);
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
  });
});

describe('Kasa financial ledger & budgeting logic', () => {
  it('computes accurate wallet balance deltas without double-counting transfers', () => {
    expect(
      computeWalletBalanceDeltas({
        type: 'EXPENSE',
        amount: 25_000,
        wallet_id: 'w-cash',
      })
    ).toEqual({ 'w-cash': -25_000 });

    expect(
      computeWalletBalanceDeltas({
        type: 'INCOME',
        amount: 5_000_000,
        wallet_id: 'w-bca',
      })
    ).toEqual({ 'w-bca': 5_000_000 });

    const transferDeltas = computeWalletBalanceDeltas({
      type: 'TRANSFER',
      amount: 500_000,
      wallet_id: 'w-bca',
      to_wallet_id: 'w-gopay',
    });
    expect(transferDeltas).toEqual({ 'w-bca': -500_000, 'w-gopay': 500_000 });
    expect(invertWalletBalanceDeltas(transferDeltas)).toEqual({
      'w-bca': 500_000,
      'w-gopay': -500_000,
    });
  });

  it('excludes transfers from monthly income/expense cashflow', () => {
    const txs: Transaction[] = [
      {
        id: 'tx-1',
        type: 'INCOME',
        amount: 5_000_000,
        wallet_id: 'w-bca',
        to_wallet_id: null,
        category_id: 'c-gaji',
        note: 'Gajian',
        date: '2026-11-01T08:00:00.000Z',
        source: 'APP',
        created_at: '2026-11-01T08:00:00.000Z',
        updated_at: '2026-11-01T08:00:00.000Z',
        is_synced: 0,
      },
      {
        id: 'tx-2',
        type: 'TRANSFER',
        amount: 1_000_000,
        wallet_id: 'w-bca',
        to_wallet_id: 'w-gopay',
        category_id: null,
        note: 'Topup GoPay',
        date: '2026-11-02T08:00:00.000Z',
        source: 'APP',
        created_at: '2026-11-02T08:00:00.000Z',
        updated_at: '2026-11-02T08:00:00.000Z',
        is_synced: 0,
      },
      {
        id: 'tx-3',
        type: 'EXPENSE',
        amount: 850_000,
        wallet_id: 'w-gopay',
        to_wallet_id: null,
        category_id: 'c-makan',
        note: 'Makan sebulan',
        date: '2026-11-10T12:00:00.000Z',
        source: 'APP',
        created_at: '2026-11-10T12:00:00.000Z',
        updated_at: '2026-11-10T12:00:00.000Z',
        is_synced: 0,
      },
    ];

    const summary = computeMonthlyCashflow(txs, '2026-11');
    expect(summary.totalIncome).toBe(5_000_000);
    expect(summary.totalExpense).toBe(850_000);
    expect(summary.netCashflow).toBe(4_150_000);

    const topSpending = computeTopSpendingByCategory(
      txs,
      sampleCategories,
      '2026-11'
    );
    expect(topSpending[0]?.categoryName).toBe('Makan');
    expect(topSpending[0]?.percentage).toBe(100);

    const sampleBudgets: Budget[] = [
      {
        id: 'b-1',
        category_id: 'c-makan',
        limit_amount: 1_000_000,
        month: '2026-11',
        updated_at: '2026-11-01T00:00:00.000Z',
        is_synced: 0,
      },
    ];
    const statuses = computeBudgetStatuses(
      sampleBudgets,
      txs,
      sampleCategories,
      '2026-11'
    );
    expect(statuses[0].percentage).toBe(85);
    expect(statuses[0].tone).toBe('warning');
    expect(getBudgetTone(79.9)).toBe('default');
    expect(getBudgetTone(80)).toBe('warning');
    expect(getBudgetTone(100)).toBe('exceeded');
  });
});

describe('Kasa Smart Input offline Indonesian NLP parser', () => {
  it('extracts Indonesian shorthand amounts accurately', () => {
    expect(extractIndonesianAmount('kopi kenangan 22rb qris')).toBe(22_000);
    expect(extractIndonesianAmount('gajian 5jt bca')).toBe(5_000_000);
    expect(extractIndonesianAmount('bonus 2,5jt')).toBe(2_500_000);
    expect(extractIndonesianAmount('makan 35k cash')).toBe(35_000);
    expect(extractIndonesianAmount('beli buku Rp 125.000')).toBe(125_000);
  });

  it('detects type, wallet, and category from PRD example sentences', () => {
    const coffee = parseNaturalTransactionLocal(
      'kopi kenangan 22rb qris',
      sampleWallets,
      sampleCategories,
      'w-cash'
    );
    expect(coffee.type).toBe('EXPENSE');
    expect(coffee.amount).toBe(22_000);
    expect(coffee.walletId).toBe('w-gopay');
    expect(coffee.categoryId).toBe('c-kopi');
    expect(coffee.note).toBe('Kopi kenangan');

    const lunch = parseNaturalTransactionLocal(
      'makan siang 13k bca',
      sampleWallets,
      sampleCategories,
      'w-cash'
    );
    expect(lunch.type).toBe('EXPENSE');
    expect(lunch.amount).toBe(13_000);
    expect(lunch.walletId).toBe('w-bca');
    expect(lunch.categoryId).toBe('c-makan');
    expect(lunch.note).toBe('Makan siang');

    const salary = parseNaturalTransactionLocal(
      'gajian 5jt bca',
      sampleWallets,
      sampleCategories,
      'w-cash'
    );
    expect(salary.type).toBe('INCOME');
    expect(salary.amount).toBe(5_000_000);
    expect(salary.walletId).toBe('w-bca');
    expect(salary.categoryId).toBe('c-gaji');

    const transfer = parseNaturalTransactionLocal(
      'transfer 500rb bca ke gopay',
      sampleWallets,
      sampleCategories,
      'w-cash'
    );
    expect(transfer.type).toBe('TRANSFER');
    expect(transfer.amount).toBe(500_000);
    expect(transfer.walletId).toBe('w-bca');
    expect(transfer.toWalletId).toBe('w-gopay');
  });
});

describe('Kasa multi-device wallet & category deduplication', () => {
  it('picks the wallet with transactions/balance as canonical winner and marks duplicates as losers', () => {
    const dupWallets = [
      { id: 'w-bca-new', name: 'BCA', type: 'BANK', balance: 0, created_at: '2026-12-15T08:00:00Z' },
      { id: 'w-bca-old', name: ' bca ', type: 'BANK', balance: 1_500_000, created_at: '2026-12-10T08:00:00Z' },
      { id: 'w-cash-1', name: 'Cash', type: 'CASH', balance: 50_000, created_at: '2026-12-10T08:00:00Z' },
    ];
    const refs = new Map<string, number>([['w-bca-old', 4]]);
    const plans = planWalletDeduplication(dupWallets, refs);

    expect(plans).toHaveLength(1);
    expect(plans[0].winner.id).toBe('w-bca-old');
    expect(plans[0].losers.map((l) => l.id)).toEqual(['w-bca-new']);
  });

  it('keeps EXPENSE and INCOME categories with same name separate while deduplicating identical pairs', () => {
    const dupCats = [
      { id: 'c-lain-exp-1', name: 'Lainnya', type: 'EXPENSE', is_default: true },
      { id: 'c-lain-exp-2', name: 'lainnya', type: 'EXPENSE', is_default: true },
      { id: 'c-lain-inc-1', name: 'Lainnya', type: 'INCOME', is_default: true },
    ];
    const refs = new Map<string, number>([['c-lain-exp-2', 3]]);
    const plans = planCategoryDeduplication(dupCats, refs);

    expect(plans).toHaveLength(1);
    expect(plans[0].winner.id).toBe('c-lain-exp-2');
    expect(plans[0].losers.map((l) => l.id)).toEqual(['c-lain-exp-1']);
  });
});
