import * as React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  X,
  Check,
  Sparkles,
  Camera,
  Image as ImageIcon,
  ArrowRight,
  Calendar,
  ChevronDown,
  FileText,
} from 'lucide-react-native';
import type {
  Category,
  TransactionSource,
  TransactionType,
  Wallet,
} from '@/db/schema';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import {
  formatIDR,
  formatNumberInput,
  parseNumberInput,
  formatDateOnly,
  toISODateKey,
} from '@/lib/format';
import { THEME } from '@/lib/theme';
import {
  parseReceiptImageWithGemini,
  parseSmartTransactionText,
} from '@/services/smartInput';
import { Text } from '@/components/ui/text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { CategoryIcon } from '@/components/ui/category-icon';
import { Numpad } from '@/components/finance/numpad';
import { DatePickerSheet } from '@/components/ui/date-picker-sheet';
import { toast } from '@/components/ui/toast';

const TYPES: { value: TransactionType; label: string }[] = [
  { value: 'EXPENSE', label: 'Keluar' },
  { value: 'INCOME', label: 'Masuk' },
  { value: 'TRANSFER', label: 'Transfer' },
];

const QUICK_PRESETS = [10000, 25000, 50000, 100000] as const;

const CHIP_RIPPLE =
  Platform.OS === 'android'
    ? { color: 'rgba(255, 255, 255, 0.14)', borderless: false, foreground: true }
    : undefined;

function getAmountFontSize(formattedLength: number): number {
  if (formattedLength <= 8) return 46;
  if (formattedLength <= 11) return 38;
  if (formattedLength <= 14) return 31;
  return 26;
}

interface AmountController {
  getValue: () => string;
  setValue: (next: string) => void;
  appendDigit: (digit: string) => void;
  backspace: () => void;
  clear: () => void;
  addDelta: (delta: number) => void;
  subscribe: (listener: () => void) => () => void;
}

