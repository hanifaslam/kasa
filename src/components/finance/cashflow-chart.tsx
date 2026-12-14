import * as React from 'react';
import { Dimensions, View } from 'react-native';
import Svg, { Rect, Line, Text as SvgText } from 'react-native-svg';
import type { DailyCashflowPoint } from '@/lib/finance';
import { Text } from '@/components/ui/text';
import { THEME } from '@/lib/theme';

interface CashflowChartProps {
  data: DailyCashflowPoint[];
  height?: number;
}

const INITIAL_CHART_WIDTH = Math.max(
  240,
  Math.round(Dimensions.get('window').width - 64)
);

export const CashflowChart = React.memo(function CashflowChart({
  data,
  height = 160,
}: CashflowChartProps) {
  const [chartWidth, setChartWidth] = React.useState(INITIAL_CHART_WIDTH);

  // Bucket into ~15 two-day bars for clean mobile legibility
  const buckets = React.useMemo(() => {
    const result: { label: string; income: number; expense: number }[] = [];
    const step = data.length > 16 ? 2 : 1;
    for (let i = 0; i < data.length; i += step) {
      const slice = data.slice(i, i + step);
      result.push({
        label: String(slice[0].day),
        income: slice.reduce((s, p) => s + p.income, 0),
        expense: slice.reduce((s, p) => s + p.expense, 0),
      });
    }
    return result;
  }, [data]);

  const maxValue = React.useMemo(() => {
    const m = buckets.reduce(
      (acc, b) => Math.max(acc, b.income, b.expense),
      0
    );
    return m > 0 ? m : 1;
  }, [buckets]);

  const hasData = buckets.some((b) => b.income > 0 || b.expense > 0);
  const padBottom = 22;
  const padTop = 8;
  const usableHeight = height - padBottom - padTop;
  const groupWidth = buckets.length > 0 ? chartWidth / buckets.length : 20;
  const barWidth = Math.max(3, Math.min(8, groupWidth * 0.32));

  return (
    <View
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 0 && Math.abs(w - chartWidth) > 2) {
          setChartWidth(w);
        }
      }}
    >
      {!hasData ? (
        <View
          style={{ height }}
          className="items-center justify-center rounded-md border border-dashed border-border bg-[#121214]"
        >
          <Text className="text-xs text-muted-foreground">
            Belum ada arus kas di bulan ini
          </Text>
        </View>
      ) : (
        <Svg width={chartWidth} height={height}>
          {[0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padTop + usableHeight * (1 - ratio);
            return (
              <Line
                key={ratio}
                x1={0}
                y1={y}
                x2={chartWidth}
                y2={y}
                stroke={THEME.border}
                strokeDasharray="3 4"
                strokeWidth={0.8}
              />
            );
          })}

          {buckets.map((bucket, idx) => {
            const cx = idx * groupWidth + groupWidth / 2;
            const incH =
              bucket.income > 0
                ? Math.max(3, (bucket.income / maxValue) * usableHeight)
                : 0;
            const expH =
              bucket.expense > 0
                ? Math.max(3, (bucket.expense / maxValue) * usableHeight)
                : 0;

            return (
              <React.Fragment key={bucket.label}>
                {incH > 0 ? (
                  <Rect
                    x={cx - barWidth - 1}
                    y={padTop + usableHeight - incH}
                    width={barWidth}
                    height={incH}
                    rx={2}
                    fill={THEME.income}
                    fillOpacity={0.85}
                  />
                ) : null}
                {expH > 0 ? (
                  <Rect
                    x={cx + 1}
                    y={padTop + usableHeight - expH}
                    width={barWidth}
                    height={expH}
                    rx={2}
                    fill={THEME.expense}
                    fillOpacity={0.85}
                  />
                ) : null}
                {idx % 3 === 0 ? (
                  <SvgText
                    x={cx}
                    y={height - 4}
                    fontSize={10}
                    fill={THEME.mutedForeground}
                    textAnchor="middle"
                  >
                    {bucket.label}
                  </SvgText>
                ) : null}
              </React.Fragment>
            );
          })}
        </Svg>
      )}

      <View className="mt-2 flex-row items-center justify-end gap-4">
        <View className="flex-row items-center gap-1.5">
          <View className="h-2 w-2 rounded-full bg-income" />
          <Text className="text-[11px] text-muted-foreground">Pemasukan</Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <View className="h-2 w-2 rounded-full bg-expense" />
          <Text className="text-[11px] text-muted-foreground">Pengeluaran</Text>
        </View>
      </View>
    </View>
  );
});
