import * as React from 'react';
import { Text as RNText, type TextProps } from 'react-native';
import * as Slot from '@rn-primitives/slot';
import { cn } from '@/lib/utils';

export const TextClassContext = React.createContext<string | undefined>(undefined);

export interface AppTextProps extends TextProps {
  asChild?: boolean;
  tabular?: boolean;
  className?: string;
}

export function Text({
  className,
  asChild = false,
  tabular = false,
  style,
  ...props
}: AppTextProps) {
  const textClass = React.useContext(TextClassContext);
  const Component = asChild ? Slot.Text : RNText;
  return (
    <Component
      className={cn('text-base text-foreground', textClass, className)}
      style={[tabular ? { fontVariant: ['tabular-nums'] } : undefined, style]}
      {...props}
    />
  );
}
