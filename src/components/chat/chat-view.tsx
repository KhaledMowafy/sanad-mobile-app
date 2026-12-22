import { List, Plus } from 'phosphor-react-native';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from 'zustand';
import type { MessageDto, TemplateDto, UsageSnapshotDto } from '@/application/dto/dto';
import { IconButton } from '@/components/ui/icon-button';
import { AppText } from '@/components/ui/text';
import { isWizardTemplate, type TemplateGroup } from '@/domain/entities/template';
import { useT } from '@/i18n/use-t';
import { getContainer } from '@/infrastructure/di/container';
import { createChatStore, type ChatStore } from '@/presentation/chat/chat-store';
import { ASK_MODE, type ComposerMode } from '@/presentation/chat/composer-mode';
import { streamingFor, trackStreaming } from '@/presentation/chat/live-answers';
import { streamChat } from '@/presentation/chat/stream-client';
import { useConversations } from '@/stores/conversations-store';
import { useLimits } from '@/stores/limits-store';
import { useUi } from '@/stores/ui-store';
import { useTheme } from '@/theme/theme';
import { Composer } from './composer';
import { EmptyState } from './empty-state';
import { TemplatePicker } from './template-picker';
import { Thread } from './thread';

/**
 * How long a question without a stored answer may still be getting one. The longest case answer
 * is a few minutes; past this, none is coming.
 */
const ANSWER_WAIT_MS = 15 * 60 * 1000;
/** How often a conversation reopened while its answer is prepared elsewhere is read again. */
const ANSWER_POLL_MS = 8000;

/** Whether `deadline` (ms) has passed, re-read once when it does. Null without a deadline. */
function usePast(deadline: number | null): boolean | null {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (deadline === null) return () => {};
      const id = setTimeout(notify, Math.max(0, deadline - Date.now()) + 50);
      return () => clearTimeout(id);
    },
    [deadline],
  );
  return useSyncExternalStore(subscribe, () => (deadline === null ? null : Date.now() >= deadline));
}

/**
 * One conversation, or the empty state when there is none yet. The store is created once per
 * mount; the route mounts a fresh view when another conversation is opened.
 */
