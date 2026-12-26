import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
} from '@expo-google-fonts/ibm-plex-sans-arabic';
import {
  IBMPlexSans_400Regular,
  IBMPlexSans_500Medium,
  IBMPlexSans_600SemiBold,
  IBMPlexSans_700Bold,
} from '@expo-google-fonts/ibm-plex-sans';
import { useFonts } from 'expo-font';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { EnvironmentStrip } from '@/components/environment-strip';
import { Button } from '@/components/ui/button';
import { AppText } from '@/components/ui/text';
import { UpdateRequired } from '@/components/update-required';
import { useT } from '@/i18n/use-t';
import { errorReporter } from '@/infrastructure/di/container';
import { LAUNCH_WAIT_MS, shouldRecheck } from '@/presentation/app-update';
import { applyDirection } from '@/presentation/direction';
import { useAuth } from '@/stores/auth-store';
import { useEnvironment } from '@/stores/environment-store';
import { usePrefs } from '@/stores/prefs-store';
import { useUpdate } from '@/stores/update-store';
import { ThemeProvider, useTheme } from '@/theme/theme';

void SplashScreen.preventAutoHideAsync();

function Navigator() {
  const { colors, scheme } = useTheme();
  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'fade',
        }}
      >
        {/* No swiping back off the screen that adds a required number: nothing behind it is open. */}
        <Stack.Screen name="add-phone" options={{ gestureEnabled: false }} />
      </Stack>
    </>
  );
}

/**
 * What a screen shows when it throws while rendering: the failure goes to Crashlytics and the
 * person can try the screen again. Expo Router uses this export for every route below it.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const t = useT('mobile');
  useEffect(() => {
    errorReporter.recordError(error, 'render-error');
  }, [error]);
  return (
    <ThemeProvider>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
        <AppText variant="h3">{t('crashTitle')}</AppText>
        <AppText tone="muted">{t('crashBody')}</AppText>
        <Button label={t('retry')} onPress={() => void retry()} />
      </View>
    </ThemeProvider>
  );
}

/**
 * The root of the app. It keeps the splash screen up until the fonts are loaded, the saved
 * language and theme are read, the text direction matches the language, and the saved session
 * has been checked, so the first screen is never the wrong one.
 *
 * It also asks the server whether this version must be updated from the store, at launch and on
 * each return to the front (at most once a minute). While the answer is yes, the update screen
 * replaces every other. The splash waits for that answer for LAUNCH_WAIT_MS at most. A slow
 * server must not hold the app shut, and a late yes still takes over when it arrives.
 */
export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
    IBMPlexSans_400Regular,
    IBMPlexSans_500Medium,
    IBMPlexSans_600SemiBold,
    IBMPlexSans_700Bold,
  });
  const prefsReady = usePrefs((s) => s.ready);
  const locale = usePrefs((s) => s.locale);
  const hydrate = usePrefs((s) => s.hydrate);
  const authStatus = useAuth((s) => s.status);
  const bootstrap = useAuth((s) => s.bootstrap);
  const loadEnvironment = useEnvironment((s) => s.load);
  const checkUpdate = useUpdate((s) => s.check);
  const updateSettled = useUpdate((s) => s.settled);
  const updateRequired = useUpdate((s) => s.required);
  const [updateWaitOver, setUpdateWaitOver] = useState(false);
  const [direction, setDirection] = useState<'pending' | 'ready' | 'reloading'>('pending');

  useEffect(() => {
    void hydrate();
    void bootstrap();
    // Not waited for: the first screen does not depend on it, and the band appears when it is known.
    void loadEnvironment();
  }, [hydrate, bootstrap, loadEnvironment]);

  useEffect(() => {
    void checkUpdate();
    const timer = setTimeout(() => setUpdateWaitOver(true), LAUNCH_WAIT_MS);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active' && shouldRecheck(useUpdate.getState().checkedAt, Date.now())) {
        void checkUpdate();
      }
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [checkUpdate]);

  useEffect(() => {
    if (!prefsReady) return;
    void applyDirection(locale).then((reloading) => setDirection(reloading ? 'reloading' : 'ready'));
  }, [prefsReady, locale]);

  const ready =
    fontsLoaded &&
    prefsReady &&
    direction === 'ready' &&
    authStatus !== 'loading' &&
    (updateSettled || updateWaitOver);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <EnvironmentStrip>{updateRequired ? <UpdateRequired /> : <Navigator />}</EnvironmentStrip>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
