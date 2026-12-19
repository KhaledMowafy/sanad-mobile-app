import { X } from 'phosphor-react-native';
import { useCallback, useRef, type ReactNode } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '@/i18n/use-t';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';
import { IconButton } from './icon-button';
import { AppText } from './text';

/** Longest the sheet's closing animation is waited for, should iOS not report its end. */
const CLOSE_WAIT_MS = 700;

/**
 * Closes a sheet and then runs what was chosen in it. iOS cannot show a system screen (the file
 * or photo picker, the camera) or another sheet while one is still closing: it shows nothing, and
 * says nothing. So on iOS the choice waits for the sheet's `onDismiss`, with a time limit in case
 * that never comes; Android has no such rule, and no `onDismiss`, so it runs at once.
 */
export function useCloseThen(close: () => void): {
  closeThen: (run: () => void) => void;
  onDismiss: () => void;
} {
  const pending = useRef<(() => void) | null>(null);
  const flush = useCallback(() => {
    const run = pending.current;
    pending.current = null;
    run?.();
  }, []);
  const closeThen = useCallback(
    (run: () => void) => {
      close();
      if (Platform.OS !== 'ios') return run();
      pending.current = run;
      setTimeout(flush, CLOSE_WAIT_MS);
    },
    [close, flush],
  );
  return { closeThen, onDismiss: flush };
}

/**
 * A panel over the screen. "bottom" slides up from the edge, as the citation reader and the
 * template list do; "center" is a dialog. Tapping outside, or the back button, closes it.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  placement = 'bottom',
  maxHeight = '85%',
  onDismiss,
}: {
  open: boolean;
  onClose: () => void;
  /** iOS only: the sheet has finished closing. See `useCloseThen`. */
  onDismiss?: () => void;
  title?: string;
  children: ReactNode;
  placement?: 'bottom' | 'center';
  maxHeight?: `${number}%`;
}) {
  const { colors } = useTheme();
  const t = useT('mobile');
  const insets = useSafeAreaInsets();
  const bottom = placement === 'bottom';

  return (
    <Modal
      visible={open}
      transparent
      animationType={bottom ? 'slide' : 'fade'}
      onRequestClose={onClose}
      onDismiss={onDismiss}
      statusBarTranslucent
    >
      <View style={[styles.root, { justifyContent: bottom ? 'flex-end' : 'center' }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('close')}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
          onPress={onClose}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.panel,
            {
              backgroundColor: colors.surfaceRaised,
              maxHeight,
              paddingBottom: bottom ? Math.max(insets.bottom, 12) : 16,
              marginHorizontal: bottom ? 0 : 20,
              borderBottomStartRadius: bottom ? 0 : radius.xl,
              borderBottomEndRadius: bottom ? 0 : radius.xl,
            },
          ]}
        >
          {title ? (
            <View style={styles.header}>
              <AppText variant="h4" style={styles.title}>
                {title}
              </AppText>
              <IconButton label={t('close')} onPress={onClose} small>
                <X size={18} color={colors.textMuted} />
              </IconButton>
            </View>
          ) : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  panel: {
    borderTopStartRadius: radius.xl,
    borderTopEndRadius: radius.xl,
    paddingTop: 12,
    paddingHorizontal: 16,
    gap: 8,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1 },
});
