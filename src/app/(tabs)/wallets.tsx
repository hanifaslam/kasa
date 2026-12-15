import * as React from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Plus,
  Wallet as WalletIcon,
  Building2,
  Smartphone,
  Pencil,
  Trash2,
  AlertTriangle,
} from 'lucide-react-native';
import type { Wallet, WalletType } from '@/db/schema';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { runCloudSync } from '@/services/autoSync';
import { computeTotalBalance } from '@/lib/finance';
import { formatIDR, parseNumberInput } from '@/lib/format';
import { THEME } from '@/lib/theme';
import { Text } from '@/components/ui/text';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CurrencyInput, Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Sheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { TransactionRow } from '@/components/finance/transaction-row';

const WALLET_TYPES: { value: WalletType; label: string }[] = [
  { value: 'CASH', label: 'Tunai' },
  { value: 'BANK', label: 'Bank' },
  { value: 'EWALLET', label: 'E-Wallet' },
];

const WALLET_TYPE_LABEL: Record<WalletType, string> = {
  CASH: 'Tunai',
  BANK: 'Bank',
  EWALLET: 'E-Wallet',
};

function WalletTypeIcon({ type }: { type: WalletType }) {
  if (type === 'BANK') {
    return <Building2 size={18} color={THEME.foreground} strokeWidth={1.8} />;
  }
  if (type === 'EWALLET') {
    return <Smartphone size={18} color={THEME.foreground} strokeWidth={1.8} />;
  }
  return <WalletIcon size={18} color={THEME.foreground} strokeWidth={1.8} />;
}

