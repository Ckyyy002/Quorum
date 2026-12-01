import {
  can,
  documentVisibility,
  type Actor,
  type ActorMembership,
  type DocumentVisibility,
  type Scope,
} from './policy';
import { roleGroupOf, type Position } from './role-group';

const member = (position: Position, over: Partial<ActorMembership> = {}): Actor => ({
  userId: 'u1',
  isAdmin: false,
  membership: {
    id: 'm1',
    position,
    roleGroup: roleGroupOf(position),
    kesekjenanId: null,
    departmentId: null,
    biroId: null,
    coversKesekjenanId: null,
    ...over,
  },
});
const admin: Actor = { userId: 'a', isAdmin: true, membership: null };
const guest: Actor = { userId: 'g', isAdmin: false, membership: null };

describe('role groups', () => {
  it('groups numbered and deputy positions with their leader', () => {
    expect(roleGroupOf('SEKJEN_ADMINISTRASI_2')).toBe('SEKJEN_ADM');
    expect(roleGroupOf('WAKIL_KEPALA_BIRO')).toBe('BIRO_LEAD');
    expect(roleGroupOf('ASISTEN_BIRO')).toBe('STAFF');
  });
});

describe('policy', () => {
  it('lets only admins manage the structure', () => {
    expect(can(admin, 'org:manage')).toBe(true);
    expect(can(member('KETUA'), 'org:manage')).toBe(false);
    expect(can(guest, 'org:manage')).toBe(false);
  });

  describe('department:overview', () => {
    const scope = { departmentId: 'srd', kesekjenanId: 'pengembangan' };

    it('allows admin and Ketua everywhere', () => {
      expect(can(admin, 'department:overview', scope)).toBe(true);
      expect(can(member('KETUA'), 'department:overview', scope)).toBe(true);
    });

    it('allows the Sekjen Bidang of the kesekjenan, not another one', () => {
      const own = member('SEKJEN_BIDANG', { kesekjenanId: 'pengembangan' });
      const other = member('SEKJEN_BIDANG', { kesekjenanId: 'relasi' });

      expect(can(own, 'department:overview', scope)).toBe(true);
      expect(can(other, 'department:overview', scope)).toBe(false);
    });

    it('allows a Dept lead of that department only', () => {
      expect(
        can(member('SEKRETARIS_DEPARTEMEN', { departmentId: 'srd' }), 'department:overview', scope),
      ).toBe(true);
      expect(
        can(member('KEPALA_DEPARTEMEN', { departmentId: 'sw' }), 'department:overview', scope),
      ).toBe(false);
    });

    it('denies biro leads, staff and guests', () => {
      expect(
        can(member('KEPALA_BIRO', { departmentId: 'srd' }), 'department:overview', scope),
      ).toBe(false);
      expect(can(member('STAFF', { departmentId: 'srd' }), 'department:overview', scope)).toBe(
        false,
      );
      expect(can(guest, 'department:overview', scope)).toBe(false);
    });
  });

  describe('kesekjenan:overview', () => {
    const scope = { kesekjenanId: 'pengembangan' };

    it('allows the Sekjen Bidang of that kesekjenan and Ketua', () => {
      expect(
        can(
          member('SEKJEN_BIDANG', { kesekjenanId: 'pengembangan' }),
          'kesekjenan:overview',
          scope,
        ),
      ).toBe(true);
      expect(can(member('KETUA'), 'kesekjenan:overview', scope)).toBe(true);
    });

    it('denies another Sekjen Bidang and a Dept lead', () => {
      expect(
        can(member('SEKJEN_BIDANG', { kesekjenanId: 'relasi' }), 'kesekjenan:overview', scope),
      ).toBe(false);
      expect(
        can(
          member('KEPALA_DEPARTEMEN', { kesekjenanId: 'pengembangan' }),
          'kesekjenan:overview',
          scope,
        ),
      ).toBe(false);
    });
  });

  describe('proker rules (US-3)', () => {
    const proker = {
      departmentId: 'srd',
      kesekjenanId: 'pengembangan',
      biroId: 'kaderisasi',
      picMembershipId: 'pic',
      periodActive: true,
    };
    const kadep = member('KEPALA_DEPARTEMEN', { departmentId: 'srd' });
    const kabiro = member('KEPALA_BIRO', { departmentId: 'srd', biroId: 'kaderisasi' });
    const otherKabiro = member('KEPALA_BIRO', { departmentId: 'srd', biroId: 'riset' });
    const pic = member('STAFF', { id: 'pic', departmentId: 'srd', biroId: 'kaderisasi' });
    const staff = member('STAFF', { departmentId: 'srd', biroId: 'kaderisasi' });

    it('lets every member and the admin view detail, but not a guest', () => {
      expect(can(staff, 'proker:view')).toBe(true);
      expect(can(admin, 'proker:view')).toBe(true);
      expect(can(guest, 'proker:view')).toBe(false);
    });

    it('lets only the Dept lead of the department manage (create, delete, assign)', () => {
      expect(can(kadep, 'proker:manage', proker)).toBe(true);
      expect(
        can(member('KEPALA_DEPARTEMEN', { departmentId: 'ia' }), 'proker:manage', proker),
      ).toBe(false);
      expect(can(kabiro, 'proker:manage', proker)).toBe(false);
      expect(can(pic, 'proker:manage', proker)).toBe(false);
      expect(can(member('KETUA'), 'proker:manage', proker)).toBe(false);
    });

    it('treats a Sekjen Bidang as Dept lead of a special biro in its own kesekjenan only', () => {
      const sekjen = member('SEKJEN_BIDANG', { kesekjenanId: 'personalia' });
      const biroPersonalia = {
        departmentId: 'bp',
        kesekjenanId: 'personalia',
        specialBiro: true,
        periodActive: true,
      };

      expect(can(sekjen, 'proker:manage', biroPersonalia)).toBe(true);
      expect(can(sekjen, 'proker:manage', { ...biroPersonalia, specialBiro: false })).toBe(false);
      expect(can(sekjen, 'proker:manage', { ...biroPersonalia, kesekjenanId: 'relasi' })).toBe(
        false,
      );
    });

    it('lets Ketua, Dept lead, the executing biro lead and the PIC edit details', () => {
      expect(can(member('KETUA'), 'proker:edit', proker)).toBe(true);
      expect(can(kadep, 'proker:edit', proker)).toBe(true);
      expect(can(kabiro, 'proker:edit', proker)).toBe(true);
      expect(can(pic, 'proker:edit', proker)).toBe(true);
    });

    it('denies editing to another biro lead, staff and Sekjen Bidang', () => {
      expect(can(otherKabiro, 'proker:edit', proker)).toBe(false);
      expect(can(staff, 'proker:edit', proker)).toBe(false);
      expect(
        can(member('SEKJEN_BIDANG', { kesekjenanId: 'pengembangan' }), 'proker:edit', proker),
      ).toBe(false);
    });

    it('lets the people running the proker change its status, not the Ketua', () => {
      expect(can(kabiro, 'proker:status', proker)).toBe(true);
      expect(can(pic, 'proker:status', proker)).toBe(true);
      expect(can(member('KETUA'), 'proker:status', proker)).toBe(false);
    });

    it('lets Dept lead, biro lead and PIC tick the checklist, not staff or Ketua', () => {
      expect(can(kadep, 'checklist:tick', proker)).toBe(true);
      expect(can(kabiro, 'checklist:tick', proker)).toBe(true);
      expect(can(pic, 'checklist:tick', proker)).toBe(true);
      expect(can(staff, 'checklist:tick', proker)).toBe(false);
      expect(can(member('KETUA'), 'checklist:tick', proker)).toBe(false);
    });

    it('lets Dept lead, biro lead and PIC fill the evaluation, not staff or Ketua (US-3.10)', () => {
      expect(can(kadep, 'proker:evaluate', proker)).toBe(true);
      expect(can(kabiro, 'proker:evaluate', proker)).toBe(true);
      expect(can(pic, 'proker:evaluate', proker)).toBe(true);
      expect(can(staff, 'proker:evaluate', proker)).toBe(false);
      expect(can(member('KETUA'), 'proker:evaluate', proker)).toBe(false);
      expect(can(pic, 'proker:evaluate', { ...proker, periodActive: false })).toBe(false);
    });

    it('lets only the Dept lead and the PIC set the committee', () => {
      expect(can(kadep, 'committee:set', proker)).toBe(true);
      expect(can(pic, 'committee:set', proker)).toBe(true);
      expect(can(kabiro, 'committee:set', proker)).toBe(false);
    });

    it('shows a biro overview to its leads and the units above, not to another biro or staff', () => {
      const biro = { departmentId: 'srd', kesekjenanId: 'pengembangan', biroId: 'kaderisasi' };

      expect(can(kabiro, 'biro:overview', biro)).toBe(true);
      expect(can(kadep, 'biro:overview', biro)).toBe(true);
      expect(
        can(member('SEKJEN_BIDANG', { kesekjenanId: 'pengembangan' }), 'biro:overview', biro),
      ).toBe(true);
      expect(can(member('KETUA'), 'biro:overview', biro)).toBe(true);
      expect(can(otherKabiro, 'biro:overview', biro)).toBe(false);
      expect(can(staff, 'biro:overview', biro)).toBe(false);
      expect(can(member('SEKJEN_BIDANG', { kesekjenanId: 'relasi' }), 'biro:overview', biro)).toBe(
        false,
      );
    });

    describe('tasks (US-4)', () => {
      const task = { ...proker, assigneeMembershipId: 'assignee' };
      const assignee = member('STAFF', {
        id: 'assignee',
        departmentId: 'srd',
        biroId: 'kaderisasi',
      });

      it('lets the Dept lead, the executing biro lead and the PIC manage tasks', () => {
        expect(can(kadep, 'task:manage', task)).toBe(true);
        expect(can(kabiro, 'task:manage', task)).toBe(true);
        expect(can(pic, 'task:manage', task)).toBe(true);
      });

      it('denies managing tasks to the assignee, another biro lead and the Ketua', () => {
        expect(can(assignee, 'task:manage', task)).toBe(false);
        expect(can(otherKabiro, 'task:manage', task)).toBe(false);
        expect(can(member('KETUA'), 'task:manage', task)).toBe(false);
      });

      it('lets the assignee move their own task, but not other staff', () => {
        expect(can(assignee, 'task:status', task)).toBe(true);
        expect(can(staff, 'task:status', task)).toBe(false);
        expect(can(kabiro, 'task:status', task)).toBe(true);
      });

      it('denies task writes in a past period, even to the assignee (G5)', () => {
        const past = { ...task, periodActive: false };

        expect(can(kadep, 'task:manage', past)).toBe(false);
        expect(can(assignee, 'task:status', past)).toBe(false);
      });
    });

    it('denies every write in a past period (G5)', () => {
      const past = { ...proker, periodActive: false };

      expect(can(kadep, 'proker:manage', past)).toBe(false);
      expect(can(member('KETUA'), 'proker:edit', past)).toBe(false);
      expect(can(pic, 'proker:status', past)).toBe(false);
      expect(can(pic, 'checklist:tick', past)).toBe(false);
      expect(can(pic, 'committee:set', past)).toBe(false);
    });
  });

  describe('documents (US-5)', () => {
    const doc = {
      kesekjenanId: 'pengembangan',
      departmentId: 'srd',
      biroId: 'kaderisasi',
      picMembershipId: 'pic',
      periodActive: true,
      authorId: 'author',
      documentStatus: 'IN_REVIEW',
      adminCovered: true,
      financeCovered: true,
    };
    const adm = (kesekjenan: string) =>
      member('SEKJEN_ADMINISTRASI_1', { coversKesekjenanId: kesekjenan });
    const keu = (kesekjenan: string) =>
      member('SEKJEN_KEUANGAN_2', { coversKesekjenanId: kesekjenan });

    it('lets D, B and P draft, but only the Dept lead submit', () => {
      const kadep = member('KEPALA_DEPARTEMEN', { departmentId: 'srd' });
      const kabiro = member('KEPALA_BIRO', { departmentId: 'srd', biroId: 'kaderisasi' });
      const picActor = member('STAFF', { id: 'pic', departmentId: 'srd' });

      expect(can(kadep, 'document:draft', doc)).toBe(true);
      expect(can(kabiro, 'document:draft', doc)).toBe(true);
      expect(can(picActor, 'document:draft', doc)).toBe(true);
      expect(can(member('STAFF', { departmentId: 'srd' }), 'document:draft', doc)).toBe(false);
      expect(can(kadep, 'document:submit', doc)).toBe(true);
      expect(can(kabiro, 'document:submit', doc)).toBe(false);
    });

    it('lets only the covering Sekjen Adm or Keu review', () => {
      expect(can(adm('pengembangan'), 'document:review', doc)).toBe(true);
      expect(can(keu('pengembangan'), 'document:review', doc)).toBe(true);
      expect(can(adm('relasi'), 'document:review', doc)).toBe(false);
      expect(can(member('KETUA'), 'document:review', doc)).toBe(false);
    });

    it('lets any Sekjen Adm or Keu review a kesekjenan nobody covers', () => {
      const uncovered = { ...doc, adminCovered: false, financeCovered: false };

      expect(can(adm('relasi'), 'document:review', uncovered)).toBe(true);
      expect(can(keu('relasi'), 'document:review', uncovered)).toBe(true);
    });

    it('never lets the author review or approve their own document (G9)', () => {
      const own = { ...doc, authorId: 'u1' };

      expect(can(adm('pengembangan'), 'document:review', own)).toBe(false);
      expect(can(member('KETUA'), 'document:approve', own)).toBe(false);
      expect(can(member('KETUA'), 'document:approve', doc)).toBe(true);
    });

    it('lets only the covering Sekjen Keu verify SPJ (US-13.2)', () => {
      expect(can(keu('pengembangan'), 'spj:verify', doc)).toBe(true);
      expect(can(keu('relasi'), 'spj:verify', doc)).toBe(false);
      expect(can(adm('pengembangan'), 'spj:verify', doc)).toBe(false);
      expect(can(keu('pengembangan'), 'spj:verify', { ...doc, periodActive: false })).toBe(false);
    });

    it('lets the Dept lead or the covering Sekjen Adm archive, not the Sekjen Keu', () => {
      expect(
        can(member('KEPALA_DEPARTEMEN', { departmentId: 'srd' }), 'document:archive', doc),
      ).toBe(true);
      expect(can(adm('pengembangan'), 'document:archive', doc)).toBe(true);
      expect(can(keu('pengembangan'), 'document:archive', doc)).toBe(false);
    });

    it('shows drafts only to people involved, and signed documents to every member', () => {
      const otherStaff = member('STAFF', { departmentId: 'ia' });
      const sekjenBidang = member('SEKJEN_BIDANG', { kesekjenanId: 'pengembangan' });

      expect(can(otherStaff, 'document:view', doc)).toBe(false);
      expect(can(member('STAFF', { departmentId: 'srd' }), 'document:view', doc)).toBe(true);
      expect(can(sekjenBidang, 'document:view', doc)).toBe(true);
      expect(can(adm('pengembangan'), 'document:view', doc)).toBe(true);
      expect(can(otherStaff, 'document:view', { ...doc, documentStatus: 'SIGNED' })).toBe(true);
      expect(can(guest, 'document:view', { ...doc, documentStatus: 'ARCHIVED' })).toBe(false);
    });

    it('blocks every document change in a past period (G5)', () => {
      const past = { ...doc, periodActive: false };

      expect(can(adm('pengembangan'), 'document:review', past)).toBe(false);
      expect(can(member('KETUA'), 'document:approve', past)).toBe(false);
      expect(
        can(member('KEPALA_DEPARTEMEN', { departmentId: 'srd' }), 'document:submit', past),
      ).toBe(false);
    });
  });

  describe('documentVisibility (US-8.2)', () => {
    /** The same test the repository's where clause applies. */
    const visible = (v: DocumentVisibility, d: Scope) =>
      v.all ||
      (v.finalStages && (d.documentStatus === 'SIGNED' || d.documentStatus === 'ARCHIVED')) ||
      (!!v.departmentId && v.departmentId === d.departmentId) ||
      (!!v.picMembershipId && v.picMembershipId === d.picMembershipId) ||
      v.kesekjenanIds.includes(d.kesekjenanId ?? '');

    // k1 is covered by both Sekjen roles, k2 by nobody.
    const docs: Scope[] = ['DRAFT', 'IN_REVIEW', 'SIGNED', 'ARCHIVED'].flatMap((documentStatus) =>
      [
        { kesekjenanId: 'k1', departmentId: 'srd', adminCovered: true, financeCovered: true },
        { kesekjenanId: 'k2', departmentId: 'ia', adminCovered: false, financeCovered: false },
      ].flatMap((unit) => [
        { ...unit, documentStatus, picMembershipId: 'm1' },
        { ...unit, documentStatus, picMembershipId: 'other' },
      ]),
    );
    const actors: Actor[] = [
      admin,
      guest,
      member('KETUA'),
      member('SEKJEN_BIDANG', { kesekjenanId: 'k1' }),
      member('SEKJEN_ADMINISTRASI_1', { coversKesekjenanId: 'k1' }),
      member('SEKJEN_KEUANGAN_2', { coversKesekjenanId: 'k1' }),
      member('KEPALA_DEPARTEMEN', { departmentId: 'srd', kesekjenanId: 'k1' }),
      member('STAFF', { departmentId: 'ia', kesekjenanId: 'k2' }),
    ];

    it.each(actors.map((a) => [a.membership?.position ?? (a.isAdmin ? 'admin' : 'guest'), a]))(
      'agrees with document:view for %s',
      (_, actor) => {
        const v = documentVisibility(actor, ['k2']);
        for (const d of docs) {
          expect([d, visible(v, d)]).toEqual([d, can(actor, 'document:view', d)]);
        }
      },
    );
  });

  it('opens the tracker to leaders, not to staff or guests', () => {
    expect(can(member('SEKJEN_KEUANGAN_1'), 'tracker:view')).toBe(true);
    expect(can(member('SEKRETARIS_DEPARTEMEN'), 'tracker:view')).toBe(true);
    expect(can(member('KEPALA_BIRO'), 'tracker:view')).toBe(false);
    expect(can(guest, 'tracker:view')).toBe(false);
  });

  describe('meetings (US-6)', () => {
    const active = { periodActive: true };

    it('lets any BPH member organize BPH and Kabinet meetings, not a Dept lead', () => {
      for (const type of ['BPH', 'KABINET']) {
        expect(can(member('SEKJEN_BIDANG'), 'meeting:schedule', { meetingType: type })).toBe(true);
        expect(can(member('SEKJEN_KEUANGAN_2'), 'meeting:schedule', { meetingType: type })).toBe(
          true,
        );
        expect(can(member('KEPALA_DEPARTEMEN'), 'meeting:schedule', { meetingType: type })).toBe(
          false,
        );
      }
    });

    it('ties unit meetings to the leader of that unit', () => {
      const kesekjenan = { ...active, meetingType: 'KESEKJENAN', kesekjenanId: 'k1' };
      const dept = { ...active, meetingType: 'DEPARTEMEN', departmentId: 'srd' };
      const biro = { ...active, meetingType: 'BIRO', departmentId: 'srd', biroId: 'kad' };
      const proker = {
        ...active,
        meetingType: 'PROKER',
        departmentId: 'srd',
        picMembershipId: 'm1',
      };

      expect(
        can(member('SEKJEN_BIDANG', { kesekjenanId: 'k1' }), 'meeting:schedule', kesekjenan),
      ).toBe(true);
      expect(
        can(member('SEKJEN_BIDANG', { kesekjenanId: 'k2' }), 'meeting:schedule', kesekjenan),
      ).toBe(false);
      expect(
        can(member('SEKRETARIS_DEPARTEMEN', { departmentId: 'srd' }), 'meeting:schedule', dept),
      ).toBe(true);
      expect(can(member('KEPALA_BIRO', { biroId: 'kad' }), 'meeting:schedule', biro)).toBe(true);
      expect(can(member('KEPALA_BIRO', { biroId: 'kad' }), 'meeting:schedule', dept)).toBe(false);
      expect(can(member('STAFF'), 'meeting:schedule', proker)).toBe(true);
      expect(can(member('STAFF', { id: 'm2' }), 'meeting:schedule', proker)).toBe(false);
      expect(can(member('KETUA'), 'meeting:schedule', { meetingType: 'UNKNOWN' })).toBe(false);
    });

    it('blocks unit meetings in a past period (G5)', () => {
      const past = { periodActive: false, meetingType: 'DEPARTEMEN', departmentId: 'srd' };

      expect(
        can(member('KEPALA_DEPARTEMEN', { departmentId: 'srd' }), 'meeting:schedule', past),
      ).toBe(false);
    });

    it('shows a meeting to invitees, the organizer, the Ketua and Sekjen Adm', () => {
      const meeting = { organizerMembershipId: 'org', inviteeMembershipIds: ['m1'] };

      expect(can(member('STAFF'), 'meeting:view', meeting)).toBe(true);
      expect(can(member('STAFF', { id: 'org' }), 'meeting:view', meeting)).toBe(true);
      expect(can(member('STAFF', { id: 'x' }), 'meeting:view', meeting)).toBe(false);
      expect(can(member('SEKJEN_ADMINISTRASI_2', { id: 'x' }), 'meeting:view', meeting)).toBe(true);
      expect(can(guest, 'meeting:view', meeting)).toBe(false);
    });

    it('lets only the organizer change it, in the active period', () => {
      const meeting = { ...active, organizerMembershipId: 'm1' };

      expect(can(member('STAFF'), 'meeting:organize', meeting)).toBe(true);
      expect(can(member('KETUA', { id: 'k' }), 'meeting:organize', meeting)).toBe(false);
      expect(can(member('STAFF'), 'meeting:organize', { ...meeting, periodActive: false })).toBe(
        false,
      );
    });

    it('lets only invitees check in, not the Ketua who merely sees it (US-7.1 AC2)', () => {
      const meeting = { ...active, organizerMembershipId: 'org', inviteeMembershipIds: ['m1'] };

      expect(can(member('STAFF'), 'attendance:check-in', meeting)).toBe(true);
      expect(can(member('KETUA', { id: 'k' }), 'attendance:check-in', meeting)).toBe(false);
      expect(can(guest, 'attendance:check-in', meeting)).toBe(false);
      expect(can(member('STAFF'), 'attendance:check-in', { ...meeting, periodActive: false })).toBe(
        false,
      );
    });
  });

  it('opens the organization dashboard to Admin, Ketua and every Sekjen, the budget to Ketua and Sekjen Keu (US-9)', () => {
    expect(can(admin, 'dashboard:organization')).toBe(true);
    expect(can(member('SEKJEN_BIDANG'), 'dashboard:organization')).toBe(true);
    expect(can(member('SEKJEN_ADMINISTRASI_1'), 'dashboard:organization')).toBe(true);
    expect(can(member('KEPALA_DEPARTEMEN'), 'dashboard:organization')).toBe(false);
    expect(can(guest, 'dashboard:organization')).toBe(false);

    expect(can(member('KETUA'), 'dashboard:budget')).toBe(true);
    expect(can(member('SEKJEN_KEUANGAN_2'), 'dashboard:budget')).toBe(true);
    expect(can(member('SEKJEN_ADMINISTRASI_1'), 'dashboard:budget')).toBe(false);
  });

  it('lets the meeting organizer manage and move its next-action tasks (US-6.3)', () => {
    const task = { periodActive: true, organizerMembershipId: 'm1', assigneeMembershipId: 'x' };

    expect(can(member('STAFF'), 'task:manage', task)).toBe(true);
    expect(can(member('STAFF'), 'task:status', task)).toBe(true);
    expect(can(member('STAFF', { id: 'm2' }), 'task:manage', task)).toBe(false);
    expect(can(member('STAFF', { id: 'm2' }), 'task:manage', { periodActive: true })).toBe(false);
  });
});

