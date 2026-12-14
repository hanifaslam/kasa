import * as React from 'react';
import { Modal, Pressable, View } from 'react-native';
import { cn } from '@/lib/utils';
import { Text } from '@/components/ui/text';

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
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
    >
      <View className="flex-1 items-center justify-center bg-black/75 px-6">
        <Pressable
          className="absolute inset-0"
          onPress={() => onOpenChange(false)}
        />
        <View
          className={cn(
            'w-full max-w-sm rounded-xl border border-border bg-card p-5',
            className
          )}
        >
          <Text className="text-base font-semibold text-foreground">
            {title}
          </Text>
          {description ? (
            <Text className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {description}
            </Text>
          ) : null}
          {children ? <View className="mt-4">{children}</View> : null}
          {footer ? (
            <View className="mt-5 flex-row justify-end gap-2">{footer}</View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}
