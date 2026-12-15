import { CaretDown, CheckCircle, XCircle } from 'phosphor-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { MessageDto, ProgressStepDto } from '@/application/dto/dto';
import { AppText } from '@/components/ui/text';
import { useT } from '@/i18n/use-t';
import { liveSeconds, useClockSeconds } from '@/presentation/hooks/use-clock-seconds';
import { finishedStep, formatDuration } from '@/presentation/lib/format';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';

type StepState = 'running' | 'done' | 'failed';

function Step({ step, now, state }: { step: ProgressStepDto; now: number | null; state: StepState }) {
  const { colors } = useTheme();
  const seconds =
    step.endedS != null
      ? step.endedS - step.startedS
      : state === 'running' && now != null
        ? Math.max(0, now - step.startedS)
        : null;
  return (
    <View style={styles.step}>
      <View style={styles.icon}>
        {state === 'running' ? (
          <ActivityIndicator size="small" color={colors.accent} style={styles.spinner} />
        ) : state === 'failed' ? (
          <XCircle size={16} weight="fill" color={colors.error} />
        ) : (
          <CheckCircle size={16} weight="fill" color={colors.success} />
        )}
      </View>
      <View style={styles.stepBody}>
        <View style={styles.stepHead}>
          <AppText
            variant="small"
            tone={state === 'running' ? 'text' : state === 'failed' ? 'error' : 'muted'}
            style={styles.stepText}
          >
            {state === 'running' ? step.text : finishedStep(step.text)}
          </AppText>
          {seconds != null ? (
            <AppText variant="caption" tone="subtle" style={styles.number}>
              {formatDuration(seconds)}
            </AppText>
          ) : null}
        </View>
        {step.found ? (
          <View style={styles.found}>
            {step.found.text ? (
              <AppText variant="caption" tone="subtle">
                {step.found.text}
              </AppText>
            ) : null}
            {step.found.items.map((item, i) => (
              <View key={i} style={styles.item}>
                <AppText variant="caption" tone="subtle">
                  {'•'}
                </AppText>
                <AppText variant="caption" tone="subtle" style={styles.itemText}>
                  {item}
                </AppText>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The steps, each with what it found and how long it took. `running`: the open step is timed by
 * `now`. `failed`: the last step is where it stopped.
 */
export function StepList({
  steps,
  now = null,
  running = false,
  failed = false,
}: {
  steps: readonly ProgressStepDto[];
  now?: number | null;
  running?: boolean;
  failed?: boolean;
}) {
  return (
    <View style={styles.list}>
      {steps.map((step, i) => (
        <Step
          key={i}
          step={step}
          now={now}
          state={
            running && step.endedS === null
              ? 'running'
              : failed && i === steps.length - 1
                ? 'failed'
                : 'done'
          }
        />
      ))}
    </View>
  );
}

function Panel({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.panel, { borderColor: colors.border, backgroundColor: colors.surfaceSunken }]}>
      {children}
    </View>
  );
}

/**
 * Read out when a step begins, not every second: a live region round the panel would read the
 * running time out with every tick.
 */
function useAnnounce(text: string | undefined) {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}

/** The steps while the work goes on: open, the running one timed, the time so far under them. */
export function LiveSteps({
  steps,
  now,
  label,
  children,
}: {
  steps: readonly ProgressStepDto[];
  now: number | null;
  label: string;
  /** Shown under the time so far, such as how long such work usually takes. */
  children?: ReactNode;
}) {
  const t = useT('chat.progress');
  const { colors } = useTheme();
  useAnnounce(steps.at(-1)?.text);
  return (
    <View accessibilityLabel={label}>
      <Panel>
        {steps.length > 0 ? <StepList steps={steps} now={now} running /> : null}
        {now != null || children ? (
          <View
            style={[
              styles.footer,
              steps.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 8 },
            ]}
          >
            {now != null ? (
              <AppText variant="caption" tone="subtle">
                {t('soFar')} <AppText variant="caption" tone="subtle" style={styles.number}>{formatDuration(now)}</AppText>
              </AppText>
            ) : null}
            {children}
          </View>
        ) : null}
      </Panel>
    </View>
  );
}

/** A line that opens the steps under it, and closes them again. */
function Fold({ summary, open: openAtFirst = false, children }: { summary: string; open?: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(openAtFirst);
  return (
    <View style={styles.fold}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        hitSlop={8}
        style={styles.summary}
      >
        <AppText variant="caption" tone="subtle" style={styles.summaryText}>
          {summary}
        </AppText>
        <CaretDown size={12} color={colors.textSubtle} style={open ? styles.caretOpen : undefined} />
      </Pressable>
      {open ? <Panel>{children}</Panel> : null}
    </View>
  );
}

/** The steps once the work has ended, folded under one line. */
export function FoldedSteps({
  steps,
  summary,
  failed = false,
  open = false,
}: {
  steps: readonly ProgressStepDto[];
  summary: string;
  failed?: boolean;
  /** Unfolded at first: a failure shows where it stopped. */
  open?: boolean;
}) {
  const t = useT('chat.progress');
  if (steps.length === 0) return null;
  return (
    <Fold summary={`${summary} · ${t('count', { count: steps.length })}`} open={open}>
      <StepList steps={steps} failed={failed} />
    </Fold>
  );
}

/**
 * Every step an answer goes through, with what each found and how long it took. Open while the
 * answer is prepared and nothing of it is shown yet; folded under one line once it has text.
 */
export function ProgressSteps({ message, hasText }: { message: MessageDto; hasText: boolean }) {
  const t = useT('chat.progress');
  const steps = message.steps ?? [];
  const streaming = message.status === 'streaming';
  const clock = useClockSeconds(streaming && steps.length > 0);
  if (steps.length === 0) return null;

  const now = streaming ? liveSeconds(message.elapsedS, message.elapsedAt, clock) : null;
  if (streaming && !hasText) {
    return <LiveSteps steps={steps} now={now} label={t('label')} />;
  }
  if (streaming) {
    // Text is arriving: the steps fold, the last one still running.
    return (
      <Fold summary={`${t('label')} · ${t('count', { count: steps.length })}`}>
        <StepList steps={steps} now={now} running />
      </Fold>
    );
  }

  const total = message.status === 'complete' ? message.elapsedS : null;
  return (
    <FoldedSteps
      steps={steps}
      summary={total != null ? t('took', { time: formatDuration(total) }) : t('label')}
    />
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  step: { flexDirection: 'row', gap: 8 },
  icon: { width: 16, paddingTop: 3, alignItems: 'center' },
  spinner: { transform: [{ scale: 0.7 }], marginTop: -4 },
  stepBody: { flex: 1, minWidth: 0 },
  stepHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  stepText: { flexShrink: 1 },
  number: { fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  found: { marginTop: 4, gap: 2 },
  item: { flexDirection: 'row', gap: 6, paddingStart: 4 },
  itemText: { flex: 1 },
  panel: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 12, gap: 12 },
  footer: { gap: 4 },
  fold: { gap: 8 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  summaryText: { flexShrink: 1 },
  caretOpen: { transform: [{ rotate: '180deg' }] },
});
