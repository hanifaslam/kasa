import * as React from 'react';
import { View } from 'react-native';
import * as ProgressPrimitive from '@rn-primitives/progress';
import { cn } from '@/lib/utils';

export type ProgressTone = 'default' | 'income' | 'warning' | 'exceeded';

export interface ProgressProps {
  value?: number | null;
  max?: number;
  tone?: ProgressTone;
  className?: string;
  indicatorClassName?: string;
}

const toneClasses: Record<ProgressTone, string> = {
  default: 'bg-foreground',
  income: 'bg-income',
  warning: 'bg-warning',
  exceeded: 'bg-expense',
};

export function Progress({
  value = 0,
  max = 100,
  tone = 'default',
  className,
  indicatorClassName,
}: ProgressProps) {
  const safeVal = Math.max(0, Math.min(value ?? 0, max));
  const pct = max > 0 ? (safeVal / max) * 100 : 0;

  return (
    <ProgressPrimitive.Root
      value={safeVal}
      max={max}
      className={cn(
        'relative h-2 w-full overflow-hidden rounded-full bg-secondary',
        className
      )}
    >
      <ProgressPrimitive.Indicator asChild>
        <View
          className={cn('h-full rounded-full', toneClasses[tone], indicatorClassName)}
          style={{ width: `${pct}%` }}
        />
      </ProgressPrimitive.Indicator>
    </ProgressPrimitive.Root>
  );
}