function createAmountController(): AmountController {
  let value = '';
  const listeners = new Set<() => void>();

  const notify = () => {
    listeners.forEach((l) => l());
  };

  return {
    getValue: () => value,
    setValue: (next: string) => {
      if (next === value) return;
      value = next;
      notify();
    },
    appendDigit: (digit: string) => {
      const next = (value + digit).replace(/^0+/, '');
      if (next.length > 12 || next === value) return;
      value = next;
      notify();
    },
    backspace: () => {
      if (value.length === 0) return;
      value = value.slice(0, -1);
      notify();
    },
    clear: () => {
      if (value.length === 0) return;
      value = '';
      notify();
    },
    addDelta: (delta: number) => {
      const next = String(parseNumberInput(value) + delta);
      if (next.length > 12 || next === value) return;
      value = next;
      notify();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const AmountDisplay = React.memo(function AmountDisplay({
  controller,
  txType,
}: {
  controller: AmountController;
  txType: TransactionType;
}) {
  const rawAmount = React.useSyncExternalStore(
    controller.subscribe,
    controller.getValue
  );
  const formatted = formatNumberInput(rawAmount);
  const fontSize = getAmountFontSize(formatted.length);
  const color =
    rawAmount.length === 0
      ? THEME.mutedForeground
      : txType === 'INCOME'
        ? THEME.income
        : THEME.foreground;

  return (
    <View style={styles.amountRow}>
      <RNText style={styles.currencyPrefix}>Rp</RNText>
      <RNText
        numberOfLines={1}
        style={[styles.amountText, { fontSize, color }]}
      >
        {formatted}
      </RNText>
    </View>
  );
});

const SaveTransactionButton = React.memo(function SaveTransactionButton({
  controller,
  saving,
  onSave,
}: {
  controller: AmountController;
  saving: boolean;
  onSave: () => void;
}) {
  const hasAmount = React.useSyncExternalStore(
    controller.subscribe,
    () => controller.getValue().length > 0
  );

  return (
    <Button
      size="lg"
      disabled={saving || !hasAmount}
      onPress={onSave}
      className="mt-1"
    >
      <View className="flex-row items-center gap-2">
        <Check size={18} color={THEME.primaryForeground} strokeWidth={2.5} />
        <Text className="text-base font-bold text-primary-foreground">
          {saving ? 'Menyimpan...' : 'Simpan Transaksi'}
        </Text>
      </View>
    </Button>
  );
});

const WalletPickerStrip = React.memo(function WalletPickerStrip({
  label,
  wallets,
  selectedId,
  onSelect,
  showArrowIcon = false,
}: {
  label: string;
  wallets: Wallet[];
  selectedId: string;
  onSelect: (id: string) => void;
  showArrowIcon?: boolean;
}) {
  return (
    <View>
      <View style={styles.sectionHeaderRow}>
        {showArrowIcon ? (
          <ArrowRight size={12} color={THEME.mutedForeground} />
        ) : null}
        <RNText style={styles.sectionLabel}>{label}</RNText>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {wallets.map((w) => {
          const active = selectedId === w.id;
          return (
            <View key={w.id} style={styles.chipOverflow}>
              <Pressable
                onPress={() => onSelect(w.id)}
                android_ripple={CHIP_RIPPLE}
                style={[styles.chip, active && styles.chipActive]}
              >
                <RNText
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {w.name}
                </RNText>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
});

const CategoryPickerStrip = React.memo(function CategoryPickerStrip({
  categories,
  selectedId,
  onSelect,
}: {
  categories: Category[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <View>
      <RNText style={[styles.sectionLabel, { marginBottom: 6 }]}>
        Kategori
      </RNText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {categories.map((c) => {
          const active = selectedId === c.id;
          return (
            <View key={c.id} style={styles.chipOverflow}>
              <Pressable
                onPress={() => onSelect(c.id)}
                android_ripple={CHIP_RIPPLE}
                style={[
                  styles.chip,
                  styles.categoryChip,
                  active && styles.chipActive,
                ]}
              >
                <CategoryIcon
                  name={c.icon}
                  size={14}
                  color={active ? THEME.primaryForeground : THEME.foreground}
                />
                <RNText
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {c.name}
                </RNText>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
});

const QuickPresetStrip = React.memo(function QuickPresetStrip({
  onAddPreset,
}: {
  onAddPreset: (delta: number) => void;
}) {
  return (
    <View style={styles.presetRow}>
      {QUICK_PRESETS.map((preset) => (
        <View key={preset} style={styles.pillOverflow}>
          <Pressable
            onPressIn={() => onAddPreset(preset)}
            android_ripple={CHIP_RIPPLE}
            style={styles.presetPill}
          >
            <RNText style={styles.presetText}>+{preset / 1000}rb</RNText>
          </Pressable>
        </View>
      ))}
    </View>
  );
});

export default function QuickEntryModal() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string }>();

  const wallets = useFinanceStore((s) => s.wallets);
  const categories = useFinanceStore((s) => s.categories);
  const addTransaction = useFinanceStore((s) => s.addTransaction);

  const lastWalletId = usePreferencesStore((s) => s.lastWalletId);
  const setLastWalletId = usePreferencesStore((s) => s.setLastWalletId);
  const geminiApiKey = usePreferencesStore((s) => s.geminiApiKey);

  // Isolated controller: typing digits NEVER re-renders QuickEntryModal
  const amountController = React.useMemo(() => createAmountController(), []);

  const [inputMode, setInputMode] = React.useState<'manual' | 'smart'>(
    params.mode === 'smart' ? 'smart' : 'manual'
  );
  const [txType, setTxType] = React.useState<TransactionType>('EXPENSE');
  const [walletId, setWalletId] = React.useState<string>(
    lastWalletId && wallets.some((w) => w.id === lastWalletId)
      ? lastWalletId
      : (wallets[0]?.id ?? '')
  );
  const [toWalletId, setToWalletId] = React.useState<string>(
    wallets.find((w) => w.id !== walletId)?.id ?? ''
  );
  const [categoryId, setCategoryId] = React.useState<string | null>(null);
  const [note, setNote] = React.useState('');
  const [showNoteInput, setShowNoteInput] = React.useState(false);
  const [datePickerOpen, setDatePickerOpen] = React.useState(false);
  const [dateISO, setDateISO] = React.useState(() => new Date().toISOString());
  const [source, setSource] = React.useState<TransactionSource>('APP');
  const [saving, setSaving] = React.useState(false);

  // Smart Input / OCR state
  const [smartText, setSmartText] = React.useState('');
  const [parsingSmart, setParsingSmart] = React.useState(false);
  const [smartHint, setSmartHint] = React.useState<string | null>(null);

  const filteredCategories = React.useMemo(
    () =>
      categories.filter((c) =>
        txType === 'INCOME' ? c.type === 'INCOME' : c.type === 'EXPENSE'
      ),
    [categories, txType]
  );

  const transferDestinationWallets = React.useMemo(
    () => wallets.filter((w) => w.id !== walletId),
    [wallets, walletId]
  );

  const effectiveCategoryId = React.useMemo(() => {
    if (txType === 'TRANSFER') return null;
    if (categoryId && filteredCategories.some((c) => c.id === categoryId)) {
      return categoryId;
    }
    return filteredCategories[0]?.id ?? null;
  }, [txType, categoryId, filteredCategories]);

  const effectiveToWalletId = React.useMemo(() => {
    if (txType !== 'TRANSFER') return '';
    if (toWalletId && toWalletId !== walletId) return toWalletId;
    return transferDestinationWallets[0]?.id ?? '';
  }, [txType, toWalletId, walletId, transferDestinationWallets]);

  const handleDigit = React.useCallback(
    (digit: string) => {
      amountController.appendDigit(digit);
    },
    [amountController]
  );

  const handleBackspace = React.useCallback(() => {
    amountController.backspace();
  }, [amountController]);

  const handleClear = React.useCallback(() => {
    amountController.clear();
  }, [amountController]);

  const handleAddPreset = React.useCallback(
    (delta: number) => {
      amountController.addDelta(delta);
      if (Platform.OS === 'ios') {
        Haptics.selectionAsync().catch(() => {});
      }
    },
    [amountController]
  );

  const handleParseSmartText = async () => {
    if (!smartText.trim()) return;
    setParsingSmart(true);
    setSmartHint(null);
    try {
      const draft = await parseSmartTransactionText(
        smartText,
        wallets,
        categories,
        { defaultWalletId: walletId, geminiApiKey }
      );
      setTxType(draft.type);
      amountController.setValue(draft.amount > 0 ? String(draft.amount) : '');
      if (draft.walletId) setWalletId(draft.walletId);
      if (draft.toWalletId) setToWalletId(draft.toWalletId);
      if (draft.categoryId) setCategoryId(draft.categoryId);
      setNote(draft.note);
      setShowNoteInput(Boolean(draft.note));
      setDateISO(draft.date);
      setSource('APP');
      setSmartHint(
        draft.engine === 'GEMINI'
          ? 'Berhasil diparsing dengan Gemini Flash. Verifikasi & simpan.'
          : 'Berhasil diparsing offline. Verifikasi & simpan.'
      );
      setInputMode('manual');
    } catch (err) {
      toast.error(
        'Gagal memproses teks',
        err instanceof Error
          ? err.message
          : 'Coba format lain seperti "kopi 22rb qris"'
      );
    } finally {
      setParsingSmart(false);
    }
  };

  const handleScanReceipt = async (fromCamera: boolean) => {
    try {
      const permission = fromCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        toast.info(
          'Izin diperlukan',
          'Berikan akses kamera atau galeri untuk memindai struk.'
        );
        return;
      }

      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({
            base64: true,
            quality: 0.6,
          })
        : await ImagePicker.launchImageLibraryAsync({
            base64: true,
            quality: 0.6,
          });

      if (result.canceled || !result.assets[0]?.base64) return;

      setParsingSmart(true);
      setSmartHint(null);
      const asset = result.assets[0];
      const draft = await parseReceiptImageWithGemini(
        asset.base64!,
        asset.mimeType ?? 'image/jpeg',
        wallets,
        categories,
        { defaultWalletId: walletId, geminiApiKey }
      );

      setTxType('EXPENSE');
      amountController.setValue(draft.amount > 0 ? String(draft.amount) : '');
      if (draft.walletId) setWalletId(draft.walletId);
      if (draft.categoryId) setCategoryId(draft.categoryId);
      setNote(draft.note);
      setShowNoteInput(true);
      setDateISO(draft.date);
      setSource('OCR');
      setSmartHint('Struk terbaca via OCR. Verifikasi nominal & simpan.');
      setInputMode('manual');
    } catch (err) {
      toast.error(
        'Gagal membaca struk',
        err instanceof Error ? err.message : 'Coba foto struk lebih jelas.'
      );
    } finally {
      setParsingSmart(false);
    }
  };

  const handleSave = React.useCallback(async () => {
    const numericAmount = parseNumberInput(amountController.getValue());
    if (numericAmount <= 0) {
      toast.info('Nominal kosong', 'Masukkan nominal lebih dari Rp0.');
      return;
    }
    if (!walletId) {
      toast.info('Dompet belum dipilih', 'Pilih dompet terlebih dahulu.');
      return;
    }
    if (txType === 'TRANSFER') {
      if (!effectiveToWalletId || effectiveToWalletId === walletId) {
        toast.error(
          'Dompet tujuan tidak valid',
          'Pilih dompet tujuan yang berbeda dari dompet asal.'
        );
        return;
      }
    }

    setSaving(true);
    try {
      await addTransaction({
        type: txType,
        amount: numericAmount,
        wallet_id: walletId,
        to_wallet_id: txType === 'TRANSFER' ? effectiveToWalletId : null,
        category_id: txType === 'TRANSFER' ? null : effectiveCategoryId,
        note: note.trim() || null,
        date: dateISO,
        source,
      });

      setLastWalletId(walletId);
      router.back();
      toast.success(
        txType === 'INCOME'
          ? 'Pemasukan tercatat'
          : txType === 'TRANSFER'
            ? 'Transfer tercatat'
            : 'Pengeluaran tercatat',
        formatIDR(numericAmount)
      );

      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
      }
    } catch (err) {
      toast.error(
        'Gagal menyimpan',
        err instanceof Error ? err.message : 'Terjadi kesalahan.'
      );
    } finally {
      setSaving(false);
    }
  }, [
    addTransaction,
    amountController,
    dateISO,
    effectiveCategoryId,
    effectiveToWalletId,
    note,
    setLastWalletId,
    source,
    txType,
    walletId,
  ]);

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: Math.max(insets.top, 12),
          paddingBottom: Math.max(insets.bottom + 14, 18),
        },
      ]}
    >
      {/* Top Bar */}
      <View style={styles.topBar}>
        <View style={styles.circleBtnOverflow}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            android_ripple={CHIP_RIPPLE}
            style={styles.circleBtn}
          >
            <X size={18} color={THEME.foreground} />
          </Pressable>
        </View>

        {/* Transaction Type Segmented Control */}
        <View style={styles.segmentContainer}>
          {TYPES.map((item) => {
            const active = txType === item.value;
            return (
              <Pressable
                key={item.value}
                onPressIn={() => {
                  setTxType(item.value);
                  setInputMode('manual');
                }}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              >
                <RNText
                  style={[
                    styles.segmentText,
                    active && styles.segmentTextActive,
                  ]}
                >
                  {item.label}
                </RNText>
              </Pressable>
            );
          })}
        </View>

        {/* Smart AI / OCR Toggle */}
        <View style={styles.circleBtnOverflow}>
          <Pressable
            onPress={() =>
              setInputMode((m) => (m === 'manual' ? 'smart' : 'manual'))
            }
            android_ripple={CHIP_RIPPLE}
            style={[
              styles.circleBtn,
              inputMode === 'smart' && styles.circleBtnActive,
            ]}
          >
            <Sparkles
              size={16}
              color={
                inputMode === 'smart'
                  ? THEME.primaryForeground
                  : THEME.foreground
              }
            />
          </Pressable>
        </View>
      </View>

      {inputMode === 'smart' ? (
        /* Phase 2: In-App Natural Chat AI & Receipt OCR */
        <ScrollView
          className="flex-1 px-4 pt-4"
          keyboardShouldPersistTaps="handled"
        >
          <View className="rounded-xl border border-border bg-card p-4">
            <View className="flex-row items-center gap-2">
              <Sparkles size={16} color={THEME.foreground} />
              <Text className="text-sm font-semibold text-foreground">
                Catat via Teks Natural
              </Text>
            </View>
            <Text className="mt-1 text-xs text-muted-foreground">
              Ketik santai seperti di chat. Contoh: &ldquo;kopi kenangan 22rb qris&rdquo;, &ldquo;gajian 5jt bca&rdquo;, atau &ldquo;transfer 500rb bca ke gopay&rdquo;.
            </Text>

            <Input
              value={smartText}
              onChangeText={setSmartText}
              placeholder="kopi kenangan 22rb qris"
              className="mt-3"
              returnKeyType="done"
              onSubmitEditing={handleParseSmartText}
            />

            <View className="mt-2.5 flex-row flex-wrap gap-1.5">
              {[
                'kopi kenangan 22rb qris',
                'makan siang 35rb cash',
                'gajian 5jt bca',
              ].map((sample) => (
                <Pressable
                  key={sample}
                  onPress={() => setSmartText(sample)}
                  android_ripple={CHIP_RIPPLE}
                  style={styles.presetPill}
                >
                  <RNText style={styles.presetText}>{sample}</RNText>
                </Pressable>
              ))}
            </View>

            <Button
              className="mt-4"
              disabled={parsingSmart || !smartText.trim()}
              onPress={handleParseSmartText}
            >
              {parsingSmart ? (
                <ActivityIndicator size="small" color={THEME.primaryForeground} />
              ) : (
                <Text>Proses ke Form</Text>
              )}
            </Button>
          </View>

          <View className="mt-4 rounded-xl border border-border bg-card p-4">
            <Text className="text-sm font-semibold text-foreground">
              Scan Struk Belanja (OCR)
            </Text>
            <Text className="mt-1 text-xs text-muted-foreground">
              Foto atau pilih gambar struk untuk mengekstrak merchant, tanggal, dan total nominal secara otomatis via Gemini Flash.
            </Text>
            <View className="mt-4 flex-row gap-3">
              <Button
                variant="secondary"
                className="flex-1"
                disabled={parsingSmart}
                onPress={() => handleScanReceipt(true)}
              >
                <View className="flex-row items-center gap-2">
                  <Camera size={15} color={THEME.foreground} />
                  <Text>Kamera</Text>
                </View>
              </Button>
              <Button
                variant="secondary"
                className="flex-1"
                disabled={parsingSmart}
                onPress={() => handleScanReceipt(false)}
              >
                <View className="flex-row items-center gap-2">
                  <ImageIcon size={15} color={THEME.foreground} />
                  <Text>Galeri</Text>
                </View>
              </Button>
            </View>
          </View>
        </ScrollView>
      ) : (
        /* Phase 1: Ultra-Fast < 3 Tap Manual Entry + Custom Numpad */
        <View style={styles.manualContainer}>
          {/* Amount Display */}
          <View style={styles.amountSection}>
            {smartHint ? (
              <Badge variant="income" className="mb-2 self-center">
                <Text>{smartHint}</Text>
              </Badge>
            ) : null}

            <AmountDisplay controller={amountController} txType={txType} />

            {/* Quick preset chips */}
            <QuickPresetStrip onAddPreset={handleAddPreset} />

            {/* Date (clickable for backdating) & Optional Note */}
            <View style={styles.metaRow}>
              <View style={styles.pillOverflow}>
                <Pressable
                  onPress={() => setDatePickerOpen(true)}
                  android_ripple={CHIP_RIPPLE}
                  style={[
                    styles.metaPill,
                    toISODateKey(dateISO) !==
                      toISODateKey(new Date().toISOString()) &&
                      styles.metaPillHighlight,
                  ]}
                >
                  <Calendar
                    size={11}
                    color={
                      toISODateKey(dateISO) !==
                      toISODateKey(new Date().toISOString())
                        ? THEME.foreground
                        : THEME.mutedForeground
                    }
                  />
                  <RNText
                    style={[
                      styles.presetText,
                      toISODateKey(dateISO) !==
                        toISODateKey(new Date().toISOString()) && {
                        color: THEME.foreground,
                        fontWeight: '600',
                      },
                    ]}
                  >
                    {toISODateKey(dateISO) ===
                    toISODateKey(new Date().toISOString())
                      ? `Hari ini • ${formatDateOnly(dateISO)}`
                      : formatDateOnly(dateISO)}
                  </RNText>
                  <ChevronDown size={11} color={THEME.mutedForeground} />
                </Pressable>
              </View>
              <View style={styles.pillOverflow}>
                <Pressable
                  onPress={() => setShowNoteInput((v) => !v)}
                  android_ripple={CHIP_RIPPLE}
                  style={styles.metaPill}
                >
                  <FileText size={11} color={THEME.mutedForeground} />
                  <RNText style={styles.presetText}>
                    {note ? note : 'Tambah catatan'}
                  </RNText>
                </Pressable>
              </View>
            </View>

            {showNoteInput ? (
              <Input
                value={note}
                onChangeText={setNote}
                placeholder="Catatan opsional (mis. Kopi pagi)"
                className="mt-2.5 h-10"
              />
            ) : null}
          </View>

          {/* Selectors + Numpad in Thumb Zone */}
          <View style={styles.bottomSection}>
            <WalletPickerStrip
              label={txType === 'TRANSFER' ? 'Dari Dompet' : 'Dompet'}
              wallets={wallets}
              selectedId={walletId}
              onSelect={setWalletId}
            />

            {txType === 'TRANSFER' ? (
              <WalletPickerStrip
                label="Ke Dompet Tujuan"
                wallets={transferDestinationWallets}
                selectedId={effectiveToWalletId}
                onSelect={setToWalletId}
                showArrowIcon
              />
            ) : (
              <CategoryPickerStrip
                categories={filteredCategories}
                selectedId={effectiveCategoryId}
                onSelect={setCategoryId}
              />
            )}

            {/* Custom Numpad */}
            <Numpad
              onDigit={handleDigit}
              onBackspace={handleBackspace}
              onClear={handleClear}
            />

            {/* Primary Save Button */}
            <SaveTransactionButton
              controller={amountController}
              saving={saving}
              onSave={handleSave}
            />
          </View>
        </View>
      )}

      {/* Backdate / Date Picker Sheet */}
      <DatePickerSheet
        visible={datePickerOpen}
        valueISO={dateISO}
        onSelect={setDateISO}
        onClose={() => setDatePickerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  circleBtnOverflow: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  circleBtn: {
    height: 36,
    width: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: THEME.border,
    backgroundColor: THEME.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBtnActive: {
    borderColor: THEME.primary,
    backgroundColor: THEME.primary,
  },
  segmentContainer: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: THEME.border,
    backgroundColor: '#141416',
    padding: 2,
  },
  segmentBtn: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  segmentBtnActive: {
    backgroundColor: THEME.primary,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.mutedForeground,
  },
  segmentTextActive: {
    color: THEME.primaryForeground,
  },
  manualContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  amountSection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  amountRow: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
  },
  currencyPrefix: {
    fontSize: 22,
    fontWeight: '500',
    color: THEME.mutedForeground,
    marginRight: 6,
  },
  amountText: {
    fontWeight: '700',
    letterSpacing: -0.8,
    lineHeight: 56,
    fontVariant: ['tabular-nums'],
  },
  presetRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pillOverflow: {
    borderRadius: 999,
    overflow: 'hidden',
  },
  presetPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: THEME.border,
    backgroundColor: THEME.card,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  presetText: {
    fontSize: 11,
    color: THEME.mutedForeground,
    fontVariant: ['tabular-nums'],
  },
  metaRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: THEME.border,
    backgroundColor: '#141416',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaPillHighlight: {
    borderColor: '#52525B',
    backgroundColor: '#1F1F23',
  },
  bottomSection: {
    gap: 12,
  },
  sectionHeaderRow: {
    marginBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: THEME.mutedForeground,
  },
  chipRow: {
    gap: 8,
  },
  chipOverflow: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  chip: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: THEME.border,
    backgroundColor: THEME.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipActive: {
    borderColor: THEME.primary,
    backgroundColor: THEME.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.foreground,
  },
  chipTextActive: {
    color: THEME.primaryForeground,
  },
});