describe('aspirations (US-16)', () => {
  it('lets every Mahasiswa TC and the Admin use aspirations, not an unverified guest', () => {
    const verified: Actor = { ...guest, verifiedStudent: true };

    expect(can(member('STAFF'), 'aspiration:use')).toBe(true);
    expect(can(verified, 'aspiration:use')).toBe(true);
    expect(can(admin, 'aspiration:use')).toBe(true);
    expect(can(guest, 'aspiration:use')).toBe(false);
  });

  it('lets every functionary of Departemen SW manage them, nobody else', () => {
    expect(can(member('STAFF', { departmentCode: 'SW' }), 'aspiration:manage')).toBe(true);
    expect(can(member('KEPALA_DEPARTEMEN', { departmentCode: 'SW' }), 'aspiration:manage')).toBe(
      true,
    );
    expect(can(member('KEPALA_DEPARTEMEN', { departmentCode: 'SRD' }), 'aspiration:manage')).toBe(
      false,
    );
    expect(can(member('KETUA'), 'aspiration:manage')).toBe(false);
    expect(can(admin, 'aspiration:manage')).toBe(false);
  });
});

describe('competitions (US-17)', () => {
  it('lets every Mahasiswa TC and the Admin browse, not an unverified guest', () => {
    expect(can({ ...guest, verifiedStudent: true }, 'competition:view')).toBe(true);
    expect(can(admin, 'competition:view')).toBe(true);
    expect(can(guest, 'competition:view')).toBe(false);
  });

  it('lets only functionaries of Departemen RT manage them', () => {
    expect(can(member('STAFF', { departmentCode: 'RT' }), 'competition:manage')).toBe(true);
    expect(can(member('STAFF', { departmentCode: 'SW' }), 'competition:manage')).toBe(false);
    expect(can(admin, 'competition:manage')).toBe(false);
  });
});

