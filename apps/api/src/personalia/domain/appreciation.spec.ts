import { rankAppreciation, type Candidate } from './appreciation';

const c = (id: string, over: Partial<Candidate>): Candidate => ({
  membershipId: id,
  name: id,
  position: 'STAFF',
  roleGroup: 'STAFF',
  departmentId: 'd1',
  overall: 3,
  ...over,
});

describe('rankAppreciation', () => {
  it('picks the best Staf of every department, Asisten Biro included', () => {
    const winners = rankAppreciation([
      c('a', { overall: 4 }),
      c('b', { overall: 4.5 }),
      c('x', { departmentId: 'd2', overall: 3 }),
      c('asisten', { position: 'ASISTEN_BIRO', departmentId: 'personalia', overall: 4 }),
    ]);

    expect(
      winners
        .filter((w) => w.category === 'STAFF')
        .map((w) => w.membershipId)
        .sort(),
    ).toEqual(['asisten', 'b', 'x']);
  });

  it('ranks the top 3 Kawakabiro (Kabiro and Wakabiro together) with places', () => {
    const lead = (id: string, overall: number, position = 'KEPALA_BIRO') =>
      c(id, { position, roleGroup: 'BIRO_LEAD', overall });
    const winners = rankAppreciation([
      lead('k1', 3),
      lead('w1', 5, 'WAKIL_KEPALA_BIRO'),
      lead('k2', 4),
      lead('w2', 2, 'WAKIL_KEPALA_BIRO'),
    ]).filter((w) => w.category === 'BIRO_LEAD');

    expect(winners.map((w) => [w.membershipId, w.rank])).toEqual([
      ['w1', 1],
      ['k2', 2],
      ['k1', 3],
    ]);
  });

  it('keeps Kadep and Sekdep apart and breaks a tie by name', () => {
    const winners = rankAppreciation([
      c('Budi', { position: 'KEPALA_DEPARTEMEN', roleGroup: 'DEPT_LEAD', overall: 4 }),
      c('Ani', { position: 'KEPALA_DEPARTEMEN', roleGroup: 'DEPT_LEAD', overall: 4 }),
      c('Sari', { position: 'SEKRETARIS_DEPARTEMEN', roleGroup: 'DEPT_LEAD', overall: 3 }),
    ]);

    expect(
      winners.filter((w) => w.category === 'KEPALA_DEPARTEMEN').map((w) => w.membershipId),
    ).toEqual(['Ani', 'Budi']);
    expect(winners.filter((w) => w.category === 'SEKRETARIS_DEPARTEMEN')).toHaveLength(1);
  });

  it('leaves out people without a score and BPH', () => {
    expect(
      rankAppreciation([
        c('none', { overall: null }),
        c('ketua', { position: 'KETUA', roleGroup: 'KETUA', departmentId: null, overall: 5 }),
      ]),
    ).toEqual([]);
  });
});
