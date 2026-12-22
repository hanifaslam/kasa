import * as React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { ArrowLeftRight } from 'lucide-react-native';
import type { Category, Transaction, Wallet } from '@/db/schema';
import { Text } from '@/components/ui/text';
import { Badge } from '@/components/ui/badge';
import { CategoryIcon } from '@/components/ui/category-icon';
import { formatIDR, formatShortDate } from '@/lib/format';
import { THEME } from '@/lib/theme';

interface TransactionRowProps {
  transaction: Transaction;
  category?: Category;
  wallet?: Wallet;
  toWallet?: Wallet;
  hideBalance?: boolean;
  sentToPaddock?: boolean;
  onPress?: (tx: Transaction) => void;
}

export const TransactionRow = React.memo(function TransactionRow({
  transaction,
  category,
  wallet,
  toWallet,
  hideBalance = false,
  sentToPaddock = false,
  onPress,
}: TransactionRowProps) {
  const isIncome = transaction.type === 'INCOME';
  const isTransfer = transaction.type === 'TRANSFER';

  const title = isTransfer
    ? `${wallet?.name ?? 'Dompet'} → ${toWallet?.name ?? 'Dompet'}`
    : (transaction.note || category?.name || 'Transaksi');

  const subtitle = isTransfer
    ? `Transfer • ${formatShortDate(transaction.date)}`
    : `${category?.name ?? 'Lainnya'} • ${wallet?.name ?? '-'} • ${formatShortDate(transaction.date)}`;

  const amountColor = isIncome
    ? 'text-income'
    : isTransfer
      ? 'text-foreground'
      : 'text-expense';

  const signedAmount = isIncome
    ? transaction.amount
    : isTransfer
      ? transaction.amount
      : -transaction.amount;

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      delayPressIn={0}
      onPress={() => onPress?.(transaction)}
      className="flex-row items-center justify-between py-3"
    >
      <View className="flex-1 flex-row items-center gap-3 pr-3">
        <View className="h-10 w-10 items-center justify-center rounded-xl border border-border bg-[#141416]">
          {isTransfer ? (
            <ArrowLeftRight size={17} color={THEME.mutedForeground} />
          ) : (
            <CategoryIcon
              name={category?.icon}
              size={17}
              color={isIncome ? THEME.income : THEME.foreground}
            />
          )}
        </View>
        <View className="flex-1">
          <View className="flex-row items-center gap-1.5">
            <Text
              numberOfLines={1}
              className="shrink text-sm font-medium text-foreground"
            >
              {title}
            </Text>
            {transaction.source !== 'APP' ? (
              <Badge variant="outline" className="px-1.5 py-0">
                <Text className="text-[9px] uppercase tracking-wider text-muted-foreground">
                  {transaction.source}
                </Text>
              </Badge>
            ) : null}
            {sentToPaddock ? (
              <Badge variant="income" className="px-1.5 py-0">
                <Text className="text-[9px] uppercase tracking-wider">
                  Paddock
                </Text>
              </Badge>
            ) : null}
          </View>
          <Text numberOfLines={1} className="mt-0.5 text-xs text-muted-foreground">
            {subtitle}
          </Text>
        </View>
      </View>

      <Text
        tabular
        className={`text-sm font-semibold ${amountColor}`}
      >
        {hideBalance
          ? 'Rp •••••'
          : isTransfer
            ? formatIDR(transaction.amount)
            : formatIDR(signedAmount, { showSign: true })}
      </Text>
    </TouchableOpacity>
  );
});
