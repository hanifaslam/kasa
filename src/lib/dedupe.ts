export interface DedupeWalletCandidate {
  id: string;
  name: string;
  type: string;
  balance: number;
  created_at?: string | null;
}

export interface DedupeCategoryCandidate {
  id: string;
  name: string;
  type: string;
  is_default?: boolean | number | null;
}

export interface DedupeGroup<T> {
  key: string;
  winner: T;
  losers: T[];
}

export function normalizeEntityKey(name: string, type: string): string {
  return `${name.trim().toLowerCase()}|${type.trim().toUpperCase()}`;
}

/**
 * Groups wallets by normalized `(name, type)` and picks one canonical winner per group.
 * Winner priority:
 * 1. Highest count of transactions referencing the wallet
 * 2. Non-zero balance (largest absolute balance)
 * 3. Earliest created_at timestamp
 * 4. Lexicographically smallest ID (deterministic tie-breaker)
 */
export function planWalletDeduplication<T extends DedupeWalletCandidate>(
  rows: T[],
  refCounts: Map<string, number>
): DedupeGroup<T>[] {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const key = normalizeEntityKey(row.name, row.type);
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }

  const plans: DedupeGroup<T>[] = [];
  for (const [key, list] of grouped.entries()) {
    if (list.length <= 1) continue;
    const sorted = [...list].sort((a, b) => {
      const refDiff = (refCounts.get(b.id) ?? 0) - (refCounts.get(a.id) ?? 0);
      if (refDiff !== 0) return refDiff;

      const balDiff = Math.abs(Number(b.balance) || 0) - Math.abs(Number(a.balance) || 0);
      if (balDiff !== 0) return balDiff;

      const timeA = a.created_at ?? '';
      const timeB = b.created_at ?? '';
      if (timeA !== timeB) return timeA.localeCompare(timeB);

      return a.id.localeCompare(b.id);
    });
    plans.push({
      key,
      winner: sorted[0],
      losers: sorted.slice(1),
    });
  }
  return plans;
}

/**
 * Groups categories by normalized `(name, type)` and picks one canonical winner per group.
 * Winner priority:
 * 1. Highest count of transactions + budgets referencing the category
 * 2. Marked as default category (`is_default`)
 * 3. Lexicographically smallest ID (deterministic tie-breaker)
 */
export function planCategoryDeduplication<T extends DedupeCategoryCandidate>(
  rows: T[],
  refCounts: Map<string, number>
): DedupeGroup<T>[] {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const key = normalizeEntityKey(row.name, row.type);
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }

  const plans: DedupeGroup<T>[] = [];
  for (const [key, list] of grouped.entries()) {
    if (list.length <= 1) continue;
    const sorted = [...list].sort((a, b) => {
      const refDiff = (refCounts.get(b.id) ?? 0) - (refCounts.get(a.id) ?? 0);
      if (refDiff !== 0) return refDiff;

      const defA = a.is_default ? 1 : 0;
      const defB = b.is_default ? 1 : 0;
      if (defB !== defA) return defB - defA;

      return a.id.localeCompare(b.id);
    });
    plans.push({
      key,
      winner: sorted[0],
      losers: sorted.slice(1),
    });
  }
  return plans;
}