describe('communities (US-18)', () => {
  it('lets every Mahasiswa TC browse and only Departemen STI manage', () => {
    expect(can({ ...guest, verifiedStudent: true }, 'community:view')).toBe(true);
    expect(can(guest, 'community:view')).toBe(false);
    expect(can(member('STAFF', { departmentCode: 'STI' }), 'community:manage')).toBe(true);
    expect(can(member('STAFF', { departmentCode: 'RT' }), 'community:manage')).toBe(false);
  });
});

describe('merch (US-19)', () => {
  const eddStaff = member('STAFF', { departmentCode: 'EDD' });
  const eddLead = member('SEKRETARIS_DEPARTEMEN', { departmentCode: 'EDD' });

  it('lets every Mahasiswa TC browse and only EDD manage', () => {
    expect(can({ ...guest, verifiedStudent: true }, 'merch:view')).toBe(true);
    expect(can(eddStaff, 'merch:manage')).toBe(true);
    expect(can(member('STAFF', { departmentCode: 'SW' }), 'merch:manage')).toBe(false);
  });

  it('shows costs and the report to EDD and the Sekjen Keuangan only', () => {
    expect(can(eddStaff, 'merch:report')).toBe(true);
    expect(can(member('SEKJEN_KEUANGAN_1'), 'merch:report')).toBe(true);
    expect(can(member('KETUA'), 'merch:report')).toBe(false);
  });

  it('lets only the Kadep/Sekdep of EDD record deposits', () => {
    expect(can(eddLead, 'merch:deposit')).toBe(true);
    expect(can(eddStaff, 'merch:deposit')).toBe(false);
    expect(can(member('KEPALA_DEPARTEMEN', { departmentCode: 'RT' }), 'merch:deposit')).toBe(false);
  });
});

