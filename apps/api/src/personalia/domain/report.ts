/**
 * US-24.4–24.6: the supporting data behind objective scores and the semester report score. Plain TypeScript:
 * no Nest or Prisma. Days are WIB days stored as 00:00 WIB; a deadline is met until that day ends.
 */
import { daysBefore } from '../../common/wib';
import type { GdpfAspect, IndicatorKind } from './gdpf';
import { GDPF_ASPECTS } from './gdpf';

/** The end of a WIB day stored as its 00:00 WIB instant (exclusive). */
const endOf = (day: Date) => daysBefore(day, -1);

/** US-24.4: tasks whose deadline day ended before `until`, and how many were finished by then. */
export function taskPunctuality(
  tasks: readonly { deadline: Date; completedAt: Date | null }[],
  until: Date,
): { due: number; onTime: number } {
  const due = tasks.filter((t) => endOf(t.deadline) <= until);
  return {
    due: due.length,
    onTime: due.filter((t) => t.completedAt !== null && t.completedAt < endOf(t.deadline)).length,
  };
}

/** US-24.4: items (checklist items, document steps) not done by the end of their due day, counted by `until`. */
export function lateCount(
  items: readonly { dueDate: Date; doneAt: Date | null }[],
  until: Date,
): number {
  return items.filter((i) => {
    const end = endOf(i.dueDate);
    return end <= until && (i.doneAt === null || i.doneAt >= end);
  }).length;
}

export interface ReportIndicator {
  id: string;
  kind: IndicatorKind;
  weight: number;
}
export interface ReportSubValue {
  id: string;
  name: string;
  aspect: GdpfAspect;
  /** Active indicators only. */
  indicators: readonly ReportIndicator[];
}
export interface ReportScores {
  aspects: {
    aspect: GdpfAspect;
    score: number | null;
    subValues: { id: string; name: string; score: number | null }[];
  }[];
  overall: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const mean = (xs: readonly number[]) =>
  xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * US-24.6: a 360 indicator scores the mean of every rater's score (no single rater survives the average); an
 * objective indicator scores Personalia's score. A sub-value is the weighted mean of its indicators that have a
 * score; an aspect the mean of its scored sub-values; the overall score the mean of the scored aspects.
 */
export function reportScores(
  subValues: readonly ReportSubValue[],
  ratings: readonly { indicatorId: string; score: number }[],
  objective: readonly { indicatorId: string; score: number }[],
): ReportScores {
  const indicatorScore = (i: ReportIndicator): number | null =>
    i.kind === 'SUBJECTIVE_360'
      ? mean(ratings.filter((r) => r.indicatorId === i.id).map((r) => r.score))
      : (objective.find((o) => o.indicatorId === i.id)?.score ?? null);

  const subValueScore = (s: ReportSubValue): number | null => {
    let sum = 0;
    let weights = 0;
    for (const i of s.indicators) {
      const score = indicatorScore(i);
      if (score === null) continue;
      sum += score * i.weight;
      weights += i.weight;
    }
    return weights === 0 ? null : round2(sum / weights);
  };

  const aspects = GDPF_ASPECTS.map((aspect) => {
    const subs = subValues
      .filter((s) => s.aspect === aspect)
      .map((s) => ({ id: s.id, name: s.name, score: subValueScore(s) }));
    const score = mean(subs.flatMap((s) => (s.score === null ? [] : [s.score])));
    return { aspect, score: score === null ? null : round2(score), subValues: subs };
  });
  const overall = mean(aspects.flatMap((a) => (a.score === null ? [] : [a.score])));
  return { aspects, overall: overall === null ? null : round2(overall) };
}