export default function WalletsScreen() {
  const insets = useSafeAreaInsets();
  const wallets = useFinanceStore((s) => s.wallets);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const addWallet = useFinanceStore((s) => s.addWallet);
  const updateWallet = useFinanceStore((s) => s.updateWallet);
  const deleteWallet = useFinanceStore((s) => s.deleteWallet);
  const hydrate = useFinanceStore((s) => s.hydrate);
  const hideBalance = usePreferencesStore((s) => s.hideBalance);
  const cloudUserEmail = usePreferencesStore((s) => s.cloudUserEmail);

  const [refreshing, setRefreshing] = React.useState(false);
  const [formVisible, setFormVisible] = React.useState(false);
  const [editingWallet, setEditingWallet] = React.useState<Wallet | null>(null);
  const [name, setName] = React.useState('');
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [type, setType] = React.useState<WalletType>('BANK');
  const [balanceInput, setBalanceInput] = React.useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);

  const [selectedWallet, setSelectedWallet] = React.useState<Wallet | null>(null);

  const totalBalance = React.useMemo(
    () => computeTotalBalance(wallets),
    [wallets]
  );

  const walletMap = React.useMemo(
    () => new Map(wallets.map((w) => [w.id, w])),
    [wallets]
  );
  const categoryMap = React.useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const selectedWalletTransactions = React.useMemo(() => {
    if (!selectedWallet) return [];
    return transactions.filter(
      (tx) =>
        tx.wallet_id === selectedWallet.id ||
        tx.to_wallet_id === selectedWallet.id
    );
  }, [selectedWallet, transactions]);

  const openCreate = () => {
    setConfirmDeleteOpen(false);
    setEditingWallet(null);
    setName('');
    setNameError(null);
    setType('BANK');
    setBalanceInput('');
    setFormVisible(true);
  };

  const openEdit = (w: Wallet) => {
    setConfirmDeleteOpen(false);
    setSelectedWallet(null);
    setEditingWallet(w);
    setName(w.name);
    setNameError(null);
    setType(w.type);
    setBalanceInput(w.balance > 0 ? String(Math.round(w.balance)) : '');
    setFormVisible(true);
  };

  const handleCloseForm = () => {
    setConfirmDeleteOpen(false);
    setFormVisible(false);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setNameError('Nama dompet wajib diisi.');
      return;
    }
    const balance = parseNumberInput(balanceInput);
    if (editingWallet) {
      await updateWallet(editingWallet.id, { name, type, balance });
    } else {
      await addWallet({ name, type, balance });
    }
    setFormVisible(false);
  };

  const handleConfirmDelete = async () => {
    if (!editingWallet) return;
    const ok = await deleteWallet(editingWallet.id);
    setConfirmDeleteOpen(false);
    if (!ok) {
      toast.error(
        'Dompet tidak bisa dihapus',
        'Masih ada mutasi terkait atau merupakan satu-satunya dompet aktif.'
      );
      return;
    }
    setFormVisible(false);
    setSelectedWallet(null);
    toast.success('Dompet dihapus', `"${editingWallet.name}" berhasil dihapus.`);
  };

  const handlePullRefresh = async () => {
    setRefreshing(true);
    try {
      if (cloudUserEmail) {
        await runCloudSync({ silent: true });
      } else {
        await hydrate();
      }
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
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
        {/* Header */}
        <View className="flex-row items-center justify-between py-4">
          <View>
            <Text className="text-xl font-bold text-foreground">Dompet</Text>
            <Text className="text-xs text-muted-foreground">
              {wallets.length} dompet aktif
            </Text>
          </View>
          <Button size="sm" onPress={openCreate}>
            <View className="flex-row items-center gap-1">
              <Plus size={14} color={THEME.primaryForeground} strokeWidth={2.5} />
              <Text className="text-xs font-semibold text-primary-foreground">
                Tambah
              </Text>
            </View>
          </Button>
        </View>

        {/* Total Card */}
        <Card className="mb-4">
          <CardContent className="p-4">
            <Text className="text-xs text-muted-foreground">Total Saldo</Text>
            <Text tabular className="mt-1 text-2xl font-bold text-foreground">
              {formatIDR(totalBalance, { hidden: hideBalance })}
            </Text>
          </CardContent>
        </Card>

        {/* Wallet List */}
        <View className="gap-2.5">
          {wallets.map((w) => {
            const txCount = transactions.filter(
              (t) => t.wallet_id === w.id || t.to_wallet_id === w.id
            ).length;
            return (
              <Card key={w.id}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  delayPressIn={0}
                  onPress={() => setSelectedWallet(w)}
                  className="flex-row items-center justify-between p-4"
                >
                  <View className="flex-1 flex-row items-center gap-3 pr-2">
                    <View className="h-10 w-10 items-center justify-center rounded-xl border border-border bg-[#141416]">
                      <WalletTypeIcon type={w.type} />
                    </View>
                    <View className="flex-1">
                      <Text
                        numberOfLines={1}
                        className="text-sm font-semibold text-foreground"
                      >
                        {w.name}
                      </Text>
                      <Text className="mt-0.5 text-xs text-muted-foreground">
                        {WALLET_TYPE_LABEL[w.type]} • {txCount} mutasi
                      </Text>
                    </View>
                  </View>

                  <View className="flex-row items-center gap-2.5">
                    <Text
                      tabular
                      className="text-sm font-bold text-foreground"
                    >
                      {formatIDR(w.balance, { hidden: hideBalance })}
                    </Text>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      delayPressIn={0}
                      onPress={() => openEdit(w)}
                      hitSlop={10}
                      accessibilityLabel={`Edit ${w.name}`}
                      className="h-8 w-8 items-center justify-center rounded-full border border-border bg-[#141416]"
                    >
                      <Pencil size={13} color={THEME.mutedForeground} />
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              </Card>
            );
          })}
        </View>
      </ScrollView>

      {/* Add / Edit Wallet Sheet */}
      <Sheet
        visible={formVisible}
        onClose={handleCloseForm}
        title={editingWallet ? 'Edit Dompet' : 'Dompet Baru'}
      >
        <View className="gap-4">
          <Input
            label="Nama Dompet"
            value={name}
            onChangeText={(v) => {
              setName(v);
              if (nameError) setNameError(null);
            }}
            error={nameError}
            placeholder="Mis. BCA, Mandiri, GoPay"
          />

          <View>
            <Text className="mb-1.5 text-xs font-medium text-muted-foreground">
              Tipe Dompet
            </Text>
            <View className="flex-row gap-2">
              {WALLET_TYPES.map((t) => {
                const active = type === t.value;
                return (
                  <Pressable
                    key={t.value}
                    onPress={() => setType(t.value)}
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
          </View>

          <CurrencyInput
            label="Saldo Saat Ini"
            value={balanceInput}
            onChangeValue={setBalanceInput}
          />

          <Button onPress={handleSave}>
            <Text>{editingWallet ? 'Simpan Perubahan' : 'Buat Dompet'}</Text>
          </Button>

          {editingWallet ? (
            confirmDeleteOpen ? (
              <View className="rounded-xl border border-expense/35 bg-expense/10 p-4">
                <View className="flex-row items-start gap-3">
                  <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-full border border-expense/30 bg-expense/15">
                    <AlertTriangle size={15} color={THEME.expense} strokeWidth={2} />
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-semibold text-foreground">
                      Hapus dompet &ldquo;{editingWallet.name}&rdquo;?
                    </Text>
                    <Text className="mt-0.5 text-xs leading-5 text-muted-foreground">
                      Dompet hanya bisa dihapus jika belum memiliki riwayat transaksi.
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
                  <Trash2 size={14} color={THEME.expense} />
                  <Text className="text-sm font-semibold text-expense">
                    Hapus Dompet
                  </Text>
                </View>
              </Button>
            )
          ) : null}
        </View>
      </Sheet>

      {/* Wallet Mutation Ledger Sheet */}
      <Sheet
        visible={Boolean(selectedWallet)}
        onClose={() => setSelectedWallet(null)}
        title={selectedWallet ? `Mutasi ${selectedWallet.name}` : ''}
        subtitle={
          selectedWallet
            ? `Saldo: ${formatIDR(selectedWallet.balance, { hidden: hideBalance })}`
            : undefined
        }
      >
        {selectedWalletTransactions.length === 0 ? (
          <View className="items-center py-8">
            <Text className="text-sm text-muted-foreground">
              Belum ada mutasi di dompet ini.
            </Text>
          </View>
        ) : (
          <View className="pb-4">
            {selectedWalletTransactions.map((tx, idx) => (
              <React.Fragment key={tx.id}>
                <TransactionRow
                  transaction={tx}
                  category={
                    tx.category_id ? categoryMap.get(tx.category_id) : undefined
                  }
                  wallet={walletMap.get(tx.wallet_id)}
                  toWallet={
                    tx.to_wallet_id ? walletMap.get(tx.to_wallet_id) : undefined
                  }
                  hideBalance={hideBalance}
                />
                {idx < selectedWalletTransactions.length - 1 ? (
                  <Separator />
                ) : null}
              </React.Fragment>
            ))}
          </View>
        )}
      </Sheet>
    </View>
  );
}