describe('internal events (US-20)', () => {
  it('lets IA functionaries manage and only the Kadep/Sekdep IA publish', () => {
    expect(can(member('STAFF', { departmentCode: 'IA' }), 'internal-event:manage')).toBe(true);
    expect(can(member('STAFF', { departmentCode: 'IA' }), 'internal-event:publish')).toBe(false);
    expect(
      can(member('KEPALA_DEPARTEMEN', { departmentCode: 'IA' }), 'internal-event:publish'),
    ).toBe(true);
    expect(
      can(member('KEPALA_DEPARTEMEN', { departmentCode: 'SW' }), 'internal-event:manage'),
    ).toBe(false);
    expect(can({ ...guest, verifiedStudent: true }, 'internal-event:view')).toBe(true);
  });
});

describe('EA relations (US-21)', () => {
  const eaStaff = member('STAFF', { departmentCode: 'EA', departmentId: 'ea' });
  const proker = { periodActive: true, departmentId: 'd1', kesekjenanId: 'k1' };

  it('lets EA and BPH read the books, and only EA write them', () => {
    expect(can(eaStaff, 'relations:view')).toBe(true);
    expect(can(member('SEKJEN_KEUANGAN_1'), 'relations:view')).toBe(true);
    expect(can(member('STAFF', { departmentCode: 'SW' }), 'relations:view')).toBe(false);
    expect(can(admin, 'relations:view')).toBe(false);
    expect(can(eaStaff, 'relations:manage')).toBe(true);
    expect(can(member('KETUA'), 'relations:manage')).toBe(false);
  });

  it('lets only the Kadep/Sekdep of the proker department file a request in the active period', () => {
    const sekdep = member('SEKRETARIS_DEPARTEMEN', { departmentId: 'd1' });
    expect(can(sekdep, 'relations:request', proker)).toBe(true);
    expect(can(sekdep, 'relations:request', { ...proker, periodActive: false })).toBe(false);
    expect(can(member('STAFF', { departmentId: 'd1' }), 'relations:request', proker)).toBe(false);
    expect(
      can(member('KEPALA_DEPARTEMEN', { departmentId: 'd2' }), 'relations:request', proker),
    ).toBe(false);
  });

  it('shows a proker requests to its department, EA and BPH', () => {
    expect(can(member('STAFF', { departmentId: 'd1' }), 'relations:request-view', proker)).toBe(
      true,
    );
    expect(can(eaStaff, 'relations:request-view', proker)).toBe(true);
    expect(can(member('KETUA'), 'relations:request-view', proker)).toBe(true);
    expect(can(member('STAFF', { departmentId: 'd2' }), 'relations:request-view', proker)).toBe(
      false,
    );
    expect(can(guest, 'relations:request-view', proker)).toBe(false);
  });
});

