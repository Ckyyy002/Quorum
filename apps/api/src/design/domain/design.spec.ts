import { wibDay } from '../../common/wib';
import { deadlineProblem, moveProblem, nextMoves } from './design';

describe('design domain', () => {
  const facts = { revisions: 0, hasResult: true, hasDesigner: true };

  describe('nextMoves', () => {
    it('gives CMI the work steps and the requester the decision', () => {
      expect(nextMoves('SUBMITTED', 'CMI')).toEqual(['ACCEPTED', 'REJECTED']);
      expect(nextMoves('SUBMITTED', 'REQUESTER')).toEqual([]);
      expect(nextMoves('AWAITING_APPROVAL', 'REQUESTER')).toEqual(['DONE', 'REVISION']);
      expect(nextMoves('REVISION', 'CMI')).toEqual(['IN_PROGRESS']);
      expect(nextMoves('DONE', 'CMI')).toEqual([]);
    });
  });

  describe('moveProblem', () => {
    it('allows the happy path step by step', () => {
      expect(moveProblem('SUBMITTED', 'ACCEPTED', 'CMI', facts)).toBeNull();
      expect(moveProblem('ACCEPTED', 'IN_PROGRESS', 'CMI', facts)).toBeNull();
      expect(moveProblem('IN_PROGRESS', 'AWAITING_APPROVAL', 'CMI', facts)).toBeNull();
      expect(moveProblem('AWAITING_APPROVAL', 'DONE', 'REQUESTER', facts)).toBeNull();
    });

    it('answers 409 for a step the workflow does not have', () => {
      expect(moveProblem('SUBMITTED', 'DONE', 'CMI', facts)).toMatchObject({ status: 409 });
    });

    it('answers 403 when the other side tries a step', () => {
      expect(moveProblem('AWAITING_APPROVAL', 'DONE', 'CMI', facts)).toMatchObject({ status: 403 });
      expect(moveProblem('SUBMITTED', 'ACCEPTED', 'REQUESTER', facts)).toMatchObject({
        status: 403,
      });
    });

    it('needs a designer to accept and a reason to reject (400)', () => {
      expect(
        moveProblem('SUBMITTED', 'ACCEPTED', 'CMI', { ...facts, hasDesigner: false }),
      ).toMatchObject({ status: 400 });
      expect(moveProblem('SUBMITTED', 'REJECTED', 'CMI', facts)).toMatchObject({ status: 400 });
      expect(
        moveProblem('SUBMITTED', 'REJECTED', 'CMI', {
          ...facts,
          note: 'Brief belum jelas sama sekali.',
        }),
      ).toBeNull();
    });

    it('needs the result before asking for approval (409)', () => {
      expect(
        moveProblem('IN_PROGRESS', 'AWAITING_APPROVAL', 'CMI', { ...facts, hasResult: false }),
      ).toMatchObject({ status: 409 });
    });

    it('allows two revisions with a note, and refuses a third (409)', () => {
      const revise = (revisions: number, note?: string) =>
        moveProblem('AWAITING_APPROVAL', 'REVISION', 'REQUESTER', { ...facts, revisions, note });
      expect(revise(1, 'Warna logo terlalu gelap.')).toBeNull();
      expect(revise(1)).toMatchObject({ status: 400 });
      expect(revise(2, 'Warna logo terlalu gelap.')).toMatchObject({ status: 409 });
    });
  });

  it('deadlineProblem wants at least three days ahead, today not counted', () => {
    const today = wibDay('2026-12-10');
    expect(deadlineProblem(wibDay('2026-12-13'), today)).toBeNull();
    expect(deadlineProblem(wibDay('2026-12-12'), today)).toMatch(/3 days/);
  });
});
