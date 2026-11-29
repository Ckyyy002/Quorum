import { wibDay, wibYmd } from '../../common/wib';
import { compareTrackerRows, csvCell, trackerCsv, trackerRow } from './tracker';

const now = new Date('2026-12-05T03:00:00Z'); // 5 Dec 2026, 10:00 WIB

describe('trackerRow', () => {
  it('shows both stages, the earliest open deadline and a late flag', () => {
    // Arrange: SUBMIT was due 2 Dec and is still open, so it is late and comes first.
    const proker = {
      eventDate: wibDay('2026-12-20'),
      documents: [
        {
          id: 'p',
          type: 'PROPOSAL' as const,
          status: 'DRAFT' as const,
          deadlines: [
            {
              step: 'KAPRODI_DISCUSSION',
              dueDate: wibDay('2026-11-29'),
              doneAt: wibDay('2026-11-28'),
            },
            { step: 'SUBMIT', dueDate: wibDay('2026-12-02'), doneAt: null },
            { step: 'PENGESAHAN', dueDate: wibDay('2026-12-05'), doneAt: null },
          ],
        },
      ],
    };

    // Act
    const row = trackerRow(proker, now);

    // Assert
    expect(row).toEqual({
      proposal: { id: 'p', status: 'DRAFT' },
      lpj: null,
      nextDeadline: { step: 'SUBMIT', dueDate: wibDay('2026-12-02') },
      late: true,
    });
  });

  it('has no deadline and is not late for a proker without documents', () => {
    expect(trackerRow({ eventDate: null, documents: [] }, now)).toEqual({
      proposal: null,
      lpj: null,
      nextDeadline: null,
      late: false,
    });
  });
});

describe('compareTrackerRows', () => {
  const row = (due: string | null, event: string | null) => ({
    proposal: null,
    lpj: null,
    late: false,
    nextDeadline: due ? { step: 'SUBMIT', dueDate: wibDay(due) } : null,
    eventDate: event ? wibDay(event) : null,
  });

  it('sorts by nearest open deadline, then event day, with blanks last', () => {
    const rows = [
      row(null, '2026-12-10'),
      row('2026-12-08', '2026-12-30'),
      row(null, null),
      row('2026-12-03', '2026-12-25'),
    ];

    const sorted = [...rows].sort(compareTrackerRows);

    expect(sorted).toEqual([rows[3], rows[1], rows[0], rows[2]]);
  });
});

describe('csvCell', () => {
  it('leaves plain text alone and quotes commas, quotes and newlines', () => {
    expect(csvCell('Bluecamp')).toBe('Bluecamp');
    expect(csvCell('Bakti, Sosial')).toBe('"Bakti, Sosial"');
    expect(csvCell('The "Big" One')).toBe('"The ""Big"" One"');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('defuses a cell a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+62')).toBe("'+62");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });
});

describe('trackerCsv', () => {
  it('writes a BOM, the header and one CRLF line per row with WIB days', () => {
    // Arrange
    const row = {
      name: 'Bluecamp',
      status: 'PLANNED',
      eventDate: wibDay('2026-12-20'),
      department: { name: 'SRD' },
      proposal: { id: 'p', status: 'IN_REVIEW' as const },
      lpj: null,
      nextDeadline: { step: 'PENGESAHAN', dueDate: wibDay('2026-12-05') },
      late: true,
    };

    // Act
    const csv = trackerCsv([row], wibYmd);

    // Assert
    const [header, line, end] = csv.split('\r\n');
    expect(header?.startsWith('﻿Proker,Departemen,')).toBe(true);
    expect(line).toBe('Bluecamp,SRD,2026-12-20,PLANNED,IN_REVIEW,,PENGESAHAN,2026-12-05,ya');
    expect(end).toBe('');
  });

  it('leaves the cells of a proker without date, documents or deadline empty', () => {
    const row = {
      name: 'Draft idea',
      status: 'PLANNED',
      eventDate: null,
      department: { name: 'IA' },
      proposal: null,
      lpj: null,
      nextDeadline: null,
      late: false,
    };

    const line = trackerCsv([row], wibYmd).split('\r\n')[1];

    expect(line).toBe('Draft idea,IA,,PLANNED,,,,,tidak');
  });
});
