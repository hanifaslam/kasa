import type {
  Budget,
  Category,
  Transaction,
  TransactionType,
  Wallet,
} from '@/db/schema';
import type { ProgressTone } from '@/components/ui/progress';

export interface CashflowSummary {
  totalIncome: number;
  totalExpense: number;
  netCashflow: number;
  transactionCount: number;
}

export interface DailyCashflowPoint {
  day: number;
  label: string;
  income: number;
  expense: number;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  icon: string;
  total: number;
  percentage: number;
  count: number;
}

export interface BudgetStatus {
  budget: Budget;
  category: Category | undefined;
  spent: number;
  remaining: number;
  percentage: number;
  tone: ProgressTone;
}

/**
 * Computes balance deltas for wallet(s) affected by a transaction.
 * Transfer moves balance from source wallet to destination wallet
 * without being counted as income or expense in cashflow reports.
 */
export function computeWalletBalanceDeltas(tx: {
  type: TransactionType;
  amount: number;
  wallet_id: string;
  to_wallet_id?: string | null;
}): Record<string, number> {
  const deltas: Record<string, number> = {};
  const amount = Math.abs(tx.amount);

  if (tx.type === 'EXPENSE') {
    deltas[tx.wallet_id] = (deltas[tx.wallet_id] ?? 0) - amount;
  } else if (tx.type === 'INCOME') {
    deltas[tx.wallet_id] = (deltas[tx.wallet_id] ?? 0) + amount;
  } else if (tx.type === 'TRANSFER') {
    deltas[tx.wallet_id] = (deltas[tx.wallet_id] ?? 0) - amount;
    if (tx.to_wallet_id) {
      deltas[tx.to_wallet_id] = (deltas[tx.to_wallet_id] ?? 0) + amount;
    }
  }

  return deltas;
}

/**
 * Reverses a transaction's balance deltas (used when deleting or editing a transaction).
 */
export function invertWalletBalanceDeltas(
  deltas: Record<string, number>
): Record<string, number> {
  const inverted: Record<string, number> = {};
  for (const [walletId, delta] of Object.entries(deltas)) {
    inverted[walletId] = -delta;
  }
  return inverted;
}

export function getTransactionsForMonth(
  allTransactions: Transaction[],
  monthKey: string
): Transaction[] {
  return allTransactions.filter((tx) => tx.date.slice(0, 7) === monthKey);
}

export function computeMonthlyCashflow(
  allTransactions: Transaction[],
  monthKey: string
): CashflowSummary {
  const monthly = getTransactionsForMonth(allTransactions, monthKey);
  let totalIncome = 0;
  let totalExpense = 0;

  for (const tx of monthly) {
    if (tx.type === 'INCOME') {
      totalIncome += tx.amount;
    } else if (tx.type === 'EXPENSE') {
      totalExpense += tx.amount;
    }
    // TRANSFER intentionally excluded from income/expense cashflow
  }

  return {
    totalIncome,
    totalExpense,
    netCashflow: totalIncome - totalExpense,
    transactionCount: monthly.length,
  };
}

export function computeDailyCashflowSeries(
  allTransactions: Transaction[],
  monthKey: string
): DailyCashflowPoint[] {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const daysInMonth = new Date(year, month, 0).getDate();

  const map = new Map<number, { income: number; expense: number }>();
  for (let d = 1; d <= daysInMonth; d++) {
    map.set(d, { income: 0, expense: 0 });
  }

  const monthly = getTransactionsForMonth(allTransactions, monthKey);
  for (const tx of monthly) {
    const day = Number(tx.date.slice(8, 10));
    const entry = map.get(day);
    if (!entry) continue;
    if (tx.type === 'INCOME') entry.income += tx.amount;
    if (tx.type === 'EXPENSE') entry.expense += tx.amount;
  }

  const points: DailyCashflowPoint[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const entry = map.get(d)!;
    points.push({
      day: d,
      label: String(d),
      income: entry.income,
      expense: entry.expense,
    });
  }
  return points;
}

export function computeTopSpendingByCategory(
  allTransactions: Transaction[],
  allCategories: Category[],
  monthKey: string
): CategoryBreakdownItem[] {
  const monthlyExpenses = getTransactionsForMonth(
    allTransactions,
    monthKey
  ).filter((tx) => tx.type === 'EXPENSE');

  const totalExpense = monthlyExpenses.reduce((sum, tx) => sum + tx.amount, 0);
  const catMap = new Map(allCategories.map((c) => [c.id, c]));
  const totals = new Map<string, { total: number; count: number }>();

  for (const tx of monthlyExpenses) {
    const key = tx.category_id ?? 'uncategorized';
    const prev = totals.get(key) ?? { total: 0, count: 0 };
    totals.set(key, { total: prev.total + tx.amount, count: prev.count + 1 });
  }

  const items: CategoryBreakdownItem[] = [];
  for (const [catId, data] of totals.entries()) {
    const cat = catMap.get(catId);
    items.push({
      categoryId: catId,
      categoryName: cat?.name ?? 'Tanpa Kategori',
      icon: cat?.icon ?? 'circle-dot',
      total: data.total,
      percentage: totalExpense > 0 ? (data.total / totalExpense) * 100 : 0,
      count: data.count,
    });
  }

  return items.sort((a, b) => b.total - a.total);
}

export function getBudgetTone(percentage: number): ProgressTone {
  if (percentage >= 100) return 'exceeded';
  if (percentage >= 80) return 'warning';
  return 'default';
}

export function computeBudgetStatuses(
  allBudgets: Budget[],
  allTransactions: Transaction[],
  allCategories: Category[],
  monthKey: string
): BudgetStatus[] {
  const monthBudgets = allBudgets.filter((b) => b.month === monthKey);
  const monthExpenses = getTransactionsForMonth(
    allTransactions,
    monthKey
  ).filter((tx) => tx.type === 'EXPENSE');

  const spentByCategory = new Map<string, number>();
  for (const tx of monthExpenses) {
    if (!tx.category_id) continue;
    spentByCategory.set(
      tx.category_id,
      (spentByCategory.get(tx.category_id) ?? 0) + tx.amount
    );
  }

  const catMap = new Map(allCategories.map((c) => [c.id, c]));

  return monthBudgets
    .map((budget) => {
      const spent = spentByCategory.get(budget.category_id) ?? 0;
      const percentage =
        budget.limit_amount > 0 ? (spent / budget.limit_amount) * 100 : 0;
      return {
        budget,
        category: catMap.get(budget.category_id),
        spent,
        remaining: budget.limit_amount - spent,
        percentage,
        tone: getBudgetTone(percentage),
      };
    })
    .sort((a, b) => b.percentage - a.percentage);
}

export function computeTotalBalance(allWallets: Wallet[]): number {
  return allWallets.reduce((sum, w) => sum + w.balance, 0);
}
