import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { useT } from '@/i18n/use-t';
import { storeUrlFor } from '@/presentation/app-update';
import { useUpdate } from '@/stores/update-store';
import { useTheme } from '@/theme/theme';

/**
 * All the app shows once the server says this version is too old. There is no way past it, only
 * the button to the store. Updating replaces the app, so there is nothing to come back to, and
 * coming back without updating finds the same screen. Android's back button leaves the app: there
 * is no screen behind this one.
 */
export function UpdateRequired() {
  const t = useT('mobile.update');
  const { scheme } = useTheme();
  const minimum = useUpdate((s) => s.minimumVersion);
  const current = Constants.expoConfig?.version ?? null;
  const store = storeUrlFor(Platform.OS);

  return (
    <Screen>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <View style={styles.body}>
        <Logo kind="icon" height={72} />
        <AppText variant="h3" align="center">
          {t('title')}
        </AppText>
        <AppText tone="muted" align="center">
          {t('body')}
        </AppText>
        {current && minimum ? (
          <AppText variant="caption" tone="muted" align="center">
            {t('versions', { current, minimum })}
          </AppText>
        ) : null}
        {store ? (
          <Button
            label={t('button')}
            large
            block
            style={styles.button}
            onPress={() => void Linking.openURL(store).catch(() => undefined)}
          />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  button: { marginTop: 12, alignSelf: 'stretch' },
});
