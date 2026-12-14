import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { TextClassContext } from '@/components/ui/text';

const badgeVariants = cva(
  'flex-row items-center rounded-full px-2.5 py-0.5 self-start border',
  {
    variants: {
      variant: {
        default: 'bg-primary border-primary',
        secondary: 'bg-secondary border-border',
        outline: 'bg-transparent border-border',
        income: 'bg-[#4ADE80]/15 border-[#4ADE80]/30',
        expense: 'bg-[#F87171]/15 border-[#F87171]/30',
        warning: 'bg-[#FBBF24]/15 border-[#FBBF24]/30',
      },
    },
    defaultVariants: {
      variant: 'secondary',
    },
  }
);

const badgeTextVariants = cva('text-[11px] font-medium', {
  variants: {
    variant: {
      default: 'text-primary-foreground',
      secondary: 'text-foreground',
      outline: 'text-muted-foreground',
      income: 'text-income',
      expense: 'text-expense',
      warning: 'text-warning',
    },
  },
  defaultVariants: {
    variant: 'secondary',
  },
});

export interface BadgeProps
  extends ViewProps,
    VariantProps<typeof badgeVariants> {
  className?: string;
}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <TextClassContext.Provider value={badgeTextVariants({ variant })}>
      <View className={cn(badgeVariants({ variant }), className)} {...props} />
    </TextClassContext.Provider>
  );
}
