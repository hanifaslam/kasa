import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
} from 'lucide-react-native';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import {
  computeDailyCashflowSeries,
  computeMonthlyCashflow,
  computeTopSpendingByCategory,
} from '@/lib/finance';
import {
  formatIDR,
  formatMonthLabel,
  shiftMonthKey,
  toISODateKey,
} from '@/lib/format';
import { THEME } from '@/lib/theme';
import {
  exportTransactionsToCSV,
  exportTransactionsToPDF,
} from '@/services/export';
import { Text } from '@/components/ui/text';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { CategoryIcon } from '@/components/ui/category-icon';
import { Sheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { CashflowChart } from '@/components/finance/cashflow-chart';

function getMonthDateBounds(monthKey: string): { start: string; end: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    start: `${monthKey}-01`,
    end: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
  };
}

export default function AnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const transactions = useFinanceStore((s) => s.transactions);
  const wallets = useFinanceStore((s) => s.wallets);
  const categories = useFinanceStore((s) => s.categories);

  const selectedMonth = usePreferencesStore((s) => s.selectedMonth);
  const setSelectedMonth = usePreferencesStore((s) => s.setSelectedMonth);
  const hideBalance = usePreferencesStore((s) => s.hideBalance);

  const [exportSheetOpen, setExportSheetOpen] = React.useState(false);
  const defaultBounds = React.useMemo(
    () => getMonthDateBounds(selectedMonth),
    [selectedMonth]
  );
  const [customStartDate, setCustomStartDate] = React.useState<string | null>(
    null
  );
  const [customEndDate, setCustomEndDate] = React.useState<string | null>(null);
  const [exporting, setExporting] = React.useState(false);

  const startDate = customStartDate ?? defaultBounds.start;
  const endDate = customEndDate ?? defaultBounds.end;

  const summary = React.useMemo(
    () => computeMonthlyCashflow(transactions, selectedMonth),
    [transactions, selectedMonth]
  );

  const dailySeries = React.useMemo(
    () => computeDailyCashflowSeries(transactions, selectedMonth),
    [transactions, selectedMonth]
  );

  const topSpending = React.useMemo(
    () => computeTopSpendingByCategory(transactions, categories, selectedMonth),
    [transactions, categories, selectedMonth]
  );

  const applyRangePreset = (preset: 'month' | '30d' | 'year') => {
    const now = new Date();
    if (preset === 'month') {
      setCustomStartDate(null);
      setCustomEndDate(null);
    } else if (preset === '30d') {
      const past = new Date(now);
      past.setDate(now.getDate() - 30);
      setCustomStartDate(toISODateKey(past.toISOString()));
      setCustomEndDate(toISODateKey(now.toISOString()));
    } else {
      setCustomStartDate(`${now.getFullYear()}-01-01`);
      setCustomEndDate(`${now.getFullYear()}-12-31`);
    }
  };

  const handleExport = async (format: 'csv' | 'pdf') => {
    setExporting(true);
    try {
      const res =
        format === 'csv'
          ? await exportTransactionsToCSV(transactions, wallets, categories, {
              startDate,
              endDate,
            })
          : await exportTransactionsToPDF(transactions, wallets, categories, {
              startDate,
              endDate,
            });
      setExportSheetOpen(false);
      toast.success(
        `Export ${format.toUpperCase()} selesai`,
        `${res.count} transaksi (${startDate} s/d ${endDate})`
      );
    } catch (err) {
      toast.error(
        'Export gagal',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat ekspor.'
      );
    } finally {
      setExporting(false);
    }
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
            <Text className="text-xl font-bold text-foreground">Laporan</Text>
            <Text className="text-xs text-muted-foreground">
              Arus kas & top pengeluaran
            </Text>
          </View>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => setExportSheetOpen(true)}
          >
            <View className="flex-row items-center gap-1.5">
              <Download size={14} color={THEME.foreground} />
              <Text className="text-xs font-semibold text-foreground">
                Export
              </Text>
            </View>
          </Button>
        </View>

        {/* Month Selector */}
        <View className="mb-4 flex-row items-center justify-between">
          <Pressable
            onPress={() =>
              setSelectedMonth(shiftMonthKey(selectedMonth, -1))
            }
            hitSlop={10}
            className="h-8 w-8 items-center justify-center rounded-full border border-border bg-card"
          >
            <ChevronLeft size={16} color={THEME.foreground} />
          </Pressable>
          <Text className="text-sm font-semibold text-foreground">
            {formatMonthLabel(selectedMonth)}
          </Text>
          <Pressable
            onPress={() =>
              setSelectedMonth(shiftMonthKey(selectedMonth, 1))
            }
            hitSlop={10}
            className="h-8 w-8 items-center justify-center rounded-full border border-border bg-card"
          >
            <ChevronRight size={16} color={THEME.foreground} />
          </Pressable>
        </View>

        {/* Net Cashflow Card */}
        <Card>
          <CardHeader>
            <CardDescription>Net Cashflow Bulanan</CardDescription>
            <CardTitle
              tabular
              className={`text-2xl font-bold ${
                summary.netCashflow >= 0 ? 'text-income' : 'text-expense'
              }`}
            >
              {hideBalance
                ? 'Rp •••••••'
                : formatIDR(summary.netCashflow, { showSign: true })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <View className="mb-4 flex-row gap-3">
              <View className="flex-1 rounded-lg border border-border bg-[#141416] p-3">
                <Text className="text-[11px] text-muted-foreground">
                  Total Masuk
                </Text>
                <Text tabular className="mt-1 text-sm font-semibold text-income">
                  {formatIDR(summary.totalIncome, { hidden: hideBalance })}
                </Text>
              </View>
              <View className="flex-1 rounded-lg border border-border bg-[#141416] p-3">
                <Text className="text-[11px] text-muted-foreground">
                  Total Keluar
                </Text>
                <Text
                  tabular
                  className="mt-1 text-sm font-semibold text-expense"
                >
                  {formatIDR(summary.totalExpense, { hidden: hideBalance })}
                </Text>
              </View>
            </View>

            <CashflowChart data={dailySeries} />
          </CardContent>
        </Card>

        {/* Top Spending by Category */}
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Top Pengeluaran per Kategori</CardTitle>
            <CardDescription>
              Distribusi pengeluaran selama {formatMonthLabel(selectedMonth)}
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-4">
            {topSpending.length === 0 ? (
              <View className="items-center py-6">
                <Text className="text-xs text-muted-foreground">
                  Belum ada pengeluaran tercatat di bulan ini.
                </Text>
              </View>
            ) : (
              topSpending.map((item) => (
                <View key={item.categoryId} className="gap-1.5">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-2.5">
                      <View className="h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#141416]">
                        <CategoryIcon
                          name={item.icon}
                          size={15}
                          color={THEME.foreground}
                        />
                      </View>
                      <View>
                        <Text className="text-sm font-medium text-foreground">
                          {item.categoryName}
                        </Text>
                        <Text className="text-[11px] text-muted-foreground">
                          {item.count} transaksi • {item.percentage.toFixed(1)}%
                        </Text>
                      </View>
                    </View>
                    <Text
                      tabular
                      className="text-sm font-semibold text-foreground"
                    >
                      {formatIDR(item.total, { hidden: hideBalance })}
                    </Text>
                  </View>
                  <Progress value={item.percentage} max={100} />
                </View>
              ))
            )}
          </CardContent>
        </Card>
      </ScrollView>

      {/* Export Local Data Sheet */}
      <Sheet
        visible={exportSheetOpen}
        onClose={() => setExportSheetOpen(false)}
        title="Export Data Lokal"
        subtitle="Ekspor riwayat transaksi langsung dari perangkat (offline)"
      >
        <View className="gap-4">
          <View className="flex-row gap-2">
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onPress={() => applyRangePreset('month')}
            >
              <Text>Bulan Ini</Text>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onPress={() => applyRangePreset('30d')}
            >
              <Text>30 Hari</Text>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onPress={() => applyRangePreset('year')}
            >
              <Text>Tahun Ini</Text>
            </Button>
          </View>

          <View className="flex-row gap-3">
            <View className="flex-1">
              <Text className="mb-1 text-xs text-muted-foreground">
                Dari Tanggal (YYYY-MM-DD)
              </Text>
              <Input
                value={startDate}
                onChangeText={setCustomStartDate}
                placeholder="2026-01-01"
              />
            </View>
            <View className="flex-1">
              <Text className="mb-1 text-xs text-muted-foreground">
                Sampai Tanggal
              </Text>
              <Input
                value={endDate}
                onChangeText={setCustomEndDate}
                placeholder="2026-01-31"
              />
            </View>
          </View>

          <View className="gap-2.5 pt-1">
            <Button
              disabled={exporting}
              onPress={() => handleExport('csv')}
            >
              <View className="flex-row items-center gap-2">
                <FileSpreadsheet size={16} color={THEME.primaryForeground} />
                <Text className="text-sm font-semibold text-primary-foreground">
                  Export CSV / Excel
                </Text>
              </View>
            </Button>

            <Button
              variant="secondary"
              disabled={exporting}
              onPress={() => handleExport('pdf')}
            >
              <View className="flex-row items-center gap-2">
                <FileText size={16} color={THEME.foreground} />
                <Text className="text-sm font-semibold text-foreground">
                  Export Laporan PDF
                </Text>
              </View>
            </Button>
          </View>
        </View>
      </Sheet>
    </View>
  );
}
