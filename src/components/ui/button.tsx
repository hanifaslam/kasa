import * as React from 'react';
import {
  Platform,
  Pressable,
  TouchableOpacity,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { TextClassContext } from '@/components/ui/text';

const buttonVariants = cva(
  'flex-row items-center justify-center rounded-md overflow-hidden',
  {
    variants: {
      variant: {
        default: 'bg-primary',
        secondary: 'bg-secondary border border-border',
        outline: 'border border-border bg-transparent',
        ghost: 'bg-transparent',
        destructive: 'bg-expense/15 border border-expense/30',
      },
      size: {
        default: 'h-12 px-4 py-2.5',
        sm: 'h-9 px-3 rounded-sm',
        lg: 'h-14 px-6 rounded-lg',
        icon: 'h-10 w-10 rounded-full',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

const buttonTextVariants = cva('text-sm font-semibold', {
  variants: {
    variant: {
      default: 'text-primary-foreground',
      secondary: 'text-foreground',
      outline: 'text-foreground',
      ghost: 'text-foreground',
      destructive: 'text-expense',
    },
    size: {
      default: 'text-sm',
      sm: 'text-xs',
      lg: 'text-base',
      icon: 'text-sm',
    },
  },
  defaultVariants: {
    variant: 'default',
    size: 'default',
  },
});

export interface ButtonProps extends VariantProps<typeof buttonVariants> {
  className?: string;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean | null;
  onPress?: (event: GestureResponderEvent) => void;
  children?: React.ReactNode;
  accessibilityLabel?: string;
}

const LIGHT_RIPPLE = {
  color: 'rgba(255, 255, 255, 0.16)',
  borderless: false,
  foreground: true,
};

const DARK_RIPPLE = {
  color: 'rgba(0, 0, 0, 0.14)',
  borderless: false,
  foreground: true,
};

export function Button({
  className,
  variant,
  size,
  disabled,
  onPress,
  style,
  children,
  accessibilityLabel,
}: ButtonProps) {
  const textClass = buttonTextVariants({ variant, size });
  const containerClass = cn(
    buttonVariants({ variant, size }),
    disabled && 'opacity-40',
    className
  );

  if (Platform.OS === 'android') {
    const isPrimary = !variant || variant === 'default';
    return (
      <TextClassContext.Provider value={textClass}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          disabled={Boolean(disabled)}
          onPress={onPress}
          android_ripple={isPrimary ? DARK_RIPPLE : LIGHT_RIPPLE}
          className={containerClass}
          style={style}
        >
          {children}
        </Pressable>
      </TextClassContext.Provider>
    );
  }

  return (
    <TextClassContext.Provider value={textClass}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        disabled={Boolean(disabled)}
        onPress={onPress}
        activeOpacity={0.72}
        delayPressIn={0}
        className={containerClass}
        style={style}
      >
        {children}
      </TouchableOpacity>
    </TextClassContext.Provider>
  );
}
