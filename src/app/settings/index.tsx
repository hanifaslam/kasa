import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  Cloud,
  CloudOff,
  RefreshCw,
  Send,
  Tag,
  Trash2,
  Plus,
  Sparkles,
  Download,
  LogOut,
  ChevronRight,
} from 'lucide-react-native';
import type { CategoryType } from '@/db/schema';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { supabaseSyncAdapter } from '@/services/cloudSync';
import {
  isCloudSyncRunning,
  runCloudSync,
  subscribeCloudSyncState,
} from '@/services/autoSync';
import {
  exportTransactionsToCSV,
  exportTransactionsToPDF,
} from '@/services/export';
import { formatShortDate } from '@/lib/format';
import { THEME } from '@/lib/theme';
import { Text } from '@/components/ui/text';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, PasswordInput } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Sheet } from '@/components/ui/sheet';
import { Dialog } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast';
import {
  CategoryIcon,
  ICON_OPTIONS,
} from '@/components/ui/category-icon';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const categories = useFinanceStore((s) => s.categories);
  const wallets = useFinanceStore((s) => s.wallets);
  const transactions = useFinanceStore((s) => s.transactions);
  const addCategory = useFinanceStore((s) => s.addCategory);
  const deleteCategory = useFinanceStore((s) => s.deleteCategory);
  const getUnsyncedCount = useFinanceStore((s) => s.getUnsyncedCount);

  const cloudUserEmail = usePreferencesStore((s) => s.cloudUserEmail);
  const setCloudSession = usePreferencesStore((s) => s.setCloudSession);
  const lastSyncedAt = usePreferencesStore((s) => s.lastSyncedAt);
  const telegramPairingCode = usePreferencesStore((s) => s.telegramPairingCode);
  const setTelegramPairingCode = usePreferencesStore(
    (s) => s.setTelegramPairingCode
  );
  const geminiApiKey = usePreferencesStore((s) => s.geminiApiKey);
  const setGeminiApiKey = usePreferencesStore((s) => s.setGeminiApiKey);

  const [syncing, setSyncing] = React.useState(() => isCloudSyncRunning());
  const [confirmSignOut, setConfirmSignOut] = React.useState(false);

  React.useEffect(() => {
    return subscribeCloudSyncState(setSyncing);
  }, []);

  // Category Sheet
  const [catSheetOpen, setCatSheetOpen] = React.useState(false);
  const [catName, setCatName] = React.useState('');
  const [catNameError, setCatNameError] = React.useState<string | null>(null);
  const [catType, setCatType] = React.useState<CategoryType>('EXPENSE');
  const [catIcon, setCatIcon] = React.useState('utensils');

  const [keyInput, setKeyInput] = React.useState(geminiApiKey);
  const [keySavedNotice, setKeySavedNotice] = React.useState(false);

  const cloudConfigured = supabaseSyncAdapter.isConfigured();
  const unsyncedCount = getUnsyncedCount();
  const botUsername =
    process.env.EXPO_PUBLIC_TELEGRAM_BOT_USERNAME || 'kasa_finance_bot';

  React.useEffect(() => {
    if (!cloudConfigured) return;
    supabaseSyncAdapter
      .getCurrentUser()
      .then((user) => {
        if (user?.email) setCloudSession(user.email);
      })
      .catch(() => {});
  }, [cloudConfigured, setCloudSession]);

  const handleOpenAuth = (mode: 'signin' | 'signup') => {
    router.push({
      pathname: '/auth',
      params: { mode, from: 'settings' },
    });
  };

  const handleConfirmSignOut = async () => {
    await supabaseSyncAdapter.signOut();
    setCloudSession(null);
    setConfirmSignOut(false);
  };

  const handleManualSync = async () => {
    if (!cloudConfigured) {
      toast.info(
        'Cloud belum aktif',
        'Isi kredensial Supabase di .env untuk menyinkronkan ke cloud.'
      );
      return;
    }
    try {
      const report = await runCloudSync({ silent: false });
      if (!report) {
        handleOpenAuth('signin');
        return;
      }
      const deleteSummary =
        report.pushedDeletes > 0 ? ` • Dihapus ${report.pushedDeletes}` : '';
      toast.success(
        'Sinkronisasi selesai',
        `Terkirim ${report.pushedTransactions} transaksi & ${report.pushedWallets} dompet${deleteSummary} • Masuk ${report.pulledTransactions} transaksi`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Cek koneksi internet Anda.';
      toast.error('Gagal sinkronisasi', msg);
    }
  };

  const handleGenerateTelegramCode = async () => {
    const user = await supabaseSyncAdapter.getCurrentUser().catch(() => null);
    const result = await supabaseSyncAdapter.createTelegramPairingToken(
      user?.id ?? null
    );
    setTelegramPairingCode(result.code);
  };

  const handleAddCategory = async () => {
    if (!catName.trim()) {
      setCatNameError('Nama kategori wajib diisi.');
      return;
    }
    await addCategory({ name: catName, type: catType, icon: catIcon });
    setCatName('');
    setCatNameError(null);
    setCatSheetOpen(false);
  };

  const handleSaveGeminiKey = () => {
    setGeminiApiKey(keyInput.trim());
    setKeySavedNotice(true);
    toast.success('API Key tersimpan', 'Konfigurasi Gemini diperbarui.');
    setTimeout(() => setKeySavedNotice(false), 2500);
  };

  const handleExportAll = async (fmt: 'csv' | 'pdf') => {
    const filter = { startDate: '2000-01-01', endDate: '2099-12-31' };
    try {
      const res =
        fmt === 'csv'
          ? await exportTransactionsToCSV(
              transactions,
              wallets,
              categories,
              filter
            )
          : await exportTransactionsToPDF(
              transactions,
              wallets,
              categories,
              filter
            );
      toast.success(
        `Backup ${fmt.toUpperCase()} selesai`,
        `${res.count} transaksi berhasil diekspor dari perangkat.`
      );
    } catch (err) {
      toast.error(
        'Gagal mengekspor data',
        err instanceof Error ? err.message : 'Terjadi kesalahan.'
      );
    }
  };

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      {/* Header */}
      <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          className="h-9 w-9 items-center justify-center rounded-full border border-border bg-card"
        >
          <ChevronLeft size={18} color={THEME.foreground} />
        </Pressable>
        <Text className="text-lg font-bold text-foreground">Pengaturan</Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 40, 64) }}
        className="flex-1 px-4 pt-4"
      >
        {/* Account & Cloud Sync Card */}
        <Card className="mb-4">
          <CardHeader>
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                {cloudUserEmail ? (
                  <Cloud size={17} color={THEME.income} />
                ) : (
                  <CloudOff size={17} color={THEME.mutedForeground} />
                )}
                <CardTitle>Akun &amp; Cloud Sync</CardTitle>
              </View>
              <Badge variant={cloudUserEmail ? 'income' : 'outline'}>
                <Text>{cloudUserEmail ? 'Auto-Sync' : 'Lokal'}</Text>
              </Badge>
            </View>
            <CardDescription>
              {cloudUserEmail
                ? unsyncedCount > 0
                  ? `${cloudUserEmail} • ${unsyncedCount} menunggu sinkronisasi otomatis`
                  : `${cloudUserEmail} • Otomatis tersinkronisasi di belakang layar`
                : 'Data tersimpan aman di perangkat. Masuk atau daftar untuk backup cloud & multi-perangkat.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-2.5">
            {lastSyncedAt ? (
              <Text className="text-[11px] text-muted-foreground">
                Sinkronisasi terakhir: {formatShortDate(lastSyncedAt)}
              </Text>
            ) : null}

            {cloudUserEmail ? (
              <View className="flex-row gap-2">
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={syncing}
                  onPress={handleManualSync}
                >
                  <View className="flex-row items-center gap-1.5">
                    <RefreshCw size={13} color={THEME.primaryForeground} />
                    <Text className="text-xs font-semibold text-primary-foreground">
                      {syncing ? 'Menyinkronkan...' : 'Sync Sekarang'}
                    </Text>
                  </View>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => setConfirmSignOut(true)}
                >
                  <LogOut size={14} color={THEME.foreground} />
                </Button>
              </View>
            ) : (
              <View className="flex-row gap-2">
                <Button
                  size="sm"
                  className="flex-1"
                  onPress={() => handleOpenAuth('signup')}
                >
                  <Text>Daftar Akun</Text>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  onPress={() => handleOpenAuth('signin')}
                >
                  <View className="flex-row items-center gap-1">
                    <Text>Masuk</Text>
                    <ChevronRight size={14} color={THEME.foreground} />
                  </View>
                </Button>
              </View>
            )}
          </CardContent>
        </Card>

        {/* Telegram Bot Pairing Card */}
        <Card className="mb-4">
          <CardHeader>
            <View className="flex-row items-center gap-2">
              <Send size={16} color={THEME.foreground} />
              <CardTitle>Telegram Bot</CardTitle>
            </View>
            <CardDescription>
              Catat lewat chat (mis. &ldquo;kopi kenangan 22rb qris&rdquo;) ke @{botUsername}.
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-3">
            {telegramPairingCode ? (
              <View className="items-center rounded-xl border border-border bg-[#141416] py-4">
                <Text className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Kode Pairing (6 Digit)
                </Text>
                <Text
                  tabular
                  className="mt-1 text-3xl font-bold tracking-[6px] text-foreground"
                >
                  {telegramPairingCode}
                </Text>
                <Text className="mt-2 text-center text-xs text-muted-foreground">
                  Kirim{' '}
                  <Text className="font-semibold text-foreground">
                    /pair {telegramPairingCode}
                  </Text>{' '}
                  ke @{botUsername}
                </Text>
              </View>
            ) : null}

            <Button
              size="sm"
              variant="secondary"
              onPress={handleGenerateTelegramCode}
            >
              <Text>
                {telegramPairingCode
                  ? 'Buat Ulang Kode Pairing'
                  : 'Generate Kode Pairing'}
              </Text>
            </Button>
          </CardContent>
        </Card>

        {/* Gemini API Key (with PasswordInput Eye toggle!) */}
        <Card className="mb-4">
          <CardHeader>
            <View className="flex-row items-center gap-2">
              <Sparkles size={16} color={THEME.foreground} />
              <CardTitle>AI &amp; Scan Struk (Gemini)</CardTitle>
            </View>
            <CardDescription>
              Opsional. Dibutuhkan untuk OCR foto struk belanja dan parsing AI tambahan.
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-2.5">
            <PasswordInput
              value={keyInput}
              onChangeText={setKeyInput}
              placeholder="AIza..."
            />
            <View className="flex-row items-center justify-between gap-2">
              <Button
                size="sm"
                variant="secondary"
                className="flex-1"
                onPress={handleSaveGeminiKey}
              >
                <Text>
                  {keySavedNotice ? 'Tersimpan' : 'Simpan API Key'}
                </Text>
              </Button>
            </View>
          </CardContent>
        </Card>

        {/* Export / Backup Data Lokal */}
        <Card className="mb-4">
          <CardHeader>
            <View className="flex-row items-center gap-2">
              <Download size={16} color={THEME.foreground} />
              <CardTitle>Export &amp; Backup Lokal</CardTitle>
            </View>
            <CardDescription>
              Ekspor seluruh {transactions.length} transaksi langsung dari perangkat.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-row gap-2">
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onPress={() => handleExportAll('csv')}
            >
              <Text>Export CSV</Text>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onPress={() => handleExportAll('pdf')}
            >
              <Text>Export PDF</Text>
            </Button>
          </CardContent>
        </Card>

        {/* Category Management */}
        <Card>
          <CardHeader>
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <Tag size={16} color={THEME.foreground} />
                <CardTitle>Kategori</CardTitle>
              </View>
              <Button
                size="sm"
                onPress={() => {
                  setCatName('');
                  setCatNameError(null);
                  setCatSheetOpen(true);
                }}
              >
                <View className="flex-row items-center gap-1">
                  <Plus size={13} color={THEME.primaryForeground} />
                  <Text className="text-xs font-semibold text-primary-foreground">
                    Baru
                  </Text>
                </View>
              </Button>
            </View>
            <CardDescription>{categories.length} kategori aktif</CardDescription>
          </CardHeader>
          <CardContent className="gap-1">
            {categories.map((cat, idx) => (
              <React.Fragment key={cat.id}>
                <View className="flex-row items-center justify-between py-2.5">
                  <View className="flex-row items-center gap-2.5">
                    <View className="h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#141416]">
                      <CategoryIcon
                        name={cat.icon}
                        size={15}
                        color={
                          cat.type === 'INCOME' ? THEME.income : THEME.foreground
                        }
                      />
                    </View>
                    <View>
                      <Text className="text-sm font-medium text-foreground">
                        {cat.name}
                      </Text>
                      <Text className="text-[11px] text-muted-foreground">
                        {cat.type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'}
                      </Text>
                    </View>
                  </View>

                  {cat.is_default === 0 ? (
                    <Pressable
                      onPress={() => deleteCategory(cat.id)}
                      hitSlop={10}
                    >
                      <Trash2 size={14} color={THEME.mutedForeground} />
                    </Pressable>
                  ) : null}
                </View>
                {idx < categories.length - 1 ? <Separator /> : null}
              </React.Fragment>
            ))}
          </CardContent>
        </Card>
      </ScrollView>

      {/* Sign Out Confirmation */}
      <Dialog
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        tone="destructive"
        title="Keluar dari akun cloud?"
        description="Data yang sudah tercatat tetap tersimpan aman secara lokal di perangkat ini."
        footer={
          <>
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onPress={() => setConfirmSignOut(false)}
            >
              <Text>Batal</Text>
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="flex-1"
              onPress={handleConfirmSignOut}
            >
              <Text>Keluar</Text>
            </Button>
          </>
        }
      />

      {/* Add Category Sheet */}
      <Sheet
        visible={catSheetOpen}
        onClose={() => setCatSheetOpen(false)}
        title="Kategori Baru"
      >
        <View className="gap-4">
          <View className="flex-row gap-2">
            {(['EXPENSE', 'INCOME'] as const).map((t) => {
              const active = catType === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => setCatType(t)}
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
                    {t === 'EXPENSE' ? 'Pengeluaran' : 'Pemasukan'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Input
            label="Nama Kategori"
            value={catName}
            onChangeText={(v) => {
              setCatName(v);
              if (catNameError) setCatNameError(null);
            }}
            error={catNameError}
            placeholder="Mis. Langganan, Olahraga"
          />

          <View>
            <Text className="mb-2 text-xs font-medium text-muted-foreground">
              Pilih Ikon
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {ICON_OPTIONS.map((iconKey) => {
                const active = catIcon === iconKey;
                return (
                  <Pressable
                    key={iconKey}
                    onPress={() => setCatIcon(iconKey)}
                    className={`h-10 w-10 items-center justify-center rounded-lg border ${
                      active
                        ? 'border-primary bg-primary'
                        : 'border-border bg-card'
                    }`}
                  >
                    <CategoryIcon
                      name={iconKey}
                      size={17}
                      color={active ? THEME.primaryForeground : THEME.foreground}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Button onPress={handleAddCategory}>
            <Text>Simpan Kategori</Text>
          </Button>
        </View>
      </Sheet>
    </View>
  );
}
