import * as React from 'react';
import { Pressable, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { THEME } from '@/lib/theme';
import { toISODateKey } from '@/lib/format';

interface DatePickerSheetProps {
  visible: boolean;
  valueISO: string;
  onSelect: (isoDate: string) => void;
  onClose: () => void;
  allowFuture?: boolean;
  title?: string;
}

const WEEKDAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function buildDateISO(year: number, monthIndex: number, day: number): string {
  const now = new Date();
  if (
    now.getFullYear() === year &&
    now.getMonth() === monthIndex &&
    now.getDate() === day
  ) {
    return now.toISOString();
  }
  // Local noon ensures UTC ISO string keeps the exact same calendar date in UTC+7..UTC+9
  return new Date(year, monthIndex, day, 12, 0, 0, 0).toISOString();
}

function daysAgoISO(daysAgo: number): string {
  const d = new Date();
  if (daysAgo === 0) return d.toISOString();
  d.setDate(d.getDate() - daysAgo);
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate(),
    12,
    0,
    0,
    0
  ).toISOString();
}

export function DatePickerSheet({
  visible,
  valueISO,
  onSelect,
  onClose,
  allowFuture = false,
  title = 'Pilih Tanggal Transaksi',
}: DatePickerSheetProps) {
  const selectedDate = React.useMemo(() => {
    const parsed = new Date(valueISO);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }, [valueISO]);

  const [viewCursor, setViewCursor] = React.useState<{
    year: number;
    month: number;
  } | null>(null);

  const viewYear = viewCursor?.year ?? selectedDate.getFullYear();
  const viewMonth = viewCursor?.month ?? selectedDate.getMonth();

  const handleClose = () => {
    setViewCursor(null);
    onClose();
  };

  const today = React.useMemo(() => new Date(), []);
  const todayKey = toISODateKey(today.toISOString());
  const selectedKey = toISODateKey(selectedDate.toISOString());

  const isAtCurrentMonth =
    viewYear === today.getFullYear() && viewMonth === today.getMonth();

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    if (
      !allowFuture &&
      (next.getFullYear() > today.getFullYear() ||
        (next.getFullYear() === today.getFullYear() &&
          next.getMonth() > today.getMonth()))
    ) {
      return;
    }
    setViewCursor({ year: next.getFullYear(), month: next.getMonth() });
  };

  const cells = React.useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: (number | null)[] = [];
    for (let i = 0; i < firstDayWeekday; i++) list.push(null);
    for (let d = 1; d <= totalDays; d++) list.push(d);
    while (list.length % 7 !== 0) list.push(null);
    return list;
  }, [viewYear, viewMonth]);

  const handleQuickPick = (daysAgo: number) => {
    onSelect(daysAgoISO(daysAgo));
    handleClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={handleClose}
      title={title}
      subtitle="Pilih hari ini, kemarin, atau tanggal sebelumnya"
    >
      <View className="gap-4">
        {/* 1-Tap Backdate Shortcuts */}
        <View className="flex-row gap-2">
          {[
            { label: 'Hari Ini', daysAgo: 0 },
            { label: 'Kemarin', daysAgo: 1 },
            { label: '2 Hari Lalu', daysAgo: 2 },
            { label: '3 Hari Lalu', daysAgo: 3 },
          ].map((preset) => {
            const targetKey = toISODateKey(daysAgoISO(preset.daysAgo));
            const active = selectedKey === targetKey;
            return (
              <Pressable
                key={preset.label}
                onPress={() => handleQuickPick(preset.daysAgo)}
                className={`flex-1 items-center rounded-lg border py-2 ${
                  active
                    ? 'border-primary bg-primary'
                    : 'border-border bg-card'
                }`}
              >
                <Text
                  className={`text-[11px] font-semibold ${
                    active ? 'text-primary-foreground' : 'text-foreground'
                  }`}
                >
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Calendar Card */}
        <View className="rounded-xl border border-border bg-card p-3.5">
          {/* Month Header */}
          <View className="mb-3 flex-row items-center justify-between">
            <Pressable
              onPress={() => shiftMonth(-1)}
              hitSlop={10}
              className="h-8 w-8 items-center justify-center rounded-full border border-border bg-[#141416]"
            >
              <ChevronLeft size={16} color={THEME.foreground} />
            </Pressable>

            <Text className="text-sm font-semibold text-foreground">
              {MONTHS_ID[viewMonth]} {viewYear}
            </Text>

            <Pressable
              onPress={() => shiftMonth(1)}
              disabled={!allowFuture && isAtCurrentMonth}
              hitSlop={10}
              className={`h-8 w-8 items-center justify-center rounded-full border border-border bg-[#141416] ${
                !allowFuture && isAtCurrentMonth ? 'opacity-30' : ''
              }`}
            >
              <ChevronRight size={16} color={THEME.foreground} />
            </Pressable>
          </View>

          {/* Weekday Labels */}
          <View className="mb-1.5 flex-row">
            {WEEKDAYS.map((wd) => (
              <View key={wd} className="flex-1 items-center py-1">
                <Text className="text-[11px] font-medium text-muted-foreground">
                  {wd}
                </Text>
              </View>
            ))}
          </View>

          {/* Day Grid */}
          <View className="gap-1">
            {Array.from({ length: cells.length / 7 }).map((_, rowIdx) => (
              <View key={rowIdx} className="flex-row">
                {cells.slice(rowIdx * 7, rowIdx * 7 + 7).map((day, colIdx) => {
                  if (!day) {
                    return <View key={colIdx} className="h-10 flex-1" />;
                  }

                  const cellISO = buildDateISO(viewYear, viewMonth, day);
                  const cellKey = toISODateKey(cellISO);
                  const isFuture = !allowFuture && cellKey > todayKey;
                  const isSelected = cellKey === selectedKey;
                  const isToday = cellKey === todayKey;

                  return (
                    <Pressable
                      key={colIdx}
                      disabled={isFuture}
                      onPress={() => {
                        onSelect(cellISO);
                        handleClose();
                      }}
                      className="h-10 flex-1 items-center justify-center"
                    >
                      <View
                        className={`h-9 w-9 items-center justify-center rounded-full ${
                          isSelected
                            ? 'bg-primary'
                            : isToday
                              ? 'border border-border bg-[#242428]'
                              : 'bg-transparent'
                        }`}
                      >
                        <Text
                          tabular
                          className={`text-xs ${
                            isSelected
                              ? 'font-bold text-primary-foreground'
                              : isFuture
                                ? 'text-muted-foreground/30'
                                : 'font-medium text-foreground'
                          }`}
                        >
                          {day}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      </View>
    </Sheet>
  );
}
