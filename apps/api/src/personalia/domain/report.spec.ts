import { lateCount, reportScores, taskPunctuality, type ReportSubValue } from './report';

const day = (ymd: string) => new Date(`${ymd}T00:00:00+07:00`);
const at = (iso: string) => new Date(iso);

describe('taskPunctuality', () => {
  const until = day('2026-12-10');

  it('counts tasks whose deadline day ended, and those finished before that day ended', () => {
    const result = taskPunctuality(
      [
        { deadline: day('2026-12-05'), completedAt: at('2026-12-05T23:00:00+07:00') },
        { deadline: day('2026-12-05'), completedAt: at('2026-12-06T00:00:00+07:00') },
        { deadline: day('2026-12-06'), completedAt: null },
        { deadline: day('2026-12-10'), completedAt: null },
      ],
      until,
    );

    expect(result).toEqual({ due: 3, onTime: 1 });
  });
});

describe('lateCount', () => {
  it('counts items not done by the end of their due day, ignoring days not over yet', () => {
    const until = day('2026-12-10');
    expect(
      lateCount(
        [
          { dueDate: day('2026-12-01'), doneAt: at('2026-12-01T20:00:00+07:00') },
          { dueDate: day('2026-12-01'), doneAt: at('2026-12-03T08:00:00+07:00') },
          { dueDate: day('2026-12-02'), doneAt: null },
          { dueDate: day('2026-12-10'), doneAt: null },
        ],
        until,
      ),
    ).toBe(2);
  });
});

describe('reportScores', () => {
  const subValues: ReportSubValue[] = [
    {
      id: 's1',
      name: 'Kerja sama',
      aspect: 'HARMONIS',
      indicators: [
        { id: 'i360', kind: 'SUBJECTIVE_360', weight: 3 },
        { id: 'iobj', kind: 'OBJECTIVE', weight: 1 },
      ],
    },
    {
      id: 's2',
      name: 'Komunikasi',
      aspect: 'HARMONIS',
      indicators: [{ id: 'i2', kind: 'SUBJECTIVE_360', weight: 1 }],
    },
    {
      id: 's3',
      name: 'Belajar',
      aspect: 'PENDIDIKAN',
      indicators: [{ id: 'i3', kind: 'OBJECTIVE', weight: 1 }],
    },
  ];

  it('averages raters, weights indicators and averages sub-values and aspects', () => {
    // Arrange
    const ratings = [
      { indicatorId: 'i360', score: 4 },
      { indicatorId: 'i360', score: 5 },
      { indicatorId: 'i2', score: 3 },
    ];
    const objective = [
      { indicatorId: 'iobj', score: 2 },
      { indicatorId: 'i3', score: 5 },
    ];

    // Act
    const result = reportScores(subValues, ratings, objective);

    // Assert: Kerja sama = (4.5×3 + 2×1) / 4 = 3.875 → 3.88; Harmonis = (3.88 + 3) / 2 = 3.44
    const harmonis = result.aspects.find((a) => a.aspect === 'HARMONIS')!;
    expect(harmonis.subValues).toEqual([
      { id: 's1', name: 'Kerja sama', score: 3.88 },
      { id: 's2', name: 'Komunikasi', score: 3 },
    ]);
    expect(harmonis.score).toBe(3.44);
    expect(result.aspects.find((a) => a.aspect === 'PENDIDIKAN')?.score).toBe(5);
    expect(result.overall).toBe(4.22);
  });

  it('leaves out indicators, sub-values and aspects without any score', () => {
    const result = reportScores(subValues, [{ indicatorId: 'i360', score: 4 }], []);

    const harmonis = result.aspects.find((a) => a.aspect === 'HARMONIS')!;
    expect(harmonis.subValues.map((s) => s.score)).toEqual([4, null]);
    expect(harmonis.score).toBe(4);
    expect(result.aspects.find((a) => a.aspect === 'SUPORTIF')?.score).toBeNull();
    expect(result.overall).toBe(4);
  });

  it('has no overall score when nothing was scored', () => {
    expect(reportScores(subValues, [], []).overall).toBeNull();
  });
});
