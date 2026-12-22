import {
  ChatCircleText,
  Check,
  FileArrowUp,
  FileMagnifyingGlass,
  FileText,
  PencilSimpleLine,
  type Icon,
} from 'phosphor-react-native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui/text';
import { useT } from '@/i18n/use-t';
import { useTheme } from '@/theme/theme';
import { radius, type Colors } from '@/theme/tokens';

export type UseCaseKey = 'question' | 'memo' | 'draft' | 'review' | 'notice';

const CASES: { key: UseCaseKey; Icon: Icon; tone: (c: Colors) => { bg: string; fg: string } }[] = [
  { key: 'question', Icon: ChatCircleText, tone: (c) => ({ bg: c.infoBg, fg: c.info }) },
  { key: 'memo', Icon: FileText, tone: (c) => ({ bg: c.errorBg, fg: c.error }) },
  { key: 'draft', Icon: PencilSimpleLine, tone: (c) => ({ bg: c.primarySoft, fg: c.primaryText }) },
  { key: 'review', Icon: FileMagnifyingGlass, tone: (c) => ({ bg: c.successBg, fg: c.success }) },
  { key: 'notice', Icon: FileArrowUp, tone: (c) => ({ bg: c.accentSoft, fg: c.accentText }) },
];

/**
 * The five things the product does, as a row of cards that scrolls sideways. The landing page and
 * the chat show the same cards; what a card does is up to the screen that shows it.
 *
 * - tiles: an icon over the label (and a hint), for a screen with room: the landing page and a new
 *   conversation.
 * - chips: icon and label on one line, for the composer of a conversation under way, where the
 *   keyboard leaves little height.
 *
 * With `selected`, the row is a choice: the chosen card is marked, and a screen reader hears radio
 * buttons.
 */
export function UseCaseCards({
  onPick,
  showHints = false,
  selected,
  variant = 'tiles',
}: {
  onPick: (key: UseCaseKey) => void;
  showHints?: boolean;
  selected?: UseCaseKey;
  variant?: 'tiles' | 'chips';
}) {
  const t = useT('useCases');
  const { colors } = useTheme();
  const choice = selected !== undefined;
  const chips = variant === 'chips';

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.row, chips && styles.chipRow]}
      keyboardShouldPersistTaps="handled"
      accessibilityRole={choice ? 'radiogroup' : undefined}
      accessibilityLabel={choice ? t('title') : undefined}
    >
      {CASES.map(({ key, Icon, tone }) => {
        const { bg, fg } = tone(colors);
        const chosen = key === selected;
        const label = t(`${key}.label`);
        return (
          <Pressable
            key={key}
            accessibilityRole={choice ? 'radio' : 'button'}
            accessibilityState={choice ? { selected: chosen } : undefined}
            accessibilityLabel={showHints || chips ? `${label}, ${t(`${key}.hint`)}` : label}
            onPress={() => onPick(key)}
            style={({ pressed }) => [
              chips ? styles.chip : styles.card,
              {
                backgroundColor: chosen ? colors.primarySoft : pressed ? colors.surfaceHover : colors.surface,
                borderColor: chosen ? colors.primary : colors.border,
              },
            ]}
          >
            <View style={[chips ? styles.chipIcon : styles.icon, { backgroundColor: bg }]}>
              <Icon size={chips ? 16 : 24} color={fg} />
            </View>
            <AppText
              variant={chips ? 'caption' : 'small'}
              weight={chosen ? 600 : 500}
              tone={chosen ? 'primary' : 'text'}
              align={chips ? 'auto' : 'center'}
              numberOfLines={chips ? 1 : 3}
            >
              {label}
            </AppText>
            {showHints && !chips ? (
              <AppText variant="caption" tone="muted" align="center">
                {t(`${key}.hint`)}
              </AppText>
            ) : null}
            {chosen && !chips ? (
              <View style={[styles.mark, { backgroundColor: colors.primary }]}>
                <Check size={12} weight="bold" color={colors.onPrimary} />
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 10, paddingVertical: 2, paddingHorizontal: 1 },
  chipRow: { gap: 8 },
  card: {
    width: 112,
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 14,
  },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  mark: {
    position: 'absolute',
    top: 6,
    end: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    paddingStart: 4,
    paddingEnd: 12,
    minHeight: 36,
  },
  chipIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
