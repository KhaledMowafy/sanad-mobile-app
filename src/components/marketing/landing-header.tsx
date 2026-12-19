import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { LanguageButton, ThemeButton } from '@/components/prefs-buttons';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';
import { useT } from '@/i18n/use-t';
import { useTheme } from '@/theme/theme';
import { size } from '@/theme/tokens';

/** Vertical padding of the bar, and the space between its two lines when it has two. */
const PAD = 8;

/**
 * The top of the welcome page: the mark, language and appearance, and the way in.
 *
 * One line where everything fits, as on a tablet. Where it does not, the two buttons move to a
 * line of their own and share its width, rather than either being dropped or pushed off the edge.
 * Whether it fits is left to the layout, not judged from the screen width: the same phone fits
 * or not depending on its text size, and on most phones neither button fit beside the rest once
 * both were shown, while hiding one left the way in to sign-up out of sight.
 */
export function LandingHeader() {
  const router = useRouter();
  const t = useT('nav');
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();

  // The bar wraps, so the buttons are on a second line exactly when they start below the first.
  // Once there they take the whole line, which keeps them there; so the answer holds only for the
  // width and text size it was found at, and is found again, from one line, when either changes.
  const measuredFor = `${width}:${fontScale}`;
  const [line, setLine] = useState({ measuredFor, own: false });
  const ownLine = line.measuredFor === measuredFor && line.own;
  const onActionsLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    const wrapped = nativeEvent.layout.y > PAD + size.control / 2;
    if (wrapped !== ownLine) setLine({ measuredFor, own: wrapped });
  };

  return (
    <View style={[styles.bar, { borderBottomColor: colors.border, backgroundColor: colors.bg }]}>
      <Logo height={26} />
      <View style={styles.spacer} />
      <LanguageButton />
      <ThemeButton />
      <View onLayout={onActionsLayout} style={[styles.actions, ownLine ? styles.actionsLine : null]}>
        <Button
          label={t('signIn')}
          variant="secondary"
          onPress={() => router.push('/signin')}
          style={ownLine ? styles.shared : null}
        />
        <Button
          label={t('signUp')}
          onPress={() => router.push('/signup')}
          style={ownLine ? styles.shared : null}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 4,
    rowGap: PAD,
    paddingHorizontal: 12,
    paddingVertical: PAD,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  spacer: { flexGrow: 1 },
  actions: { flexDirection: 'row', gap: 4 },
  actionsLine: { flexBasis: '100%', gap: 8 },
  // Equal halves; a label too long for its half ends in an ellipsis instead of leaving the screen.
  shared: { flex: 1, paddingHorizontal: 8 },
});
