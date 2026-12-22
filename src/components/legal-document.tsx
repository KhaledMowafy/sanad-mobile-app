import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui/text';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';

/** A paragraph, a bullet list, a numbered list, or a paragraph that opens with a bold lead-in. */
export type LegalBlock = string | { list: string[] } | { steps: string[] } | { lead: string; text: string };

/**
 * The terms or the privacy policy, in the shape the website's messages hold them. The app's copy
 * is the website's (`legal.terms` and `legal.privacy` in its messages), so a change to the legal
 * text is made there and copied here, and the two never say different things.
 */
export interface LegalDoc {
  meta?: string;
  notice?: { title: string; text: string };
  sections: { title: string; blocks: LegalBlock[] }[];
}

function Items({ items, numbered }: { items: string[]; numbered: boolean }) {
  return (
    <View style={styles.items}>
      {items.map((item, index) => (
        <View key={item} style={styles.item}>
          <AppText tone="muted" style={numbered ? styles.number : styles.bullet}>
            {numbered ? `${index + 1}.` : '•'}
          </AppText>
          <AppText tone="muted" style={styles.grow}>
            {item}
          </AppText>
        </View>
      ))}
    </View>
  );
}

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === 'string') return <AppText tone="muted">{block}</AppText>;
  if ('list' in block) return <Items items={block.list} numbered={false} />;
  if ('steps' in block) return <Items items={block.steps} numbered />;
  return (
    <AppText tone="muted">
      <AppText weight={600}>{block.lead}</AppText> {block.text}
    </AppText>
  );
}

/** A version line, a notice that stands out, then the clauses, each under its own heading. */
export function LegalDocument({ doc }: { doc: LegalDoc }) {
  const { colors } = useTheme();

  return (
    <View style={styles.doc}>
      {doc.meta ? (
        <AppText variant="small" tone="subtle">
          {doc.meta}
        </AppText>
      ) : null}

      {doc.notice ? (
        <View
          accessibilityRole="summary"
          style={[styles.notice, { backgroundColor: colors.surfaceSunken, borderColor: colors.border, borderStartColor: colors.accent }]}
        >
          <AppText variant="h4">{doc.notice.title}</AppText>
          <AppText>{doc.notice.text}</AppText>
        </View>
      ) : null}

      {doc.sections.map((section) => (
        <View key={section.title} style={[styles.section, { borderTopColor: colors.border }]}>
          <AppText variant="h4" accessibilityRole="header">
            {section.title}
          </AppText>
          {section.blocks.map((block, position) => (
            <Block key={position} block={block} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  doc: { gap: 20 },
  notice: { gap: 8, borderWidth: 1, borderStartWidth: 4, borderRadius: radius.lg, padding: 16 },
  section: { gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16 },
  items: { gap: 8 },
  item: { flexDirection: 'row', gap: 8 },
  bullet: { width: 12 },
  number: { minWidth: 20 },
  grow: { flex: 1 },
});