describe('SRD programs (US-15)', () => {
  it('lets Mahasiswa TC view, SRD manage and only the Kadep/Sekdep SRD publish', () => {
    expect(can({ ...guest, verifiedStudent: true }, 'program:view')).toBe(true);
    expect(can(guest, 'program:view')).toBe(false);
    expect(can(member('STAFF', { departmentCode: 'SRD' }), 'program:manage')).toBe(true);
    expect(can(member('STAFF', { departmentCode: 'IA' }), 'program:manage')).toBe(false);
    expect(can(member('STAFF', { departmentCode: 'SRD' }), 'program:publish')).toBe(false);
    expect(can(member('SEKRETARIS_DEPARTEMEN', { departmentCode: 'SRD' }), 'program:publish')).toBe(
      true,
    );
  });
});

describe('SSD donations (US-22)', () => {
  it('lets Mahasiswa TC donate, SSD verify, and only the Kadep/Sekdep SSD manage drives', () => {
    expect(can({ ...guest, verifiedStudent: true }, 'donation:view')).toBe(true);
    expect(can(guest, 'donation:view')).toBe(false);
    expect(can(member('STAFF', { departmentCode: 'SSD' }), 'donation:verify')).toBe(true);
    expect(can(member('STAFF', { departmentCode: 'SRD' }), 'donation:verify')).toBe(false);
    expect(can(member('STAFF', { departmentCode: 'SSD' }), 'donation:manage')).toBe(false);
    expect(can(member('KEPALA_DEPARTEMEN', { departmentCode: 'SSD' }), 'donation:manage')).toBe(
      true,
    );
  });
});

