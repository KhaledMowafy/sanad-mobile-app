import { useEffect, useRef } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import type { DraftDto, MessageDto } from '@/application/dto/dto';
import { Banner } from '@/components/ui/banner';
import { AppText } from '@/components/ui/text';
import { useT } from '@/i18n/use-t';
import { useTheme } from '@/theme/theme';
import { AssistantMessage, DraftRequest, UserMessage } from './messages';
import { DraftCard } from './draft-card';

type Entry = { kind: 'message'; message: MessageDto } | { kind: 'draft'; draft: DraftDto };

/** Memos are documents, not messages, so they are slotted in by the time they were asked. */
function timeline(messages: MessageDto[], drafts: DraftDto[]): Entry[] {
  const entries: Entry[] = messages.map((message) => ({ kind: 'message', message }));
  for (const draft of drafts) {
    let at = entries.length;
    for (;;) {
      const previous = entries[at - 1];
      if (at > 0 && previous?.kind === 'message' && previous.message.createdAt > draft.createdAt) at -= 1;
      else break;
    }
    entries.splice(at, 0, { kind: 'draft', draft });
  }
  return entries;
}

const keyOf = (entry: Entry) => (entry.kind === 'draft' ? `draft-${entry.draft.id}` : entry.message.id);

/**
 * The conversation, oldest first. While an answer streams the list follows the newest text, but
 * only if the reader was already at the bottom: scrolling up to read stops it.
 */
export function Thread({
  messages,
  drafts = [],
  pending = null,
}: {
  messages: MessageDto[];
  drafts?: DraftDto[];
  /**
   * The last question has no answer stored: 'preparing' while one is on its way (the server says
   * it is writing it, or an older one is guessed to be), 'lost' once none is coming.
   */
  pending?: 'preparing' | 'lost' | null;
}) {
  const t = useT('chat.message');
  const { colors } = useTheme();
  const list = useRef<FlatList<Entry>>(null);
  const atBottom = useRef(true);
  const last = messages.at(-1);
  const entries = timeline(messages, drafts);
  const signal = `${messages.length}:${last?.content.length ?? 0}:${drafts
    .map((d) => `${d.status}.${d.steps.length}`)
    .join()}:${pending ?? ''}`;

  useEffect(() => {
    if (atBottom.current) list.current?.scrollToEnd({ animated: false });
  }, [signal]);

  return (
    <FlatList
      ref={list}
      data={entries}
      keyExtractor={keyOf}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.content}
      ItemSeparatorComponent={() => <View style={styles.gap} />}
      onScroll={(event) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 160;
      }}
      scrollEventThrottle={64}
      onLayout={() => {
        // The keyboard opening or closing resizes the list: keep the latest text in view.
        if (atBottom.current) list.current?.scrollToEnd({ animated: false });
      }}
      onContentSizeChange={() => {
        if (atBottom.current) list.current?.scrollToEnd({ animated: false });
      }}
      ListFooterComponent={
        pending === 'preparing' ? (
          <View accessibilityLiveRegion="polite" style={styles.pending}>
            <ActivityIndicator size="small" color={colors.primary} />
            <AppText variant="small" tone="muted" style={styles.pendingText}>
              {t('pending')}
            </AppText>
          </View>
        ) : pending === 'lost' ? (
          <View style={styles.lost}>
            <Banner tone="warning">{t('unanswered')}</Banner>
          </View>
        ) : undefined
      }
      renderItem={({ item }) =>
        item.kind === 'draft' ? (
          <View style={styles.draft}>
            <DraftRequest draft={item.draft} />
            <DraftCard draft={item.draft} />
          </View>
        ) : item.message.role === 'user' ? (
          <UserMessage message={item.message} />
        ) : (
          <AssistantMessage message={item.message} />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 },
  gap: { height: 24 },
  draft: { gap: 24 },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24 },
  pendingText: { flex: 1 },
  lost: { marginTop: 24 },
});
