import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { DownloadSimple, FileText } from 'phosphor-react-native';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { DraftDto } from '@/application/dto/dto';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import { useT } from '@/i18n/use-t';
import { isDraftUnwritten } from '@/domain/entities/draft';
import { isDescribedTemplate } from '@/domain/entities/template';
import { getContainer } from '@/infrastructure/di/container';
import { liveSeconds, useClockSeconds } from '@/presentation/hooks/use-clock-seconds';
import { formatDuration, formatTime } from '@/presentation/lib/format';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';
import { AnswerMarkdown } from './answer-markdown';
import { FoldedSteps, LiveSteps } from './progress-steps';

/** Parts of the document the person must fill in, marked "[يُملأ: ...]" by the backend. */
const PLACEHOLDER = /(\[\s*يُملأ[^\]]*\])/u;

function DocumentText({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.text, { backgroundColor: colors.surfaceSunken }]}>
      <AppText variant="small" selectable>
        {text.split(PLACEHOLDER).map((part, index) =>
          index % 2 === 1 ? (
            <AppText
              key={index}
              variant="small"
              weight={600}
              style={{ backgroundColor: colors.accentSoft, color: colors.accentText }}
            >
              {part}
            </AppText>
          ) : (
            part
          ),
        )}
      </AppText>
    </View>
  );
}

/**
 * The backend ends a failure with the exception's class, «(AcceleratorError)», for whoever reads
 * the logs. The person is told what happened, not which class said so.
 */
function readableError(error: string): string {
  return error.replace(/\s*\([A-Za-z_][\w.]*\)\s*$/u, '');
}

/** Past half as long again as usual, and by more than a minute: say so, rather than the usual. */
function runningLong(now: number | null, typicalS: number): boolean {
  return now != null && now > typicalS * 1.5 && now - typicalS > 60;
}

/**
 * A document built in the background: a defence memo, a contract or a court paper. It is not
 * streamed, so the card shows each step as it is taken, then offers the Word file through the
 * share sheet and a preview.
 */
export function DraftCard({ draft }: { draft: DraftDto }) {
  const t = useT('chat.drafts');
  const mobile = useT('mobile');
  const { colors, locale } = useTheme();
  const [showText, setShowText] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // A described paper is named by what it is, «عقد مقاولة», not by «عقد آخر (اكتب وصفه)».
  const name = draft.title ?? draft.templateName ?? t('title');
  const described = draft.templateCode !== null && isDescribedTemplate({ code: draft.templateCode });
  const working = draft.status === 'queued' || draft.status === 'reading' || draft.status === 'generating';
  // Ended with nothing to download: failed, or done with an empty text and the reason given.
  const unwritten = isDraftUnwritten(draft);
  const written = draft.status === 'done' && !unwritten;
  const hasPlaceholders = draft.output !== null && PLACEHOLDER.test(draft.output);
  const tone = written ? 'success' : unwritten ? 'error' : 'muted';
  const statusBg = written ? colors.successBg : unwritten ? colors.errorBg : colors.surfaceSunken;
  const statusText = unwritten ? t('failed') : t(draft.status);
  const clock = useClockSeconds(working);
  const now = working ? liveSeconds(draft.elapsedS, draft.elapsedAt, clock) : null;
  const estimate =
    draft.typicalS != null
      ? runningLong(now, draft.typicalS)
        ? t('longer')
        : t('typical', { minutes: Math.max(1, Math.round(draft.typicalS / 60)) })
      : described
        ? t('waitDescribed')
        : t('wait');
  const total = draft.elapsedS;
  const summary =
    total == null
      ? t('stepsLabel')
      : unwritten
        ? t('stoppedAfter', { time: formatDuration(total) })
        : t('took', { time: formatDuration(total) });
  // What went wrong, said once: a failure's error, or why a done draft has no text.
  const reason =
    draft.status === 'failed' && draft.error
      ? readableError(draft.error)
      : unwritten
        ? draft.warning
        : null;

  /** Saves the Word file to the cache and opens the share sheet, so it can go to Files, Drive or a mail app. */
  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const result = await getContainer().useCases.downloadDraft.execute(draft.id);
      if (!result.ok) throw new Error(result.error.kind);
      const file = new File(Paths.cache, result.value.filename);
      file.create({ overwrite: true });
      file.write(result.value.bytes);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: result.value.contentType,
          dialogTitle: mobile('draft.shareTitle'),
          UTI: 'org.openxmlformats.wordprocessingml.document',
        });
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card accessibilityLabel={name} style={styles.card}>
      <View style={styles.head}>
        <FileText size={20} color={colors.primaryText} />
        <AppText variant="h4" style={styles.title}>
          {name}
        </AppText>
        <AppText variant="caption" tone="subtle">
          {formatTime(draft.createdAt, locale)}
        </AppText>
      </View>

      <View
        accessibilityRole="text"
        accessibilityLabel={`${t('statusLabel')}: ${statusText}`}
        accessibilityLiveRegion="polite"
        style={[styles.status, { backgroundColor: statusBg }]}
      >
        {working ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        <AppText variant="caption" weight={600} tone={tone}>
          {statusText}
        </AppText>
      </View>

      {/* The request itself is shown above the card, as the person's own message. */}
      {working && draft.steps.length === 0 && draft.stage ? (
        <AppText variant="small" accessibilityLiveRegion="polite">
          {draft.stage}
        </AppText>
      ) : null}
      {working ? (
        <LiveSteps steps={draft.steps} now={now} label={t('stepsLabel')}>
          <AppText variant="caption" tone="subtle">
            {estimate}
          </AppText>
        </LiveSteps>
      ) : (
        <FoldedSteps steps={draft.steps} summary={summary} failed={unwritten} open={unwritten} />
      )}

      {reason ? <Banner tone="error">{`${t('error')}: ${reason}`}</Banner> : null}
      {written && draft.warning ? <Banner tone="error">{`${t('warning')}: ${draft.warning}`}</Banner> : null}
      {written && draft.corrected > 0 ? (
        <AppText variant="caption" tone="subtle">
          {t('corrected', { count: draft.corrected })}
        </AppText>
      ) : null}

      {written ? (
        <View style={styles.actions}>
          <View style={styles.buttons}>
            <Button
              label={t('download')}
              loading={busy}
              icon={<DownloadSimple size={18} color={colors.onPrimary} />}
              onPress={() => void download()}
            />
            {draft.output ? (
              <Button
                variant="secondary"
                label={showText ? t('hide') : t('show')}
                onPress={() => setShowText((value) => !value)}
              />
            ) : null}
            {draft.review ? (
              <Button
                variant="secondary"
                label={showReview ? t('hideReview') : t('showReview')}
                onPress={() => setShowReview((value) => !value)}
              />
            ) : null}
          </View>
          {showReview && draft.review ? (
            <View style={[styles.text, { backgroundColor: colors.surfaceSunken }]}>
              <AppText variant="caption" tone="muted">
                {t('reviewHint')}
              </AppText>
              <AnswerMarkdown>{draft.review}</AnswerMarkdown>
            </View>
          ) : null}
          {failed ? <Banner tone="error">{t('downloadFailed')}</Banner> : null}
          {showText && draft.output ? (
            <>
              <DocumentText text={draft.output} />
              {hasPlaceholders ? (
                <AppText variant="caption" tone="subtle">
                  {t('placeholderHint')}
                </AppText>
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1 },
  status: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  actions: { gap: 10 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  text: { borderRadius: radius.md, padding: 12 },
});