describe('CMI design requests (US-23)', () => {
  const proker = { periodActive: true, departmentId: 'd1', biroId: 'b1', picMembershipId: 'pic' };
  const cmi = (position: Position, biroCode: string | null) =>
    member(position, { departmentCode: 'CMI', departmentId: 'cmi', biroCode });

  it('lets the PIC, the executing biro leads and the Kadep/Sekdep request, not other staff', () => {
    expect(can(member('STAFF', { id: 'pic', departmentId: 'd1' }), 'design:request', proker)).toBe(
      true,
    );
    expect(can(member('WAKIL_KEPALA_BIRO', { biroId: 'b1' }), 'design:request', proker)).toBe(true);
    expect(
      can(member('SEKRETARIS_DEPARTEMEN', { departmentId: 'd1' }), 'design:request', proker),
    ).toBe(true);
    expect(can(member('STAFF', { departmentId: 'd1' }), 'design:request', proker)).toBe(false);
    expect(
      can(member('KEPALA_DEPARTEMEN', { departmentId: 'd1' }), 'design:request', {
        ...proker,
        periodActive: false,
      }),
    ).toBe(false);
  });

  it('gives the work to Biro Creative Design and the Kadep/Sekdep CMI only', () => {
    expect(can(cmi('STAFF', 'CREATIVE_DESIGN'), 'design:process')).toBe(true);
    expect(can(cmi('KEPALA_DEPARTEMEN', null), 'design:process')).toBe(true);
    expect(can(cmi('STAFF', 'SOSIAL_MEDIA'), 'design:process')).toBe(false);
    expect(
      can(
        member('STAFF', { departmentCode: 'SRD', biroCode: 'CREATIVE_DESIGN' }),
        'design:process',
      ),
    ).toBe(false);
  });

  it('shows a proker requests to its department, Creative Design and BPH', () => {
    expect(can(member('STAFF', { departmentId: 'd1' }), 'design:view', proker)).toBe(true);
    expect(can(cmi('STAFF', 'CREATIVE_DESIGN'), 'design:view', proker)).toBe(true);
    expect(can(member('KETUA'), 'design:view', proker)).toBe(true);
    expect(can(member('STAFF', { departmentId: 'd2' }), 'design:view', proker)).toBe(false);
  });

  it('gives posting to Biro Sosial Media and the Kadep/Sekdep CMI only', () => {
    expect(can(cmi('STAFF', 'SOSIAL_MEDIA'), 'publication:process')).toBe(true);
    expect(can(cmi('SEKRETARIS_DEPARTEMEN', null), 'publication:process')).toBe(true);
    expect(can(cmi('STAFF', 'CREATIVE_DESIGN'), 'publication:process')).toBe(false);
  });

  it('shows the social media calendar to CMI and BPH only', () => {
    expect(can(cmi('STAFF', 'CREATIVE_DESIGN'), 'publication:view')).toBe(true);
    expect(can(member('SEKJEN_ADMINISTRASI_1'), 'publication:view')).toBe(true);
    expect(can(member('STAFF', { departmentId: 'd1' }), 'publication:view')).toBe(false);
  });

  it('lets CMI and the proker department upload documentation in the active period', () => {
    expect(can(cmi('STAFF', null), 'documentation:manage', proker)).toBe(true);
    expect(can(member('STAFF', { departmentId: 'd1' }), 'documentation:manage', proker)).toBe(true);
    expect(can(member('KETUA'), 'documentation:manage', proker)).toBe(false);
    expect(
      can(cmi('STAFF', null), 'documentation:manage', { ...proker, periodActive: false }),
    ).toBe(false);
  });

  it('shows documentation to the proker department, CMI and BPH', () => {
    expect(can(cmi('STAFF', 'SOSIAL_MEDIA'), 'documentation:view', proker)).toBe(true);
    expect(can(member('KETUA'), 'documentation:view', proker)).toBe(true);
    expect(can(member('STAFF', { departmentId: 'd2' }), 'documentation:view', proker)).toBe(false);
  });
});

