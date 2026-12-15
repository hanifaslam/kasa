import * as React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react-native';
import { cn } from '@/lib/utils';
import { Text } from '@/components/ui/text';
import { THEME } from '@/lib/theme';

export type DialogTone = 'default' | 'destructive' | 'success';

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  tone?: DialogTone;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  tone = 'default',
  children,
  footer,
  className,
}: DialogProps) {
  if (!open) return null;

  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={() => onOpenChange(false)}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View className="flex-1 items-center justify-center bg-black/80 px-6">
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => onOpenChange(false)}
        />
        <View
          className={cn(
            'w-full max-w-sm rounded-2xl border border-border bg-[#18181B] p-5',
            className
          )}
        >
          {tone !== 'default' ? (
            <View
              className={cn(
                'mb-3 h-10 w-10 items-center justify-center rounded-full border',
                tone === 'destructive'
                  ? 'border-expense/30 bg-expense/15'
                  : 'border-income/30 bg-income/15'
              )}
            >
              {tone === 'destructive' ? (
                <AlertTriangle size={18} color={THEME.expense} strokeWidth={2} />
              ) : tone === 'success' ? (
                <CheckCircle2 size={18} color={THEME.income} strokeWidth={2} />
              ) : (
                <Info size={18} color={THEME.foreground} strokeWidth={2} />
              )}
            </View>
          ) : null}

          <Text className="text-base font-semibold tracking-tight text-foreground">
            {title}
          </Text>
          {description ? (
            <Text className="mt-1.5 text-xs leading-5 text-muted-foreground">
              {description}
            </Text>
          ) : null}
          {children ? <View className="mt-4">{children}</View> : null}
          {footer ? (
            <View className="mt-5 flex-row gap-2.5">{footer}</View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}
