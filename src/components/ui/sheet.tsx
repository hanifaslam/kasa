import * as React from 'react';
import {
  Modal,
  Pressable,
  View,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { cn } from '@/lib/utils';
import { Text } from '@/components/ui/text';
import { THEME } from '@/lib/theme';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}

export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  className,
}: SheetProps) {
  const insets = useSafeAreaInsets();

  if (!visible) return null;

  const bottomPadding = Math.max(insets.bottom + 24, 32);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1 justify-end bg-black/75"
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          className={cn(
            'max-h-[88%] rounded-t-2xl border-t border-border bg-[#141416] px-5 pt-3',
            className
          )}
        >
          <View className="mb-3 items-center">
            <View className="h-1 w-10 rounded-full bg-border" />
          </View>
          {(title || subtitle) && (
            <View className="mb-4 flex-row items-start justify-between">
              <View className="flex-1 pr-3">
                {title ? (
                  <Text className="text-lg font-semibold text-foreground">
                    {title}
                  </Text>
                ) : null}
                {subtitle ? (
                  <Text className="mt-0.5 text-xs text-muted-foreground">
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                className="h-8 w-8 items-center justify-center rounded-full bg-secondary"
              >
                <X size={16} color={THEME.foreground} />
              </Pressable>
            </View>
          )}
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: bottomPadding }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
