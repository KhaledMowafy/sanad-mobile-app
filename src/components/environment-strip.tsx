import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui/text';
import { isTestServer } from '@/domain/entities/backend-environment';
import { useT } from '@/i18n/use-t';
import { useEnvironment } from '@/stores/environment-store';
import { useTheme } from '@/theme/theme';

/**
 * A band across the top of every screen while the app talks to a server that is not the live one,
 * so a tester always knows that what they do there reaches no real user, and a screenshot shows
 * it. The band takes the status bar's place and the screens below it are told the top is already
 * covered, so nothing moves under the clock. Production shows nothing at all.
 */
export function EnvironmentStrip({ children }: { children: ReactNode }) {
  const environment = useEnvironment((s) => s.environment);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const t = useT('mobile.server');

  if (!isTestServer(environment) || environment === null) return <>{children}</>;

  const label = t.has(environment.name) ? t(environment.name) : t('other', { name: environment.name });

  return (
    <View style={styles.fill}>
      <View
        accessibilityRole="text"
        accessibilityLabel={label}
        style={[styles.strip, { paddingTop: insets.top, backgroundColor: colors.warningBg, borderBottomColor: colors.warning }]}
      >
        <AppText variant="caption" weight={600} align="center" style={{ color: colors.warning }}>
          {label}
        </AppText>
      </View>
      <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>
        <View style={styles.fill}>{children}</View>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  strip: { paddingBottom: 4, borderBottomWidth: StyleSheet.hairlineWidth },
});
