import { describe, expect, it } from 'vitest';
import { finishedStep, formatDuration } from '@/presentation/lib/format';
import { liveSeconds } from './use-clock-seconds';

describe('the time an answer has been prepared for', () => {
  it('carries the backend reading forward by the time since it arrived', () => {
    // 40 s from the ask, read at 1,000 s on this clock; now it is 1,025 s.
    expect(liveSeconds(40, 1_000_000, 1_025)).toBe(65);
  });

  it('never runs back behind the reading', () => {
    expect(liveSeconds(40, 1_000_900, 1_000)).toBe(40);
  });

  it('is the reading alone with no clock, and nothing with no reading', () => {
    expect(liveSeconds(40, 1_000_000, null)).toBe(40);
    expect(liveSeconds(null, 1_000_000, 1_025)).toBeNull();
  });
});

describe('formatDuration', () => {
  it('reads minutes and seconds, and hours past the hour', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(75)).toBe('1:15');
    expect(formatDuration(711)).toBe('11:51');
    expect(formatDuration(3725)).toBe('1:02:05');
  });

  it('never shows a negative time', () => {
    expect(formatDuration(-3)).toBe('0:00');
  });
});

describe('finishedStep', () => {
  it('says what was done, not what is being done', () => {
    expect(finishedStep('جارٍ تحليل وقائع القضية')).toBe('تحليل وقائع القضية');
    expect(finishedStep('جار البحث في نصوص القوانين')).toBe('البحث في نصوص القوانين');
    expect(finishedStep('اكتملت المراجعة، جارٍ عرض الإجابة')).toBe('اكتملت المراجعة، عرض الإجابة');
  });

  it('leaves the word alone anywhere else', () => {
    // «جاره» is a neighbour, not "in progress"; a mid-sentence «جارٍ» with no comma is left too.
    expect(finishedStep('حق الجار في المرور')).toBe('حق الجار في المرور');
    expect(finishedStep('جاره القديم')).toBe('جاره القديم');
    expect(finishedStep('كتابة: الدفع جارٍ نظره')).toBe('كتابة: الدفع جارٍ نظره');
  });
});
