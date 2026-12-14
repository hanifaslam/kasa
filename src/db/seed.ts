import { db } from './client';
import { wallets, categories, type WalletType, type CategoryType } from './schema';
import { createUUID } from '@/lib/uuid';

const DEFAULT_WALLETS: { name: string; type: WalletType; balance: number }[] = [
  { name: 'Cash', type: 'CASH', balance: 0 },
  { name: 'BCA', type: 'BANK', balance: 0 },
  { name: 'GoPay / QRIS', type: 'EWALLET', balance: 0 },
];

const DEFAULT_CATEGORIES: {
  name: string;
  type: CategoryType;
  icon: string;
}[] = [
  { name: 'Makan', type: 'EXPENSE', icon: 'utensils' },
  { name: 'Kopi & Jajan', type: 'EXPENSE', icon: 'coffee' },
  { name: 'Transport', type: 'EXPENSE', icon: 'car' },
  { name: 'Belanja', type: 'EXPENSE', icon: 'shopping-bag' },
  { name: 'Tagihan', type: 'EXPENSE', icon: 'receipt' },
  { name: 'Hiburan', type: 'EXPENSE', icon: 'gamepad-2' },
  { name: 'Kesehatan', type: 'EXPENSE', icon: 'heart-pulse' },
  { name: 'Rumah', type: 'EXPENSE', icon: 'home' },
  { name: 'Pendidikan', type: 'EXPENSE', icon: 'graduation-cap' },
  { name: 'Lainnya', type: 'EXPENSE', icon: 'circle-dot' },
  { name: 'Gaji', type: 'INCOME', icon: 'briefcase' },
  { name: 'Freelance', type: 'INCOME', icon: 'laptop' },
  { name: 'Investasi', type: 'INCOME', icon: 'trending-up' },
  { name: 'Hadiah', type: 'INCOME', icon: 'gift' },
  { name: 'Lainnya', type: 'INCOME', icon: 'sparkles' },
];

export async function seedDefaultDataIfNeeded(): Promise<void> {
  const now = new Date().toISOString();

  const existingWallets = await db.select().from(wallets);
  if (existingWallets.length === 0) {
    await db.insert(wallets).values(
      DEFAULT_WALLETS.map((w) => ({
        id: createUUID(),
        name: w.name,
        type: w.type,
        balance: w.balance,
        created_at: now,
        updated_at: now,
        is_synced: 0,
      }))
    );
  }

  const existingCategories = await db.select().from(categories);
  if (existingCategories.length === 0) {
    await db.insert(categories).values(
      DEFAULT_CATEGORIES.map((c) => ({
        id: createUUID(),
        name: c.name,
        type: c.type,
        icon: c.icon,
        is_default: 1,
        updated_at: now,
        is_synced: 0,
      }))
    );
  }
}
