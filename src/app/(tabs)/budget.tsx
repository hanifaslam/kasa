import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Plus,
  Trash2,
  PiggyBank,
  Bell,
  CheckCircle2,
  Circle,
  AlertTriangle,
} from 'lucide-react-native';
import type { DebtBillType, SavingGoal } from '@/db/schema';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { computeBudgetStatuses } from '@/lib/finance';
import {
  formatDateOnly,
  formatIDR,
  formatMonthLabel,
  parseNumberInput,
} from '@/lib/format';
import { THEME } from '@/lib/theme';
import {
  cancelBillReminder,
  scheduleBillReminder,
} from '@/services/notifications';
import { Text } from '@/components/ui/text';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CurrencyInput, Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Sheet } from '@/components/ui/sheet';
import { Dialog } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast';
import { CategoryIcon } from '@/components/ui/category-icon';

const DEBT_BILL_TYPES: { value: DebtBillType; label: string }[] = [
  { value: 'DEBT', label: 'Utang' },
  { value: 'RECEIVABLE', label: 'Piutang' },
  { value: 'BILL', label: 'Tagihan Rutin' },
];

export default function BudgetScreen() {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = React.useState('budget');

  const budgets = useFinanceStore((s) => s.budgets);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const savingGoals = useFinanceStore((s) => s.savingGoals);
  const contributions = useFinanceStore((s) => s.contributions);
  const debtsAndBills = useFinanceStore((s) => s.debtsAndBills);

  const upsertBudget = useFinanceStore((s) => s.upsertBudget);
  const deleteBudget = useFinanceStore((s) => s.deleteBudget);
  const addSavingGoal = useFinanceStore((s) => s.addSavingGoal);
  const contributeSavingGoal = useFinanceStore((s) => s.contributeSavingGoal);
  const deleteSavingGoal = useFinanceStore((s) => s.deleteSavingGoal);
  const addDebtOrBill = useFinanceStore((s) => s.addDebtOrBill);
  const toggleDebtOrBillStatus = useFinanceStore(
    (s) => s.toggleDebtOrBillStatus
  );
  const deleteDebtOrBill = useFinanceStore((s) => s.deleteDebtOrBill);

  const selectedMonth = usePreferencesStore((s) => s.selectedMonth);
  const hideBalance = usePreferencesStore((s) => s.hideBalance);

  // Budget Form Sheet
  const [budgetSheetOpen, setBudgetSheetOpen] = React.useState(false);
  const [budgetCatId, setBudgetCatId] = React.useState('');
  const [budgetLimit, setBudgetLimit] = React.useState('');

  // Saving Goal Form Sheet
  const [goalSheetOpen, setGoalSheetOpen] = React.useState(false);
  const [goalName, setGoalName] = React.useState('');
  const [goalTarget, setGoalTarget] = React.useState('');
  const [goalDeadline, setGoalDeadline] = React.useState('');

  // Saving Goal Deposit Sheet
  const [depositGoal, setDepositGoal] = React.useState<SavingGoal | null>(null);
  const [depositAmount, setDepositAmount] = React.useState('');
  const [depositNote, setDepositNote] = React.useState('');

  // Debt / Bill Form Sheet
  const [billSheetOpen, setBillSheetOpen] = React.useState(false);
  const [billType, setBillType] = React.useState<DebtBillType>('BILL');
  const [billTitle, setBillTitle] = React.useState('');
  const [billAmount, setBillAmount] = React.useState('');
  const [billDueDate, setBillDueDate] = React.useState('');
  const [billFilter, setBillFilter] = React.useState<'ALL' | DebtBillType>('ALL');

  // Unified dark confirmation dialog for deletes
  const [pendingDelete, setPendingDelete] = React.useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const expenseCategories = React.useMemo(
    () => categories.filter((c) => c.type === 'EXPENSE'),
    [categories]
  );

  const budgetStatuses = React.useMemo(
    () =>
      computeBudgetStatuses(budgets, transactions, categories, selectedMonth),
    [budgets, transactions, categories, selectedMonth]
  );

  const totalBudgetLimit = budgetStatuses.reduce(
    (s, b) => s + b.budget.limit_amount,
    0
  );
  const totalBudgetSpent = budgetStatuses.reduce((s, b) => s + b.spent, 0);

  const filteredDebts = React.useMemo(() => {
    const items =
      billFilter === 'ALL'
        ? debtsAndBills
        : debtsAndBills.filter((d) => d.type === billFilter);
    return [...items].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'UNPAID' ? -1 : 1;
      return (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999');
    });
  }, [debtsAndBills, billFilter]);

  const openBudgetForm = (prefillCatId?: string, prefillLimit?: number) => {
    setBudgetCatId(prefillCatId ?? expenseCategories[0]?.id ?? '');
    setBudgetLimit(prefillLimit ? String(Math.round(prefillLimit)) : '');
    setBudgetSheetOpen(true);
  };

  const handleSaveBudget = async () => {
    const limit = parseNumberInput(budgetLimit);
    if (!budgetCatId || limit <= 0) {
      toast.info('Input belum lengkap', 'Pilih kategori dan masukkan limit > Rp0.');
      return;
    }
    await upsertBudget({
      category_id: budgetCatId,
      limit_amount: limit,
      month: selectedMonth,
    });
    setBudgetSheetOpen(false);
    toast.success('Limit budget tersimpan', formatIDR(limit));
  };

  const handleSaveGoal = async () => {
    const target = parseNumberInput(goalTarget);
    if (!goalName.trim() || target <= 0) {
      toast.info('Input belum lengkap', 'Isi nama target dan nominal target.');
      return;
    }
    const createdName = goalName.trim();
    await addSavingGoal({
      name: createdName,
      target_amount: target,
      deadline: goalDeadline.trim() || null,
    });
    setGoalName('');
    setGoalTarget('');
    setGoalDeadline('');
    setGoalSheetOpen(false);
    toast.success('Target tabungan dibuat', `${createdName} • ${formatIDR(target)}`);
  };

  const handleContributeGoal = async () => {
    if (!depositGoal) return;
    const amt = parseNumberInput(depositAmount);
    if (amt <= 0) {
      toast.info('Nominal kosong', 'Masukkan nominal setoran lebih dari Rp0.');
      return;
    }
    const goalTitle = depositGoal.name;
    await contributeSavingGoal({
      goal_id: depositGoal.id,
      amount: amt,
      note: depositNote,
    });
    setDepositAmount('');
    setDepositNote('');
    setDepositGoal(null);
    toast.success('Setoran tercatat', `+${formatIDR(amt)} ke ${goalTitle}`);
  };

  const handleSaveDebtOrBill = async () => {
    const amt = parseNumberInput(billAmount);
    if (!billTitle.trim() || amt <= 0) {
      toast.info('Input belum lengkap', 'Isi nama dan nominal terlebih dahulu.');
      return;
    }
    let notificationId: string | null = null;
    if (billType === 'BILL' && billDueDate.trim()) {
      notificationId = await scheduleBillReminder({
        title: billTitle.trim(),
        amount: amt,
        dueDateISO: billDueDate.trim(),
      });
    }
    const savedTitle = billTitle.trim();
    await addDebtOrBill({
      type: billType,
      title: savedTitle,
      amount: amt,
      due_date: billDueDate.trim() || null,
      notification_id: notificationId,
    });
    setBillTitle('');
    setBillAmount('');
    setBillDueDate('');
    setBillSheetOpen(false);
    toast.success('Catatan tersimpan', `${savedTitle} • ${formatIDR(amt)}`);
  };

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 120 }}
        className="flex-1 px-4"
      >
        {/* Header */}
        <View className="flex-row items-center justify-between py-4">
          <View>
            <Text className="text-xl font-bold text-foreground">
              Budget & Target
            </Text>
            <Text className="text-xs text-muted-foreground">
              {formatMonthLabel(selectedMonth)}
            </Text>
          </View>
          <Button
            size="sm"
            onPress={() => {
              if (activeTab === 'budget') openBudgetForm();
              else if (activeTab === 'goals') setGoalSheetOpen(true);
              else setBillSheetOpen(true);
            }}
          >
            <View className="flex-row items-center gap-1">
              <Plus size={14} color={THEME.primaryForeground} strokeWidth={2.5} />
              <Text className="text-xs font-semibold text-primary-foreground">
                Tambah
              </Text>
            </View>
          </Button>
        </View>

        {/* RNR Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="budget">
              <Text>Budget</Text>
            </TabsTrigger>
            <TabsTrigger value="goals">
              <Text>Target</Text>
            </TabsTrigger>
            <TabsTrigger value="bills">
              <Text>Utang & Tagihan</Text>
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Monthly Category Budgets (Phase 1) */}
          <TabsContent value="budget" className="gap-3">
            {budgetStatuses.length > 0 ? (
              <Card>
                <CardContent className="p-4">
                  <View className="flex-row items-baseline justify-between">
                    <Text className="text-xs text-muted-foreground">
                      Total Terpakai Bulan Ini
                    </Text>
                    <Text tabular className="text-xs text-muted-foreground">
                      Limit {formatIDR(totalBudgetLimit, { hidden: hideBalance })}
                    </Text>
                  </View>
                  <Text
                    tabular
                    className="mt-1 text-2xl font-bold text-foreground"
                  >
                    {formatIDR(totalBudgetSpent, { hidden: hideBalance })}
                  </Text>
                  <Progress
                    className="mt-3"
                    value={
                      totalBudgetLimit > 0
                        ? (totalBudgetSpent / totalBudgetLimit) * 100
                        : 0
                    }
                    tone={
                      totalBudgetLimit > 0 &&
                      totalBudgetSpent / totalBudgetLimit >= 1
                        ? 'exceeded'
                        : totalBudgetLimit > 0 &&
                            totalBudgetSpent / totalBudgetLimit >= 0.8
                          ? 'warning'
                          : 'default'
                    }
                  />
                </CardContent>
              </Card>
            ) : null}

            {budgetStatuses.length === 0 ? (
              <Card>
                <CardContent className="items-center py-10">
                  <Text className="text-sm font-medium text-foreground">
                    Belum ada limit budget bulan ini
                  </Text>
                  <Text className="mt-1 text-center text-xs text-muted-foreground">
                    Atur limit pengeluaran per kategori agar Kasa mengingatkan saat melewati 80% dan 100%.
                  </Text>
                  <Button
                    size="sm"
                    className="mt-4"
                    onPress={() => openBudgetForm()}
                  >
                    <Text>Set Limit Kategori</Text>
                  </Button>
                </CardContent>
              </Card>
            ) : (
              budgetStatuses.map((item) => (
                <Card key={item.budget.id}>
                  <Pressable
                    onPress={() =>
                      openBudgetForm(
                        item.budget.category_id,
                        item.budget.limit_amount
                      )
                    }
                    className="p-4"
                  >
                    <View className="flex-row items-center justify-between">
                      <View className="flex-row items-center gap-2.5">
                        <View className="h-9 w-9 items-center justify-center rounded-xl border border-border bg-[#141416]">
                          <CategoryIcon
                            name={item.category?.icon}
                            size={16}
                            color={THEME.foreground}
                          />
                        </View>
                        <View>
                          <View className="flex-row items-center gap-2">
                            <Text className="text-sm font-semibold text-foreground">
                              {item.category?.name ?? 'Kategori'}
                            </Text>
                            {item.tone === 'exceeded' ? (
                              <Badge variant="expense">
                                <View className="flex-row items-center gap-1">
                                  <AlertTriangle size={10} color={THEME.expense} />
                                  <Text>Melebihi</Text>
                                </View>
                              </Badge>
                            ) : item.tone === 'warning' ? (
                              <Badge variant="warning">
                                <Text>Hampir Habis</Text>
                              </Badge>
                            ) : null}
                          </View>
                          <Text tabular className="mt-0.5 text-xs text-muted-foreground">
                            {item.remaining >= 0
                              ? `Sisa ${formatIDR(item.remaining, { hidden: hideBalance })}`
                              : `Lewat ${formatIDR(Math.abs(item.remaining), { hidden: hideBalance })}`}
                          </Text>
                        </View>
                      </View>

                      <Pressable
                        onPress={() =>
                          setPendingDelete({
                            title: 'Hapus limit budget?',
                            description: `Limit untuk ${item.category?.name ?? 'kategori ini'} akan dihapus.`,
                            onConfirm: async () => {
                              await deleteBudget(item.budget.id);
                              toast.success('Limit budget dihapus');
                            },
                          })
                        }
                        hitSlop={10}
                      >
                        <Trash2 size={14} color={THEME.mutedForeground} />
                      </Pressable>
                    </View>

                    <Progress
                      className="mt-3"
                      value={item.percentage}
                      max={100}
                      tone={item.tone}
                    />

                    <View className="mt-2 flex-row items-center justify-between">
                      <Text tabular className="text-xs text-foreground">
                        {formatIDR(item.spent, { hidden: hideBalance })} /{' '}
                        {formatIDR(item.budget.limit_amount, {
                          hidden: hideBalance,
                        })}
                      </Text>
                      <Text
                        tabular
                        className={`text-xs font-semibold ${
                          item.tone === 'exceeded'
                            ? 'text-expense'
                            : item.tone === 'warning'
                              ? 'text-warning'
                              : 'text-muted-foreground'
                        }`}
                      >
                        {item.percentage.toFixed(0)}%
                      </Text>
                    </View>
                  </Pressable>
                </Card>
              ))
            )}
          </TabsContent>

          {/* TAB 2: Saving Goals / Dana Darurat (Phase 2) */}
          <TabsContent value="goals" className="gap-3">
            {savingGoals.length === 0 ? (
              <Card>
                <CardContent className="items-center py-10">
                  <PiggyBank size={28} color={THEME.mutedForeground} strokeWidth={1.5} />
                  <Text className="mt-2 text-sm font-medium text-foreground">
                    Belum ada target tabungan
                  </Text>
                  <Text className="mt-1 text-center text-xs text-muted-foreground">
                    Buat pos Dana Darurat, Gadget, atau Liburan lengkap dengan progres dan riwayat setoran.
                  </Text>
                  <Button
                    size="sm"
                    className="mt-4"
                    onPress={() => setGoalSheetOpen(true)}
                  >
                    <Text>Buat Target Baru</Text>
                  </Button>
                </CardContent>
              </Card>
            ) : (
              savingGoals.map((goal) => {
                const pct =
                  goal.target_amount > 0
                    ? (goal.current_amount / goal.target_amount) * 100
                    : 0;
                const goalHistory = contributions.filter(
                  (c) => c.goal_id === goal.id
                );
                return (
                  <Card key={goal.id}>
                    <CardContent className="p-4">
                      <View className="flex-row items-start justify-between">
                        <View className="flex-1 pr-2">
                          <Text className="text-base font-semibold text-foreground">
                            {goal.name}
                          </Text>
                          {goal.deadline ? (
                            <Text className="mt-0.5 text-xs text-muted-foreground">
                              Target: {goal.deadline}
                            </Text>
                          ) : null}
                        </View>
                        <View className="flex-row items-center gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onPress={() => setDepositGoal(goal)}
                          >
                            <Text>+ Setor</Text>
                          </Button>
                          <Pressable
                            onPress={() =>
                              setPendingDelete({
                                title: 'Hapus target tabungan?',
                                description: `Target "${goal.name}" beserta riwayat setorannya akan dihapus.`,
                                onConfirm: async () => {
                                  await deleteSavingGoal(goal.id);
                                  toast.success('Target tabungan dihapus');
                                },
                              })
                            }
                            hitSlop={10}
                          >
                            <Trash2 size={14} color={THEME.mutedForeground} />
                          </Pressable>
                        </View>
                      </View>

                      <Progress
                        className="mt-3"
                        value={pct}
                        max={100}
                        tone={pct >= 100 ? 'income' : 'default'}
                      />

                      <View className="mt-2 flex-row items-center justify-between">
                        <Text tabular className="text-xs font-medium text-foreground">
                          {formatIDR(goal.current_amount, { hidden: hideBalance })}{' '}
                          <Text className="text-xs text-muted-foreground">
                            / {formatIDR(goal.target_amount, { hidden: hideBalance })}
                          </Text>
                        </Text>
                        <Text tabular className="text-xs font-semibold text-income">
                          {Math.min(pct, 999).toFixed(0)}%
                        </Text>
                      </View>

                      {goalHistory.length > 0 ? (
                        <View className="mt-3 pt-2">
                          <Separator className="mb-2" />
                          <Text className="mb-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                            Riwayat Setoran Terakhir
                          </Text>
                          {goalHistory.slice(0, 3).map((c) => (
                            <View
                              key={c.id}
                              className="flex-row items-center justify-between py-1"
                            >
                              <Text className="text-xs text-muted-foreground">
                                {formatDateOnly(c.date)}
                                {c.note ? ` • ${c.note}` : ''}
                              </Text>
                              <Text tabular className="text-xs font-medium text-income">
                                +{formatIDR(c.amount, { hidden: hideBalance })}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>

          {/* TAB 3: Debts, Receivables & Recurring Bills (Phase 2) */}
          <TabsContent value="bills" className="gap-3">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {(
                [
                  { value: 'ALL', label: 'Semua' },
                  ...DEBT_BILL_TYPES,
                ] as const
              ).map((f) => {
                const active = billFilter === f.value;
                return (
                  <Pressable
                    key={f.value}
                    onPress={() => setBillFilter(f.value)}
                    className={`rounded-full border px-3 py-1.5 ${
                      active
                        ? 'border-primary bg-primary'
                        : 'border-border bg-card'
                    }`}
                  >
                    <Text
                      className={`text-xs font-medium ${
                        active ? 'text-primary-foreground' : 'text-foreground'
                      }`}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {filteredDebts.length === 0 ? (
              <Card>
                <CardContent className="items-center py-10">
                  <Bell size={26} color={THEME.mutedForeground} strokeWidth={1.5} />
                  <Text className="mt-2 text-sm font-medium text-foreground">
                    Belum ada catatan utang atau tagihan
                  </Text>
                  <Text className="mt-1 text-center text-xs text-muted-foreground">
                    Catat utang, piutang, dan tagihan rutin dengan pengingat notifikasi lokal.
                  </Text>
                  <Button
                    size="sm"
                    className="mt-4"
                    onPress={() => setBillSheetOpen(true)}
                  >
                    <Text>Tambah Catatan</Text>
                  </Button>
                </CardContent>
              </Card>
            ) : (
              filteredDebts.map((item) => {
                const isPaid = item.status === 'PAID';
                const typeLabel =
                  item.type === 'DEBT'
                    ? 'Utang'
                    : item.type === 'RECEIVABLE'
                      ? 'Piutang'
                      : 'Tagihan';
                return (
                  <Card key={item.id} className={isPaid ? 'opacity-60' : undefined}>
                    <CardContent className="flex-row items-center justify-between p-4">
                      <Pressable
                        onPress={async () => {
                          const next = await toggleDebtOrBillStatus(item.id);
                          if (next === 'PAID' && item.notification_id) {
                            await cancelBillReminder(item.notification_id);
                          }
                        }}
                        className="flex-1 flex-row items-center gap-3 pr-3"
                      >
                        {isPaid ? (
                          <CheckCircle2 size={20} color={THEME.income} />
                        ) : (
                          <Circle size={20} color={THEME.mutedForeground} />
                        )}
                        <View className="flex-1">
                          <View className="flex-row items-center gap-2">
                            <Text
                              className={`text-sm font-semibold ${
                                isPaid
                                  ? 'line-through text-muted-foreground'
                                  : 'text-foreground'
                              }`}
                            >
                              {item.title}
                            </Text>
                            <Badge
                              variant={
                                item.type === 'RECEIVABLE'
                                  ? 'income'
                                  : item.type === 'DEBT'
                                    ? 'expense'
                                    : 'secondary'
                              }
                            >
                              <Text>{typeLabel}</Text>
                            </Badge>
                          </View>
                          <Text className="mt-0.5 text-xs text-muted-foreground">
                            {item.due_date
                              ? `Jatuh tempo: ${item.due_date}`
                              : 'Tanpa tanggal jatuh tempo'}{' '}
                            • {isPaid ? 'LUNAS' : 'BELUM LUNAS'}
                          </Text>
                        </View>
                      </Pressable>

                      <View className="items-end gap-1">
                        <Text
                          tabular
                          className="text-sm font-bold text-foreground"
                        >
                          {formatIDR(item.amount, { hidden: hideBalance })}
                        </Text>
                        <Pressable
                          onPress={() =>
                            setPendingDelete({
                              title: 'Hapus catatan ini?',
                              description: `"${item.title}" akan dihapus dari daftar.`,
                              onConfirm: async () => {
                                await cancelBillReminder(item.notification_id);
                                await deleteDebtOrBill(item.id);
                                toast.success('Catatan dihapus');
                              },
                            })
                          }
                          hitSlop={10}
                        >
                          <Trash2 size={13} color={THEME.mutedForeground} />
                        </Pressable>
                      </View>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>
        </Tabs>
      </ScrollView>

      {/* Budget Form Sheet */}
      <Sheet
        visible={budgetSheetOpen}
        onClose={() => setBudgetSheetOpen(false)}
        title="Atur Limit Budget"
        subtitle={`Limit pengeluaran untuk ${formatMonthLabel(selectedMonth)}`}
      >
        <View className="gap-4">
          <View>
            <Text className="mb-1.5 text-xs text-muted-foreground">
              Pilih Kategori Pengeluaran
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {expenseCategories.map((c) => {
                const active = budgetCatId === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setBudgetCatId(c.id)}
                    className={`flex-row items-center gap-1.5 rounded-lg border px-3 py-2 ${
                      active
                        ? 'border-primary bg-primary'
                        : 'border-border bg-card'
                    }`}
                  >
                    <CategoryIcon
                      name={c.icon}
                      size={14}
                      color={active ? THEME.primaryForeground : THEME.foreground}
                    />
                    <Text
                      className={`text-xs font-medium ${
                        active ? 'text-primary-foreground' : 'text-foreground'
                      }`}
                    >
                      {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <CurrencyInput
            label="Limit Bulanan"
            value={budgetLimit}
            onChangeValue={setBudgetLimit}
            placeholder="1.500.000"
          />

          <Button onPress={handleSaveBudget}>
            <Text>Simpan Limit</Text>
          </Button>
        </View>
      </Sheet>

      {/* New Saving Goal Sheet */}
      <Sheet
        visible={goalSheetOpen}
        onClose={() => setGoalSheetOpen(false)}
        title="Target Tabungan Baru"
        subtitle="Pisahkan pos dana darurat atau tujuan finansial Anda"
      >
        <View className="gap-4">
          <Input
            label="Nama Target"
            value={goalName}
            onChangeText={setGoalName}
            placeholder="Mis. Dana Darurat 6 Bulan"
          />
          <CurrencyInput
            label="Target Nominal"
            value={goalTarget}
            onChangeValue={setGoalTarget}
            placeholder="15.000.000"
          />
          <Input
            label="Deadline Opsional (YYYY-MM-DD)"
            value={goalDeadline}
            onChangeText={setGoalDeadline}
            placeholder="2026-12-31"
          />
          <Button onPress={handleSaveGoal}>
            <Text>Buat Target</Text>
          </Button>
        </View>
      </Sheet>

      {/* Deposit to Saving Goal Sheet */}
      <Sheet
        visible={Boolean(depositGoal)}
        onClose={() => setDepositGoal(null)}
        title={depositGoal ? `Setor ke ${depositGoal.name}` : 'Setor Tabungan'}
      >
        <View className="gap-4">
          <CurrencyInput
            label="Nominal Setoran"
            value={depositAmount}
            onChangeValue={setDepositAmount}
            placeholder="500.000"
          />
          <Input
            label="Catatan (Opsional)"
            value={depositNote}
            onChangeText={setDepositNote}
            placeholder="Sisihan gaji bulan ini"
          />
          <Button onPress={handleContributeGoal}>
            <Text>Catat Setoran</Text>
          </Button>
        </View>
      </Sheet>

      {/* New Debt / Receivable / Bill Sheet */}
      <Sheet
        visible={billSheetOpen}
        onClose={() => setBillSheetOpen(false)}
        title="Tambah Utang / Tagihan"
        subtitle="Tagihan rutin otomatis menjadwalkan pengingat lokal"
      >
        <View className="gap-4">
          <View className="flex-row gap-2">
            {DEBT_BILL_TYPES.map((t) => {
              const active = billType === t.value;
              return (
                <Pressable
                  key={t.value}
                  onPress={() => setBillType(t.value)}
                  className={`flex-1 items-center rounded-md border py-2.5 ${
                    active
                      ? 'border-primary bg-primary'
                      : 'border-border bg-card'
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      active ? 'text-primary-foreground' : 'text-foreground'
                    }`}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Input
            label={
              billType === 'BILL' ? 'Nama Tagihan' : 'Nama Orang / Keterangan'
            }
            value={billTitle}
            onChangeText={setBillTitle}
            placeholder={
              billType === 'BILL'
                ? 'Mis. WiFi Biznet / Listrik PLN'
                : 'Mis. Budi - Patungan makan'
            }
          />

          <CurrencyInput
            label="Nominal"
            value={billAmount}
            onChangeValue={setBillAmount}
            placeholder="350.000"
          />

          <Input
            label="Tanggal Jatuh Tempo (YYYY-MM-DD, Opsional)"
            value={billDueDate}
            onChangeText={setBillDueDate}
            placeholder="2026-12-05"
          />

          <Button onPress={handleSaveDebtOrBill}>
            <Text>Simpan Catatan</Text>
          </Button>
        </View>
      </Sheet>

      {/* Dark Monochrome Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        tone="destructive"
        title={pendingDelete?.title ?? ''}
        description={pendingDelete?.description}
        footer={
          <>
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onPress={() => setPendingDelete(null)}
            >
              <Text>Batal</Text>
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="flex-1"
              onPress={async () => {
                const action = pendingDelete?.onConfirm;
                setPendingDelete(null);
                if (action) await action();
              }}
            >
              <Text>Hapus</Text>
            </Button>
          </>
        }
      />
    </View>
  );
}
