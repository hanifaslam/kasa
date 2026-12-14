import * as React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text as RNText,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Delete } from 'lucide-react-native';
import { THEME } from '@/lib/theme';

interface NumpadProps {
  onDigit: (value: string) => void;
  onBackspace: () => void;
  onClear: () => void;
}

const KEYS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['000', '0', 'BACKSPACE'],
] as const;

type KeyValue = (typeof KEYS)[number][number];

interface NumpadKeyProps {
  keyValue: KeyValue;
  onDigit: (value: string) => void;
  onBackspace: () => void;
  onClear: () => void;
}

const LONG_PRESS_CLEAR_MS = 420;
const ANDROID_RIPPLE = {
  color: 'rgba(255, 255, 255, 0.18)',
  borderless: false,
  foreground: true,
};
const IS_ANDROID = Platform.OS === 'android';

const NumpadKey = React.memo(function NumpadKey({
  keyValue,
  onDigit,
  onBackspace,
  onClear,
}: NumpadKeyProps) {
  const isBackspace = keyValue === 'BACKSPACE';
  const clearTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (clearTimerRef.current) {
        clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  const handlePressIn = React.useCallback(() => {
    if (isBackspace) {
      onBackspace();
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
      clearTimerRef.current = setTimeout(() => {
        onClear();
        if (Platform.OS === 'ios') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        }
        clearTimerRef.current = null;
      }, LONG_PRESS_CLEAR_MS);
    } else {
      onDigit(keyValue);
    }

    // iOS Taptic Engine is hardware non-blocking; skip rapid Vibrator IPC on Android
    if (Platform.OS === 'ios') {
      Haptics.selectionAsync().catch(() => {});
    }
  }, [isBackspace, keyValue, onBackspace, onClear, onDigit]);

  const handlePressOut = React.useCallback(() => {
    if (clearTimerRef.current) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
  }, []);

  // On Android, passing a static style + android_ripple gives 0ms RenderThread
  // feedback with ZERO React re-renders on pressIn/pressOut.
  const pressableStyle = IS_ANDROID
    ? styles.keySurface
    : ({ pressed }: { pressed: boolean }) => [
        styles.keySurface,
        pressed && styles.keyPressed,
      ];

  return (
    <View style={styles.keyWrapper}>
      <Pressable
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        android_ripple={IS_ANDROID ? ANDROID_RIPPLE : undefined}
        style={pressableStyle}
        accessibilityRole="button"
        accessibilityLabel={isBackspace ? 'Hapus angka' : `Angka ${keyValue}`}
      >
        {isBackspace ? (
          <Delete size={21} color={THEME.foreground} strokeWidth={1.8} />
        ) : (
          <RNText
            style={
              keyValue === '000' ? styles.tripleZeroText : styles.digitText
            }
          >
            {keyValue}
          </RNText>
        )}
      </Pressable>
    </View>
  );
});

export const Numpad = React.memo(function Numpad({
  onDigit,
  onBackspace,
  onClear,
}: NumpadProps) {
  return (
    <View style={styles.container}>
      {KEYS.map((row, rowIdx) => (
        <View key={rowIdx} style={styles.row}>
          {row.map((keyValue) => (
            <NumpadKey
              key={keyValue}
              keyValue={keyValue}
              onDigit={onDigit}
              onBackspace={onBackspace}
              onClear={onClear}
            />
          ))}
        </View>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  keyWrapper: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  keySurface: {
    height: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(44, 44, 46, 0.8)',
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPressed: {
    backgroundColor: '#2E2E34',
  },
  digitText: {
    fontSize: 23,
    fontWeight: '600',
    color: THEME.foreground,
    fontVariant: ['tabular-nums'],
  },
  tripleZeroText: {
    fontSize: 18,
    fontWeight: '600',
    color: THEME.foreground,
    fontVariant: ['tabular-nums'],
  },
});
