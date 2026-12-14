import * as React from 'react';
import {
  Pressable,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { cn } from '@/lib/utils';
import { THEME } from '@/lib/theme';
import { Text } from '@/components/ui/text';
import { formatNumberInput } from '@/lib/format';

export interface InputProps extends TextInputProps {
  className?: string;
  containerClassName?: string;
  label?: string;
  error?: string | null;
  leftAdornment?: React.ReactNode;
  rightAdornment?: React.ReactNode;
}

export type TextInputRef = React.ComponentRef<typeof TextInput>;

export const Input = React.forwardRef<TextInputRef, InputProps>(function Input(
  {
    className,
    containerClassName,
    label,
    error,
    leftAdornment,
    rightAdornment,
    placeholderTextColor,
    onFocus,
    onBlur,
    ...props
  },
  ref
) {
  const [focused, setFocused] = React.useState(false);

  return (
    <View className={cn('w-full', containerClassName)}>
      {label ? (
        <Text className="mb-1.5 text-xs font-medium text-muted-foreground">
          {label}
        </Text>
      ) : null}
      <View
        className={cn(
          'h-12 w-full flex-row items-center rounded-md border bg-[#141416] px-3.5',
          error
            ? 'border-expense'
            : focused
              ? 'border-[#71717A]'
              : 'border-border'
        )}
      >
        {leftAdornment ? <View className="mr-2">{leftAdornment}</View> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={placeholderTextColor ?? '#636366'}
          selectionColor={THEME.primary}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          className={cn('flex-1 text-sm text-foreground', className)}
          {...props}
        />
        {rightAdornment ? <View className="ml-2">{rightAdornment}</View> : null}
      </View>
      {error ? (
        <Text className="mt-1.5 text-xs text-expense">{error}</Text>
      ) : null}
    </View>
  );
});

export interface PasswordInputProps
  extends Omit<InputProps, 'secureTextEntry' | 'rightAdornment'> {
  defaultVisible?: boolean;
}

export const PasswordInput = React.forwardRef<TextInputRef, PasswordInputProps>(
  function PasswordInput({ defaultVisible = false, ...props }, ref) {
    const [visible, setVisible] = React.useState(defaultVisible);

    return (
      <Input
        ref={ref}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        rightAdornment={
          <Pressable
            onPress={() => setVisible((v) => !v)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={
              visible ? 'Sembunyikan password' : 'Lihat password'
            }
            className="h-8 w-8 items-center justify-center rounded-full"
          >
            {visible ? (
              <EyeOff size={17} color={THEME.foreground} strokeWidth={1.8} />
            ) : (
              <Eye size={17} color={THEME.mutedForeground} strokeWidth={1.8} />
            )}
          </Pressable>
        }
        {...props}
      />
    );
  }
);

export interface CurrencyInputProps
  extends Omit<InputProps, 'value' | 'onChangeText' | 'keyboardType' | 'leftAdornment'> {
  value: string;
  onChangeValue: (rawDigits: string) => void;
}

export const CurrencyInput = React.forwardRef<TextInputRef, CurrencyInputProps>(
  function CurrencyInput(
    { value, onChangeValue, placeholder = '0', ...props },
    ref
  ) {
    const digitsOnly = value.replace(/\D/g, '');
    const displayValue = digitsOnly.length > 0 ? formatNumberInput(digitsOnly) : '';

    return (
      <Input
        ref={ref}
        value={displayValue}
        onChangeText={(text) => {
          const next = text.replace(/\D/g, '').slice(0, 12);
          onChangeValue(next);
        }}
        keyboardType="number-pad"
        placeholder={placeholder}
        style={{ fontVariant: ['tabular-nums'] }}
        leftAdornment={
          <Text className="text-sm font-medium text-muted-foreground">Rp</Text>
        }
        {...props}
      />
    );
  }
);