describe('Personalia GDPF (US-24)', () => {
  it('lets Biro Personalia and the Sekjen Bidang who leads it manage the assessment', () => {
    expect(can(member('ASISTEN_BIRO', { departmentCode: 'PERSONALIA' }), 'gdpf:manage')).toBe(true);
    expect(
      can(member('SEKJEN_BIDANG', { ledSpecialBiroCodes: ['PERSONALIA'] }), 'gdpf:manage'),
    ).toBe(true);
    expect(can(member('SEKJEN_BIDANG', { ledSpecialBiroCodes: [] }), 'gdpf:manage')).toBe(false);
    expect(can(member('KETUA'), 'gdpf:manage')).toBe(false);
  });

  it('shows semester reports to Personalia and Dept leads only', () => {
    expect(can(member('ASISTEN_BIRO', { departmentCode: 'PERSONALIA' }), 'gdpf:reports')).toBe(
      true,
    );
    expect(can(member('SEKRETARIS_DEPARTEMEN'), 'gdpf:reports')).toBe(true);
    expect(can(member('KEPALA_BIRO'), 'gdpf:reports')).toBe(false);
  });

  it('lets every functionary rate, but not a Guest', () => {
    expect(can(member('STAFF'), 'gdpf:rate')).toBe(true);
    expect(can({ userId: 'g', isAdmin: false, membership: null }, 'gdpf:rate')).toBe(false);
  });
});

describe('Audit log (US-12)', () => {
  it('is read by BPH and the Admin only', () => {
    expect(can(member('KETUA'), 'audit:view')).toBe(true);
    expect(can(member('SEKJEN_KEUANGAN_1'), 'audit:view')).toBe(true);
    expect(can({ userId: 'a', isAdmin: true, membership: null }, 'audit:view')).toBe(true);
    expect(can(member('KEPALA_DEPARTEMEN'), 'audit:view')).toBe(false);
  });
});
