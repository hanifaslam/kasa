import * as React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { KasaLogoMark } from '@/components/ui/kasa-logo';
import { Text } from '@/components/ui/text';
import { THEME } from '@/lib/theme';

interface AnimatedSplashProps {
  isAppReady: boolean;
  onAnimationComplete: () => void;
}

const MIN_SPLASH_MS = 1050;

export function AnimatedSplash({
  isAppReady,
  onAnimationComplete,
}: AnimatedSplashProps) {
  const [minTimeElapsed, setMinTimeElapsed] = React.useState(false);
  const exitStartedRef = React.useRef(false);

  // Choreographed UI-thread animation values
  const containerOpacity = useSharedValue(1);
  const containerScale = useSharedValue(1);

  const badgeScale = useSharedValue(0.82);
  const badgeOpacity = useSharedValue(0);

  const ringScale = useSharedValue(0.75);
  const ringOpacity = useSharedValue(0);

  const dotHaloScale = useSharedValue(0.5);
  const dotHaloOpacity = useSharedValue(0);

  const wordmarkOpacity = useSharedValue(0);
  const wordmarkY = useSharedValue(12);

  const taglineOpacity = useSharedValue(0);
  const taglineY = useSharedValue(8);

  const hairlineWidth = useSharedValue(0);

  React.useEffect(() => {
    // 1. Monogram badge spring-in
    badgeOpacity.set(
      withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) })
    );
    badgeScale.set(
      withSpring(1, {
        damping: 15,
        stiffness: 170,
        mass: 0.9,
      })
    );

    // 2. Subtle ambient ring expansion behind logo
    ringOpacity.set(
      withDelay(
        80,
        withTiming(0.65, { duration: 420, easing: Easing.out(Easing.cubic) })
      )
    );
    ringScale.set(
      withDelay(
        80,
        withTiming(1.18, { duration: 680, easing: Easing.out(Easing.cubic) })
      )
    );

    // 3. Signature sage dot soft pulse halo
    dotHaloOpacity.set(
      withDelay(
        220,
        withTiming(0.45, { duration: 160 }, () => {
          dotHaloOpacity.set(
            withTiming(0, { duration: 460, easing: Easing.out(Easing.quad) })
          );
        })
      )
    );
    dotHaloScale.set(
      withDelay(
        220,
        withTiming(2.1, { duration: 620, easing: Easing.out(Easing.cubic) })
      )
    );

    // 4. Wordmark & tagline glide up smoothly
    wordmarkOpacity.set(
      withDelay(
        240,
        withTiming(1, { duration: 340, easing: Easing.out(Easing.cubic) })
      )
    );
    wordmarkY.set(
      withDelay(
        240,
        withTiming(0, { duration: 360, easing: Easing.out(Easing.cubic) })
      )
    );

    taglineOpacity.set(
      withDelay(
        380,
        withTiming(1, { duration: 340, easing: Easing.out(Easing.cubic) })
      )
    );
    taglineY.set(
      withDelay(
        380,
        withTiming(0, { duration: 340, easing: Easing.out(Easing.cubic) })
      )
    );

    // 5. Minimalist accent hairline sweep
    hairlineWidth.set(
      withDelay(
        320,
        withTiming(32, { duration: 420, easing: Easing.out(Easing.cubic) })
      )
    );

    const timer = setTimeout(() => {
      setMinTimeElapsed(true);
    }, MIN_SPLASH_MS);

    return () => clearTimeout(timer);
  }, [
    badgeOpacity,
    badgeScale,
    dotHaloOpacity,
    dotHaloScale,
    hairlineWidth,
    ringOpacity,
    ringScale,
    taglineOpacity,
    taglineY,
    wordmarkOpacity,
    wordmarkY,
  ]);

  // Smooth exit dissolve once BOTH app is hydrated AND entrance finished
  React.useEffect(() => {
    if (!isAppReady || !minTimeElapsed || exitStartedRef.current) return;
    exitStartedRef.current = true;

    containerScale.set(
      withTiming(1.045, { duration: 280, easing: Easing.out(Easing.cubic) })
    );
    containerOpacity.set(
      withTiming(
        0,
        { duration: 280, easing: Easing.out(Easing.cubic) },
        (finished) => {
          if (finished) {
            scheduleOnRN(onAnimationComplete);
          }
        }
      )
    );
  }, [
    containerOpacity,
    containerScale,
    isAppReady,
    minTimeElapsed,
    onAnimationComplete,
  ]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
    transform: [{ scale: containerScale.value }],
  }));

  const badgeStyle = useAnimatedStyle(() => ({
    opacity: badgeOpacity.value,
    transform: [{ scale: badgeScale.value }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.value,
    transform: [{ scale: ringScale.value }],
  }));

  const dotHaloStyle = useAnimatedStyle(() => ({
    opacity: dotHaloOpacity.value,
    transform: [{ scale: dotHaloScale.value }],
  }));

  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmarkOpacity.value,
    transform: [{ translateY: wordmarkY.value }],
  }));

  const taglineStyle = useAnimatedStyle(() => ({
    opacity: taglineOpacity.value,
    transform: [{ translateY: taglineY.value }],
  }));

  const hairlineStyle = useAnimatedStyle(() => ({
    width: hairlineWidth.value,
  }));

  return (
    <Animated.View
      pointerEvents="auto"
      style={[styles.overlay, containerStyle]}
    >
      <View style={styles.center}>
        {/* Ambient precision ring */}
        <View style={styles.logoStage}>
          <Animated.View style={[styles.ambientRing, ringStyle]} />

          {/* Monogram container */}
          <Animated.View style={[styles.logoTile, badgeStyle]}>
            <KasaLogoMark size={64} />
            {/* Soft sage glow positioned behind the '.' dot */}
            <Animated.View
              pointerEvents="none"
              style={[styles.dotHalo, dotHaloStyle]}
            />
          </Animated.View>
        </View>

        {/* Brand Wordmark */}
        <Animated.View style={[styles.wordmarkWrap, wordmarkStyle]}>
          <Text className="text-2xl font-bold tracking-tight text-foreground">
            Kasa
          </Text>
        </Animated.View>

        {/* Precision expanding hairline */}
        <Animated.View style={[styles.hairline, hairlineStyle]} />

        {/* Subtle minimalist tagline */}
        <Animated.View style={taglineStyle}>
          <Text className="mt-3 text-xs tracking-wide text-muted-foreground">
            Catat cepat, kendali penuh.
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: THEME.background,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10000,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoStage: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ambientRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  logoTile: {
    width: 88,
    height: 88,
    borderRadius: 24,
    backgroundColor: '#141416',
    borderWidth: 1,
    borderColor: THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  dotHalo: {
    position: 'absolute',
    right: 20,
    bottom: 21,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: THEME.income,
  },
  wordmarkWrap: {
    marginTop: 18,
  },
  hairline: {
    marginTop: 10,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(74, 222, 128, 0.7)',
  },
});
