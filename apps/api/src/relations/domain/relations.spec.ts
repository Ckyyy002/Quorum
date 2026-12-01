import { wibDay } from '../../common/wib';
import {
  canMoveCollaboration,
  canMoveRequest,
  contactProblem,
  counterpartProblem,
  deadlineProblem,
  endingSoon,
} from './relations';

describe('relations domain', () => {
  const now = new Date('2026-12-01T03:00:00Z'); // 10:00 WIB

  describe('canMoveCollaboration', () => {
    it('moves one step forward at a time', () => {
      expect(canMoveCollaboration('PENJAJAKAN', 'NEGOSIASI')).toBe(true);
      expect(canMoveCollaboration('NEGOSIASI', 'DISEPAKATI')).toBe(true);
      expect(canMoveCollaboration('DISEPAKATI', 'SELESAI')).toBe(true);
      expect(canMoveCollaboration('PENJAJAKAN', 'DISEPAKATI')).toBe(false);
      expect(canMoveCollaboration('NEGOSIASI', 'PENJAJAKAN')).toBe(false);
    });

    it('cancels from any running step but never reopens a final one', () => {
      expect(canMoveCollaboration('DISEPAKATI', 'BATAL')).toBe(true);
      expect(canMoveCollaboration('SELESAI', 'BATAL')).toBe(false);
      expect(canMoveCollaboration('BATAL', 'PENJAJAKAN')).toBe(false);
    });
  });

  describe('canMoveRequest', () => {
    it('goes DITERIMA → DIPROSES → TERPENUHI, and may be refused before it is met', () => {
      expect(canMoveRequest('DITERIMA', 'DIPROSES')).toBe(true);
      expect(canMoveRequest('DIPROSES', 'TERPENUHI')).toBe(true);
      expect(canMoveRequest('DITERIMA', 'TIDAK_TERPENUHI')).toBe(true);
      expect(canMoveRequest('DITERIMA', 'TERPENUHI')).toBe(false);
      expect(canMoveRequest('TERPENUHI', 'DIPROSES')).toBe(false);
    });
  });

  describe('endingSoon', () => {
    it('flags a running collaboration ending within 30 days, including an overdue one', () => {
      expect(endingSoon({ status: 'DISEPAKATI', endDate: wibDay('2026-12-31') }, now)).toBe(true);
      expect(endingSoon({ status: 'NEGOSIASI', endDate: wibDay('2026-11-20') }, now)).toBe(true);
    });

    it('does not flag a later end, no end date, or a finished collaboration', () => {
      expect(endingSoon({ status: 'DISEPAKATI', endDate: wibDay('2027-01-05') }, now)).toBe(false);
      expect(endingSoon({ status: 'DISEPAKATI', endDate: null }, now)).toBe(false);
      expect(endingSoon({ status: 'SELESAI', endDate: wibDay('2026-12-10') }, now)).toBe(false);
    });
  });

  it('counterpartProblem wants exactly one of partner or alumnus', () => {
    expect(counterpartProblem('p', null)).toBeNull();
    expect(counterpartProblem(undefined, 'a')).toBeNull();
    expect(counterpartProblem('p', 'a')).toMatch(/exactly one/);
    expect(counterpartProblem(null, undefined)).toMatch(/exactly one/);
  });

  it('contactProblem refuses a contact without consent', () => {
    expect(contactProblem(false, '0812')).toMatch(/consentToContact/);
    expect(contactProblem(true, '0812')).toBeNull();
    expect(contactProblem(false, null)).toBeNull();
  });

  it('deadlineProblem refuses a day that is over, but not today', () => {
    expect(deadlineProblem(wibDay('2026-11-30'), now)).toMatch(/passed/);
    expect(deadlineProblem(wibDay('2026-12-01'), now)).toBeNull();
  });
});