export function ChatView({
  conversationId,
  initialMessages,
  title,
  usage = null,
  userName,
  evening,
  onConversationCreated,
  onNewChat,
}: {
  conversationId: string | null;
  initialMessages: MessageDto[];
  title: string | null;
  usage?: UsageSnapshotDto | null;
  userName: string;
  evening: boolean;
  onConversationCreated: (id: string) => void;
  onNewChat: () => void;
}) {
  const t = useT('chat');
  const { colors, locale } = useTheme();
  const insets = useSafeAreaInsets();
  const limits = useLimits((s) => s.limits);
  const openSidebar = useUi((s) => s.openSidebar);
  const refreshHistory = useConversations((s) => s.refresh);

  // An answer still streaming for this conversation, from a screen since left: it is shown again,
  // with the steps and text that came meanwhile, instead of the server's copy, which has only the
  // question until the answer ends (`live-answers`).
  const [kept] = useState(() => streamingFor(conversationId));
  const [store] = useState<ChatStore>(() => {
    if (kept) return kept;
    const created = createChatStore({
      conversationId,
      messages: initialMessages,
      locale,
      limits,
      usage,
      stream: streamChat,
      onConversationCreated,
      // Pulls the new or re-ordered conversation into the sidebar.
      onSettled: () => void refreshHistory(),
    });
    trackStreaming(created);
    return created;
  });

  const messages = useStore(store, (s) => s.messages);
  const phase = useStore(store, (s) => s.phase);
  const attachments = useStore(store, (s) => s.attachments);
  const uploading = useStore(store, (s) => s.uploading);
  const uploadProgress = useStore(store, (s) => s.uploadProgress);
  const attachmentError = useStore(store, (s) => s.attachmentError);
  const drafts = useStore(store, (s) => s.drafts);
  const draftBusy = useStore(store, (s) => s.draftBusy);
  const draftError = useStore(store, (s) => s.draftError);
  const currentUsage = useStore(store, (s) => s.usage);
  const id = useStore(store, (s) => s.conversationId);
  const streaming = phase === 'streaming';

  useEffect(() => {
    if (store === kept) store.getState().resume();
    void store.getState().loadDrafts();
    void store.getState().loadFileCount();
    return () => store.getState().dispose();
  }, [store, kept]);
  useEffect(() => {
    store.getState().adoptMessages(initialMessages);
  }, [store, initialMessages]);

  // A conversation reopened while its last question is answered from a screen since left, or
  // after the app was closed: the backend stores the answer when it is done, so the conversation
  // is read again until then.
  const last = messages.at(-1);
  const unanswered =
    !streaming &&
    last?.role === 'user' &&
    /^\d+$/.test(last.id) &&
    !drafts.some((draft) => draft.createdAt > last.createdAt)
      ? last
      : null;
  const past = usePast(unanswered ? Date.parse(unanswered.createdAt) + ANSWER_WAIT_MS : null);
  const pending = unanswered && past !== null ? (past ? 'lost' : 'preparing') : null;
  useEffect(() => {
    if (pending !== 'preparing' || id === null) return;
    const timer = setInterval(() => {
      void getContainer()
        .useCases.getConversation.execute(id)
        .then((result) => {
          if (result.ok) store.getState().adoptMessages(result.value.messages);
        });
    }, ANSWER_POLL_MS);
    return () => clearInterval(timer);
  }, [pending, id, store]);

  const [mode, setMode] = useState<ComposerMode>(ASK_MODE);
  const [picker, setPicker] = useState<{ open: boolean; group: TemplateGroup | null }>({
    open: false,
    group: null,
  });

  const send = (text: string, options?: { mode?: ComposerMode }) => {
    void store.getState().send(text, options);
    // A memo, a document or a review is asked for once; the next message is an ordinary question.
    if (options?.mode && options.mode.kind !== 'ask') setMode(ASK_MODE);
  };

  const pickTemplate = (template: TemplateDto) => {
    if (isWizardTemplate(template)) void store.getState().startContract(template);
    else setMode({ kind: 'template', template });
  };

  const empty = messages.length === 0 && drafts.length === 0;

  const composer = useMemo(
    () => (
      <Composer
        onSend={send}
        onStop={() => store.getState().stop()}
        streaming={streaming}
        attachments={attachments}
        uploading={uploading}
        uploadProgress={uploadProgress}
        attachmentError={attachmentError ?? draftError}
        usage={currentUsage}
        draftBusy={draftBusy}
        mode={mode}
        onModeChange={setMode}
        onOpenTemplates={(group) => setPicker({ open: true, group })}
        onAttach={(files) => void store.getState().attach(files)}
        onDetach={(fileId) => store.getState().detach(fileId)}
        onNewConversation={onNewChat}
        cards={empty ? 'tiles' : 'chips'}
      />
    ),
    // `send` only closes over the store and the mode setter, both stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [streaming, attachments, uploading, uploadProgress, attachmentError, draftError, currentUsage, draftBusy, mode, empty],
  );

  // While the keyboard is up it covers the bottom inset, so the composer sits right on top of it.
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setKeyboard(true),
    );
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setKeyboard(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return (
    <View style={[styles.fill, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <IconButton label={t('openMenu')} onPress={openSidebar}>
          <List size={22} color={colors.textMuted} />
        </IconButton>
        <AppText variant="h4" numberOfLines={1} style={styles.title} accessibilityRole="header">
          {title ?? t('newChat')}
        </AppText>
        <IconButton label={t('newChat')} onPress={onNewChat}>
          <Plus size={22} color={colors.textMuted} />
        </IconButton>
      </View>

      {/* Android draws edge to edge and no longer resizes the window for the keyboard, so pad on both. */}
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        {empty ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
            <EmptyState name={userName} evening={evening}>
              {composer}
            </EmptyState>
          </ScrollView>
        ) : (
          <>
            <Thread messages={messages} drafts={drafts} pending={pending} />
            <View style={[styles.dock, { paddingBottom: keyboard ? 8 : Math.max(insets.bottom, 12) }]}>{composer}</View>
          </>
        )}
      </KeyboardAvoidingView>

      <TemplatePicker
        open={picker.open}
        group={picker.group}
        onClose={() => setPicker((current) => ({ ...current, open: false }))}
        onPick={pickTemplate}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 56,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1 },
  dock: { paddingHorizontal: 12, paddingTop: 8 },
});
