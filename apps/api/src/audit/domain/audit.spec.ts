import { changes } from './audit';

describe('changes', () => {
  it('keeps only the fields that changed, dates as ISO strings', () => {
    const result = changes(
      { id: 'p1', name: 'Oprec', status: 'PLANNED', eventDate: new Date('2026-12-10T17:00:00Z') },
      {
        id: 'p1',
        name: 'Oprec',
        status: 'ONGOING',
        eventDate: new Date('2026-12-11T17:00:00Z'),
        updatedAt: new Date(),
      },
    );

    expect(result).toEqual({
      before: { status: 'PLANNED', eventDate: '2026-12-10T17:00:00.000Z' },
      after: { status: 'ONGOING', eventDate: '2026-12-11T17:00:00.000Z' },
    });
  });

  it('keeps every field of a create and of a delete, without bookkeeping columns', () => {
    expect(changes(null, { id: 't1', title: 'Desain poster', updatedById: 'u1' })).toEqual({
      before: null,
      after: { title: 'Desain poster' },
    });
    expect(changes({ id: 't1', title: 'Desain poster' }, null)).toEqual({
      before: { title: 'Desain poster' },
      after: null,
    });
  });

  it('reports a field that appears or disappears as null on the other side', () => {
    expect(changes({ status: 'IN_REVIEW' }, { status: 'IN_REVIEW', note: 'Cek RAB' })).toEqual({
      before: { note: null },
      after: { note: 'Cek RAB' },
    });
  });

  it('records nothing when nothing changed', () => {
    expect(changes({ a: 1 }, { a: 1 })).toEqual({ before: {}, after: {} });
  });
});
