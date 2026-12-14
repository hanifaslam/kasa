import * as React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight, ChevronLeft, CheckCircle2, AlertCircle } from 'lucide-react-native';
import { supabaseSyncAdapter } from '@/services/cloudSync';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { THEME } from '@/lib/theme';
import { Text } from '@/components/ui/text';
import { Button } from '@/components/ui/button';
import { Input, PasswordInput, type TextInputRef } from '@/components/ui/input';
import { KasaLogoMark } from '@/components/ui/kasa-logo';

type ScreenStep = 'welcome' | 'signin' | 'signup';

export default function AuthScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string; from?: string }>();

  const hasCompletedOnboarding = usePreferencesStore(
    (s) => s.hasCompletedOnboarding
  );
  const setHasCompletedOnboarding = usePreferencesStore(
    (s) => s.setHasCompletedOnboarding
  );
  const setCloudSession = usePreferencesStore((s) => s.setCloudSession);
  const setLastSyncedAt = usePreferencesStore((s) => s.setLastSyncedAt);
  const hydrate = useFinanceStore((s) => s.hydrate);

  const initialStep: ScreenStep =
    params.mode === 'signin'
      ? 'signin'
      : params.mode === 'signup'
        ? 'signup'
        : hasCompletedOnboarding
          ? 'signin'
          : 'welcome';

  const [step, setStep] = React.useState<ScreenStep>(initialStep);
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [emailError, setEmailError] = React.useState<string | null>(null);
  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [confirmError, setConfirmError] = React.useState<string | null>(null);
  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const passwordRef = React.useRef<TextInputRef>(null);
  const confirmRef = React.useRef<TextInputRef>(null);

  const cloudConfigured = supabaseSyncAdapter.isConfigured();
  const isOnboardingFlow = !hasCompletedOnboarding && params.from !== 'settings';

  const resetErrors = () => {
    setEmailError(null);
    setPasswordError(null);
    setConfirmError(null);
    setBannerError(null);
    setBannerSuccess(null);
  };

  const handleContinueOffline = () => {
    setHasCompletedOnboarding(true);
    router.replace('/(tabs)');
  };

  const handleBack = () => {
    resetErrors();
    if (isOnboardingFlow && step !== 'welcome') {
      setStep('welcome');
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      handleContinueOffline();
    }
  };

  const validate = (): boolean => {
    resetErrors();
    let valid = true;
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setEmailError('Email wajib diisi.');
      valid = false;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailError('Format email tidak valid.');
      valid = false;
    }

    if (!password) {
      setPasswordError('Password wajib diisi.');
      valid = false;
    } else if (step === 'signup' && password.length < 6) {
      setPasswordError('Password minimal 6 karakter.');
      valid = false;
    }

    if (step === 'signup') {
      if (!confirmPassword) {
        setConfirmError('Ulangi password untuk konfirmasi.');
        valid = false;
      } else if (password !== confirmPassword) {
        setConfirmError('Konfirmasi password tidak cocok.');
        valid = false;
      }
    }

    return valid;
  };

  const handleSubmit = async () => {
    if (!validate()) return;

    if (!cloudConfigured) {
      setBannerError(
        'Server cloud belum tersambung di .env. Kamu tetap bisa lanjut memakai Kasa secara offline.'
      );
      return;
    }

    setLoading(true);
    try {
      if (step === 'signup') {
        const res = await supabaseSyncAdapter.signUp(email.trim(), password);
        if (res.needsEmailConfirmation) {
          setBannerSuccess(
            'Akun berhasil dibuat. Cek inbox email untuk verifikasi, lalu masuk di sini.'
          );
          setStep('signin');
          setConfirmPassword('');
          return;
        }
        if (res.user) {
          setCloudSession(res.user.email);
          setHasCompletedOnboarding(true);
          const report = await supabaseSyncAdapter.sync(res.user.id);
          setLastSyncedAt(report.syncedAt);
          await hydrate();
          router.replace('/(tabs)');
        }
      } else {
        const user = await supabaseSyncAdapter.signIn(email.trim(), password);
        setCloudSession(user.email);
        setHasCompletedOnboarding(true);
        const report = await supabaseSyncAdapter.sync(user.id);
        setLastSyncedAt(report.syncedAt);
        await hydrate();
        if (params.from === 'settings' && router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(tabs)');
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Gagal terhubung. Periksa email, password, dan koneksi internet.';
      setBannerError(msg);
    } finally {
      setLoading(false);
    }
  };

  if (step === 'welcome') {
    return (
      <View
        className="flex-1 justify-between bg-background px-6"
        style={{
          paddingTop: Math.max(insets.top + 32, 56),
          paddingBottom: Math.max(insets.bottom + 24, 36),
        }}
      >
        {/* Minimalist Brand Header */}
        <View>
          <View className="h-14 w-14 items-center justify-center rounded-2xl border border-border bg-card">
            <KasaLogoMark size={36} />
          </View>

          <Text className="mt-8 text-3xl font-bold tracking-tight text-foreground">
            Catat uang masuk &amp; keluar tanpa ribet.
          </Text>
          <Text className="mt-3 text-sm leading-6 text-muted-foreground">
            Dirancang supaya mencatat pengeluaran cukup hitungan detik. Berjalan penuh secara lokal di perangkat, dengan backup cloud opsional kapan pun kamu butuh.
          </Text>

          <View className="mt-8 gap-3 border-t border-border/80 pt-6">
            <View className="flex-row items-center justify-between">
              <Text className="text-xs text-muted-foreground">Kecepatan input</Text>
              <Text className="text-xs font-medium text-foreground">Numpad instan &lt; 3 tap</Text>
            </View>
            <View className="flex-row items-center justify-between">
              <Text className="text-xs text-muted-foreground">Privasi data</Text>
              <Text className="text-xs font-medium text-foreground">Tersimpan lokal (SQLite)</Text>
            </View>
            <View className="flex-row items-center justify-between">
              <Text className="text-xs text-muted-foreground">Backup &amp; Bot</Text>
              <Text className="text-xs font-medium text-foreground">Opsional via akun cloud</Text>
            </View>
          </View>
        </View>

        {/* Clean Dual Actions */}
        <View className="gap-3">
          <Button size="lg" onPress={handleContinueOffline}>
            <View className="flex-row items-center gap-2">
              <Text className="text-sm font-semibold text-primary-foreground">
                Mulai Tanpa Akun
              </Text>
              <ArrowRight size={16} color={THEME.primaryForeground} strokeWidth={2.2} />
            </View>
          </Button>

          <Button
            size="lg"
            variant="secondary"
            onPress={() => {
              resetErrors();
              setStep('signup');
            }}
          >
            <Text className="text-sm font-semibold text-foreground">
              Daftar Akun Baru
            </Text>
          </Button>

          <Pressable
            onPress={() => {
              resetErrors();
              setStep('signin');
            }}
            hitSlop={10}
            className="items-center py-2"
          >
            <Text className="text-xs text-muted-foreground">
              Sudah punya akun?{' '}
              <Text className="text-xs font-semibold text-foreground">
                Masuk
              </Text>
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1 bg-background"
      style={{ paddingTop: insets.top }}
    >
      {/* Top Navigation */}
      <View className="flex-row items-center justify-between px-4 py-3">
        <Pressable
          onPress={handleBack}
          hitSlop={12}
          accessibilityLabel="Kembali"
          className="h-9 w-9 items-center justify-center rounded-full border border-border bg-card"
        >
          <ChevronLeft size={18} color={THEME.foreground} />
        </Pressable>

        {isOnboardingFlow ? (
          <Pressable onPress={handleContinueOffline} hitSlop={10}>
            <Text className="text-xs font-medium text-muted-foreground">
              Lewati dulu
            </Text>
          </Pressable>
        ) : (
          <View className="w-9" />
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 24,
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom + 32, 40),
        }}
      >
        <Text className="text-2xl font-bold tracking-tight text-foreground">
          {step === 'signup' ? 'Buat akun Kasa' : 'Masuk ke Kasa'}
        </Text>
        <Text className="mt-1.5 text-sm text-muted-foreground">
          {step === 'signup'
            ? 'Aktifkan backup otomatis antar perangkat dan sinkronisasi Telegram Bot.'
            : 'Sinkronkan riwayat transaksi lokal dan backup cloud kamu.'}
        </Text>

        {/* Mode Switcher */}
        <View className="mt-6 flex-row rounded-lg border border-border bg-[#141416] p-1">
          {(
            [
              { key: 'signin', label: 'Masuk' },
              { key: 'signup', label: 'Daftar' },
            ] as const
          ).map((tab) => {
            const active = step === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => {
                  resetErrors();
                  setStep(tab.key);
                }}
                className={`flex-1 items-center rounded-md py-2 ${
                  active ? 'bg-primary' : 'bg-transparent'
                }`}
              >
                <Text
                  className={`text-xs font-semibold ${
                    active ? 'text-primary-foreground' : 'text-muted-foreground'
                  }`}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Inline Status Banners */}
        {bannerError ? (
          <View className="mt-4 flex-row items-start gap-2.5 rounded-lg border border-expense/40 bg-expense/10 p-3">
            <AlertCircle size={16} color={THEME.expense} style={{ marginTop: 1 }} />
            <Text className="flex-1 text-xs leading-5 text-expense">
              {bannerError}
            </Text>
          </View>
        ) : null}

        {bannerSuccess ? (
          <View className="mt-4 flex-row items-start gap-2.5 rounded-lg border border-income/40 bg-income/10 p-3">
            <CheckCircle2 size={16} color={THEME.income} style={{ marginTop: 1 }} />
            <Text className="flex-1 text-xs leading-5 text-income">
              {bannerSuccess}
            </Text>
          </View>
        ) : null}

        {/* Form Fields */}
        <View className="mt-6 gap-4">
          <Input
            label="Email"
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              if (emailError) setEmailError(null);
            }}
            error={emailError}
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            keyboardType="email-address"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            placeholder="nama@email.com"
          />

          <PasswordInput
            ref={passwordRef}
            label="Password"
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              if (passwordError) setPasswordError(null);
            }}
            error={passwordError}
            autoComplete={step === 'signup' ? 'new-password' : 'password'}
            textContentType={step === 'signup' ? 'newPassword' : 'password'}
            returnKeyType={step === 'signup' ? 'next' : 'done'}
            onSubmitEditing={() => {
              if (step === 'signup') {
                confirmRef.current?.focus();
              } else {
                handleSubmit();
              }
            }}
            placeholder={
              step === 'signup' ? 'Minimal 6 karakter' : 'Masukkan password'
            }
          />

          {step === 'signup' ? (
            <PasswordInput
              ref={confirmRef}
              label="Konfirmasi Password"
              value={confirmPassword}
              onChangeText={(v) => {
                setConfirmPassword(v);
                if (confirmError) setConfirmError(null);
              }}
              error={confirmError}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              placeholder="Ketik ulang password"
            />
          ) : null}
        </View>

        <Button
          size="lg"
          className="mt-6"
          disabled={loading}
          onPress={handleSubmit}
        >
          {loading ? (
            <ActivityIndicator size="small" color={THEME.primaryForeground} />
          ) : (
            <Text className="text-sm font-semibold text-primary-foreground">
              {step === 'signup' ? 'Buat Akun & Sinkronkan' : 'Masuk'}
            </Text>
          )}
        </Button>

        {isOnboardingFlow ? (
          <Pressable
            onPress={handleContinueOffline}
            hitSlop={10}
            className="mt-4 items-center py-2"
          >
            <Text className="text-xs text-muted-foreground">
              Gunakan secara lokal tanpa akun
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
