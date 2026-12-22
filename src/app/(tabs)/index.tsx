import * as React from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Eye,
  EyeOff,
  Settings,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Trash2,
  UserCircle2,
  AlertTriangle,
  Fuel,
  CheckCircle2,
  Pencil,
} from 'lucide-react-native';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { runCloudSync } from '@/services/autoSync';
import {
  computeMonthlyCashflow,
  computeTotalBalance,
  getTransactionsForMonth,
} from '@/lib/finance';
import {
  formatDayHeader,
  formatIDR,
  formatMonthLabel,
  formatShortDate,
  shiftMonthKey,
  toISODateKey,
} from '@/lib/format';
import { THEME } from '@/lib/theme';
import type { Transaction } from '@/db/schema';
import { Text } from '@/components/ui/text';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { TransactionRow } from '@/components/finance/transaction-row';

const DAY_NAMES_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];
const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatTodaySubtitle(): string {
  const now = new Date();
  return `${DAY_NAMES_ID[now.getDay()]}, ${now.getDate()} ${MONTH_SHORT_ID[now.getMonth()]}`;
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();

  const wallets = useFinanceStore((s) => s.wallets);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const updateTransactionCategory = useFinanceStore(
    (s) => s.updateTransactionCategory
  );
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);
  const hydrate = useFinanceStore((s) => s.hydrate);

  const hideBalance = usePreferencesStore((s) => s.hideBalance);
  const toggleHideBalance = usePreferencesStore((s) => s.toggleHideBalance);
  const selectedMonth = usePreferencesStore((s) => s.selectedMonth);
  const setSelectedMonth = usePreferencesStore((s) => s.setSelectedMonth);
  const cloudUserEmail = usePreferencesStore((s) => s.cloudUserEmail);
  const paddockSentTxIds = usePreferencesStore((s) => s.paddockSentTxIds);
  const markSentToPaddock = usePreferencesStore((s) => s.markSentToPaddock);

  const paddockSentSet = React.useMemo(
    () => new Set(paddockSentTxIds),
    [paddockSentTxIds]
  );

  const [selectedTx, setSelectedTx] = React.useState<Transaction | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const [editingCategory, setEditingCategory] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);

  const handlePullRefresh = async () => {
    setRefreshing(true);
    try {
      if (cloudUserEmail) {
        const report = await runCloudSync({ silent: false });
        if (report && report.pulledTransactions > 0) {
          toast.success(
            'Data diperbarui',
            `${report.pulledTransactions} transaksi baru masuk.`
          );
        }
      } else {
        await hydrate();
      }
    } catch {
      toast.info('Mode offline', 'Menampilkan data terbaru dari perangkat.');
    } finally {
      setRefreshing(false);
    }
  };

  const todayLabel = React.useMemo(() => formatTodaySubtitle(), []);

  const totalBalance = React.useMemo(
    () => computeTotalBalance(wallets),
    [wallets]
  );

  const cashflow = React.useMemo(
    () => computeMonthlyCashflow(transactions, selectedMonth),
    [transactions, selectedMonth]
  );

  const monthlyTransactions = React.useMemo(
    () => getTransactionsForMonth(transactions, selectedMonth),
    [transactions, selectedMonth]
  );

  const walletMap = React.useMemo(
    () => new Map(wallets.map((w) => [w.id, w])),
    [wallets]
  );
  const categoryMap = React.useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const groupedTransactions = React.useMemo(() => {
    const groups: { dateKey: string; label: string; items: Transaction[] }[] = [];
    const lookup = new Map<string, Transaction[]>();

    for (const tx of monthlyTransactions) {
      const key = toISODateKey(tx.date);
      const list = lookup.get(key) ?? [];
      list.push(tx);
      lookup.set(key, list);
    }

    for (const [dateKey, items] of lookup.entries()) {
      groups.push({
        dateKey,
        label: formatDayHeader(items[0].date),
        items,
      });
    }

    return groups;
  }, [monthlyTransactions]);

  const handleCloseTxSheet = () => {
    setConfirmDeleteOpen(false);
    setEditingCategory(false);
    setSelectedTx(null);
  };

  const handleSelectTx = (tx: Transaction) => {
    setConfirmDeleteOpen(false);
    setEditingCategory(false);
    setSelectedTx(tx);
  };

  const handleChangeTxCategory = async (categoryId: string) => {
    if (!selectedTx) return;
    await updateTransactionCategory(selectedTx.id, categoryId);
    setSelectedTx({ ...selectedTx, category_id: categoryId });
    setEditingCategory(false);
    const catName = categoryMap.get(categoryId)?.name ?? 'Kategori';
    toast.success('Kategori diperbarui', `Diubah ke ${catName}`);
  };

  const handleConfirmDelete = async () => {
    if (!selectedTx) return;
    await deleteTransaction(selectedTx.id);
    setConfirmDeleteOpen(false);
    setSelectedTx(null);
    toast.success('Transaksi dihapus', 'Saldo dompet telah dikembalikan.');
  };

  const selectedTxCategoryName = selectedTx?.category_id
    ? categoryMap.get(selectedTx.category_id)?.name
    : undefined;

  const canSendToPaddock = React.useMemo(() => {
    if (!selectedTx || selectedTx.type !== 'EXPENSE') return false;
    const catLower = (selectedTxCategoryName ?? '').toLowerCase();
    const noteLower = (selectedTx.note ?? '').toLowerCase();
    return (
      catLower === 'transport' ||
      /spbu|pertamina|shell|bensin|bbm|pertamax|pertalite|vivo|bp\b|fuel/.test(
        noteLower
      )
    );
  }, [selectedTx, selectedTxCategoryName]);

  const isSelectedTxSentToPaddock = selectedTx
    ? paddockSentSet.has(selectedTx.id)
    : false;

  const handleOpenInPaddock = async () => {
    if (!selectedTx || isSelectedTxSentToPaddock) return;
    const dateKey = toISODateKey(selectedTx.date);
    const url =
      `paddock://fuel/add?totalCost=${encodeURIComponent(String(Math.round(selectedTx.amount)))}` +
      `&fillDate=${encodeURIComponent(dateKey)}` +
      `&notes=${encodeURIComponent(selectedTx.note || 'Isi BBM')}`;
    try {
      await Linking.openURL(url);
      markSentToPaddock(selectedTx.id);
    } catch {
      toast.info(
        'Paddock tidak ditemukan',
        'Pastikan aplikasi Paddock sudah terpasang di perangkat ini.'
      );
    }
  };

  return (
    <View
      className="flex-1 bg-background"
      style={{ paddingTop: insets.top }}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 120 }}
        className="flex-1 px-4"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handlePullRefresh}
            tintColor={THEME.foreground}
            colors={[THEME.foreground]}
            progressBackgroundColor={THEME.card}
          />
        }
      >
        {/* Top Header */}
        <View className="flex-row items-center justify-between py-4">
          <View>
            <Text className="text-xl font-bold tracking-tight text-foreground">
              Kasa
            </Text>
            <Text className="text-xs text-muted-foreground">{todayLabel}</Text>
          </View>
          <View className="flex-row items-center gap-2">
            <TouchableOpacity
              activeOpacity={0.75}
              delayPressIn={0}
              onPress={() =>
                router.push({
                  pathname: '/modal/quick-entry',
                  params: { mode: 'smart' },
                })
              }
              className="flex-row items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5"
            >
              <Sparkles size={13} color={THEME.foreground} />
              <Text className="text-xs font-medium text-foreground">
                AI / Struk
              </Text>
            </TouchableOpacity>
            {!cloudUserEmail ? (
              <TouchableOpacity
                activeOpacity={0.75}
                delayPressIn={0}
                onPress={() =>
                  router.push({
                    pathname: '/auth',
                    params: { mode: 'signin', from: 'settings' },
                  })
                }
                accessibilityLabel="Masuk akun"
                className="h-9 w-9 items-center justify-center rounded-full border border-border bg-card"
              >
                <UserCircle2
                  size={17}
                  color={THEME.mutedForeground}
                  strokeWidth={1.8}
                />
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              activeOpacity={0.75}
              delayPressIn={0}
              onPress={() => router.push('/settings')}
              accessibilityLabel="Pengaturan"
              className="h-9 w-9 items-center justify-center rounded-full border border-border bg-card"
            >
              <Settings size={17} color={THEME.foreground} strokeWidth={1.8} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Total Balance Hero Card */}
        <Card className="overflow-hidden">
          <CardContent className="p-5">
            <View className="flex-row items-center justify-between">
              <Text className="text-xs font-medium text-muted-foreground">
                Total Saldo
              </Text>
              <TouchableOpacity
                activeOpacity={0.75}
                delayPressIn={0}
                onPress={toggleHideBalance}
                hitSlop={12}
                accessibilityLabel={
                  hideBalance ? 'Tampilkan saldo' : 'Sembunyikan saldo'
                }
                className="h-8 w-8 items-center justify-center rounded-full bg-secondary"
              >
                {hideBalance ? (
                  <EyeOff size={15} color={THEME.mutedForeground} />
                ) : (
                  <Eye size={15} color={THEME.foreground} />
                )}
              </TouchableOpacity>
            </View>

            <Text
              tabular
              className="mt-1 text-3xl font-bold tracking-tight text-foreground"
            >
              {formatIDR(totalBalance, { hidden: hideBalance })}
            </Text>

            {/* Compact Multi-Wallet Strip */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="mt-4 -mx-1"
              contentContainerStyle={{ gap: 8, paddingHorizontal: 4 }}
            >
              {wallets.map((w) => (
                <TouchableOpacity
                  key={w.id}
                  activeOpacity={0.75}
                  delayPressIn={0}
                  onPress={() => router.push('/(tabs)/wallets')}
                  className="rounded-lg border border-border bg-[#141416] px-3 py-2"
                >
                  <Text className="text-[11px] text-muted-foreground">
                    {w.name}
                  </Text>
                  <Text
                    tabular
                    className="mt-0.5 text-xs font-semibold text-foreground"
                  >
                    {formatIDR(w.balance, { hidden: hideBalance, compact: true })}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </CardContent>
        </Card>

        {/* Unified Monthly Cashflow Card */}
        <Card className="mt-3">
          <CardContent className="p-4">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <TouchableOpacity
                  activeOpacity={0.75}
                  delayPressIn={0}
                  onPress={() =>
                    setSelectedMonth(shiftMonthKey(selectedMonth, -1))
                  }
                  hitSlop={10}
                  className="h-7 w-7 items-center justify-center rounded-full border border-border bg-[#141416]"
                >
                  <ChevronLeft size={14} color={THEME.foreground} />
                </TouchableOpacity>
                <Text className="text-xs font-semibold text-foreground">
                  {formatMonthLabel(selectedMonth)}
                </Text>
                <TouchableOpacity
                  activeOpacity={0.75}
                  delayPressIn={0}
                  onPress={() =>
                    setSelectedMonth(shiftMonthKey(selectedMonth, 1))
                  }
                  hitSlop={10}
                  className="h-7 w-7 items-center justify-center rounded-full border border-border bg-[#141416]"
                >
                  <ChevronRight size={14} color={THEME.foreground} />
                </TouchableOpacity>
              </View>

              <Text
                tabular
                className={`text-xs font-semibold ${
                  cashflow.netCashflow >= 0 ? 'text-income' : 'text-expense'
                }`}
              >
                {hideBalance
                  ? 'Rp •••••'
                  : `Net ${formatIDR(cashflow.netCashflow, { showSign: true, compact: true })}`}
              </Text>
            </View>

            <Separator className="my-3" />

            <View className="flex-row items-center">
              <View className="flex-1 pr-3">
                <View className="flex-row items-center gap-1.5">
                  <ArrowDownLeft size={13} color={THEME.income} />
                  <Text className="text-xs text-muted-foreground">Masuk</Text>
                </View>
                <Text
                  tabular
                  numberOfLines={1}
                  className="mt-1 text-base font-semibold text-income"
                >
                  {formatIDR(cashflow.totalIncome, { hidden: hideBalance })}
                </Text>
              </View>

              <Separator orientation="vertical" className="h-9" />

              <View className="flex-1 pl-4">
                <View className="flex-row items-center gap-1.5">
                  <ArrowUpRight size={13} color={THEME.expense} />
                  <Text className="text-xs text-muted-foreground">Keluar</Text>
                </View>
                <Text
                  tabular
                  numberOfLines={1}
                  className="mt-1 text-base font-semibold text-expense"
                >
                  {formatIDR(cashflow.totalExpense, { hidden: hideBalance })}
                </Text>
              </View>
            </View>
          </CardContent>
        </Card>

        {/* Recent Transactions */}
        <View className="mt-5">
          <View className="mb-2 flex-row items-center justify-between">
            <Text className="text-sm font-semibold text-foreground">
              Riwayat Transaksi
            </Text>
            <Text tabular className="text-xs text-muted-foreground">
              {monthlyTransactions.length} transaksi
            </Text>
          </View>

          {groupedTransactions.length === 0 ? (
            <Card>
              <CardContent className="items-center py-9">
                <Text className="text-sm font-medium text-foreground">
                  Belum ada catatan bulan ini
                </Text>
                <Text className="mt-1 text-center text-xs text-muted-foreground">
                  Mulai catat pengeluaran atau pemasukan pertamamu.
                </Text>
                <Button
                  size="sm"
                  className="mt-4"
                  onPress={() => router.push('/modal/quick-entry')}
                >
                  <Text>Catat Transaksi</Text>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <View className="gap-3">
              {groupedTransactions.map((group) => (
                <Card key={group.dateKey}>
                  <CardContent className="px-4 py-2">
                    <Text className="py-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      {group.label}
                    </Text>
                    <Separator />
                    {group.items.map((tx, idx) => (
                      <React.Fragment key={tx.id}>
                        <TransactionRow
                          transaction={tx}
                          category={
                            tx.category_id
                              ? categoryMap.get(tx.category_id)
                              : undefined
                          }
                          wallet={walletMap.get(tx.wallet_id)}
                          toWallet={
                            tx.to_wallet_id
                              ? walletMap.get(tx.to_wallet_id)
                              : undefined
                          }
                          hideBalance={hideBalance}
                          sentToPaddock={paddockSentSet.has(tx.id)}
                          onPress={handleSelectTx}
                        />
                        {idx < group.items.length - 1 ? <Separator /> : null}
                      </React.Fragment>
                    ))}
                  </CardContent>
                </Card>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Transaction Detail Sheet */}
      <Sheet
        visible={Boolean(selectedTx)}
        onClose={handleCloseTxSheet}
        title="Detail Transaksi"
        subtitle={selectedTx ? formatShortDate(selectedTx.date) : undefined}
      >
        {selectedTx ? (
          <View className="gap-4">
            <View className="items-center rounded-xl border border-border bg-card py-5">
              <Badge
                variant={
                  selectedTx.type === 'INCOME'
                    ? 'income'
                    : selectedTx.type === 'EXPENSE'
                      ? 'expense'
                      : 'secondary'
                }
              >
                <Text>
                  {selectedTx.type === 'INCOME'
                    ? 'Pemasukan'
                    : selectedTx.type === 'EXPENSE'
                      ? 'Pengeluaran'
                      : 'Transfer'}
                </Text>
              </Badge>
              <Text
                tabular
                className="mt-2 text-2xl font-bold text-foreground"
              >
                {formatIDR(selectedTx.amount)}
              </Text>
            </View>

            <View className="gap-2.5 rounded-xl border border-border bg-card p-4">
              <View className="flex-row justify-between">
                <Text className="text-xs text-muted-foreground">Dompet</Text>
                <Text className="text-xs font-medium text-foreground">
                  {selectedTx.type === 'TRANSFER'
                    ? `${walletMap.get(selectedTx.wallet_id)?.name ?? '-'} → ${walletMap.get(selectedTx.to_wallet_id ?? '')?.name ?? '-'}`
                    : (walletMap.get(selectedTx.wallet_id)?.name ?? '-')}
                </Text>
              </View>
              {selectedTx.type !== 'TRANSFER' ? (
                <View>
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs text-muted-foreground">Kategori</Text>
                    <Pressable
                      onPress={() => setEditingCategory((v) => !v)}
                      hitSlop={8}
                      className="flex-row items-center gap-1.5"
                    >
                      <Text className="text-xs font-medium text-foreground">
                        {selectedTx.category_id
                          ? (categoryMap.get(selectedTx.category_id)?.name ?? '-')
                          : 'Lainnya'}
                      </Text>
                      <Pencil size={11} color={THEME.mutedForeground} />
                    </Pressable>
                  </View>
                  {editingCategory ? (
                    <View className="mt-2.5 flex-row flex-wrap gap-1.5">
                      {categories
                        .filter((c) => c.type === selectedTx.type)
                        .map((c) => {
                          const active = selectedTx.category_id === c.id;
                          return (
                            <Pressable
                              key={c.id}
                              onPress={() => handleChangeTxCategory(c.id)}
                              className={`rounded-full border px-2.5 py-1 ${
                                active
                                  ? 'border-primary bg-primary'
                                  : 'border-border bg-secondary/70'
                              }`}
                            >
                              <Text
                                className={`text-[11px] font-medium ${
                                  active
                                    ? 'text-primary-foreground'
                                    : 'text-foreground'
                                }`}
                              >
                                {c.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                    </View>
                  ) : null}
                </View>
              ) : null}
              <View className="flex-row justify-between">
                <Text className="text-xs text-muted-foreground">Catatan</Text>
                <Text className="max-w-[65%] text-right text-xs font-medium text-foreground">
                  {selectedTx.note || '—'}
                </Text>
              </View>
              {selectedTx.source !== 'APP' ? (
                <View className="flex-row justify-between">
                  <Text className="text-xs text-muted-foreground">Sumber</Text>
                  <Text className="text-xs font-medium text-foreground">
                    {selectedTx.source}
                  </Text>
                </View>
              ) : null}
            </View>

            {canSendToPaddock ? (
              <Button
                variant="secondary"
                disabled={isSelectedTxSentToPaddock}
                onPress={handleOpenInPaddock}
              >
                <View className="flex-row items-center gap-2">
                  {isSelectedTxSentToPaddock ? (
                    <CheckCircle2 size={15} color={THEME.income} />
                  ) : (
                    <Fuel size={15} color={THEME.foreground} />
                  )}
                  <Text className="text-sm font-semibold text-foreground">
                    {isSelectedTxSentToPaddock
                      ? 'Sudah Dikirim ke Paddock'
                      : 'Catat BBM ke Paddock'}
                  </Text>
                </View>
              </Button>
            ) : null}

            {confirmDeleteOpen ? (
              <View className="rounded-xl border border-expense/35 bg-expense/10 p-4">
                <View className="flex-row items-start gap-3">
                  <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-full border border-expense/30 bg-expense/15">
                    <AlertTriangle size={15} color={THEME.expense} strokeWidth={2} />
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-semibold text-foreground">
                      Hapus transaksi ini?
                    </Text>
                    <Text className="mt-0.5 text-xs leading-5 text-muted-foreground">
                      Saldo dompet terkait akan otomatis dikembalikan seperti semula.
                    </Text>
                  </View>
                </View>
                <View className="mt-4 flex-row gap-2.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="flex-1"
                    onPress={() => setConfirmDeleteOpen(false)}
                  >
                    <Text>Batal</Text>
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    className="flex-1"
                    onPress={handleConfirmDelete}
                  >
                    <Text>Ya, Hapus</Text>
                  </Button>
                </View>
              </View>
            ) : (
              <Button
                variant="destructive"
                onPress={() => setConfirmDeleteOpen(true)}
              >
                <View className="flex-row items-center gap-2">
                  <Trash2 size={15} color={THEME.expense} />
                  <Text className="text-sm font-semibold text-expense">
                    Hapus Transaksi
                  </Text>
                </View>
              </Button>
            )}
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
