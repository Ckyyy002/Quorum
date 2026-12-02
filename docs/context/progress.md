# Progress

> Living file. Updated by the `context-sync` skill at the end of every working session.
> Keep it short: current state only. History lives in git and closed issues.

**Today's sprint:** Sprint 0 — Foundation and auth (2026-11-24 → 2026-11-30); ahead of plan, every Must story built
**Deadline:** 2026-12-21

## Sprint plan
| Sprint | Dates | Scope | Gate |
| --- | --- | --- | --- |
| 0 | 24–30 Nov | Monorepo, Docker Compose, CI, Prisma schema + ERD, US-1 auth, US-2 org setup | Auth e2e green |
| 1 | 1–7 Dec | US-3 proker + PIC + checklist, US-4 tasks, PolicyService | 403 cases proven by tests |
| 2 | 8–14 Dec | US-5 proposal/LPJ flow + deadlines, US-8 search + tracker | Draft → Kaprodi-signed flow works |
| 3 | 15–21 Dec | US-6 meetings + minutes → tasks, US-7 QR attendance (until 17 Dec); 18–21 Dec coverage, docs, video | Submit |

## Status
| Story | Status | Notes |
| --- | --- | --- |
| US-1 Auth | Done (PR #31, #58, #68) | 1.1–1.6 done (API + web); 1.2 AC3 login rate limit (PR #73) |
| US-2 Org structure | Done (PR #32 API, #35 web, #41 dynamic kesekjenan; #3 closed) | API: periods, kesekjenan CRUD, units, memberships, PolicyService, `/me`, overviews (structure + members only; proker/documents/meetings join with US-3/5/6), seed. Web: app shell, Admin "Struktur organisasi" + "Anggota & jabatan". US-2.5 copy structure (PR #70); US-2.10 deactivate accounts (PR #75) |
| US-3 Proker | Done (PR #37, #38, #39) | API + web: proker list/create/detail, assignment, status, checklist ticking, committee editor; overview pages Departemenku / Kesekjenanku / Biroku; 3.10 evaluation (PR #69) |
| US-4 Tasks | Done (PR #42) | API: task CRUD, status moves, board, `GET /me/tasks`, `task.assigned` event (no email yet). Web: board on proker detail (drag-and-drop + buttons), Tugasku page. 4.6 comments (Could) not started |
| US-5 Proposal & LPJ | Done (PR #47 API, #49 web) | 5.1–5.8 API + web. Clicked through draft → review → pengesahan → Kaprodi → signed → archive (29 Nov) |
| US-6 Meetings + minutes | Done (PR #52, #53 API, #54 web) | Clicked through: urgent schedule, invitations, minutes → task (29 Nov); reschedule/cancel not clicked. Extra-invitee picker not built (API only) |
| US-7 QR attendance | Done (#9) | 7.1–7.3 + 7.4 recap in the meeting detail, API + web. Clicked through: QR check-in, manual marks, recap (29 Nov) |
| US-8 Search + tracker | Done (PR #50 API, #51 web) | 8.1, 8.2, 8.4 API + web. 8.3 archives (PR #70); 8.5 calendar (PR #71); tracker CSV (PR #72) |
| US-9 Dashboards | Done (PR #61) | 9.1–9.3 API + web, plus the personal "Perlu tindakanmu" list |
| US-10 Reminders | Done (#11) | 10.1 daily digest (tasks, checklist, document deadlines, SPJ H+5) + 10.2 minutes reminder |
| US-14 Mahasiswa TC | Done (PR #76, #84) | 14.1–14.3 API + web, clicked through. The home has every department card |
| US-15 SRD programs | Done (PR #85) | 15.1–15.4 API + web; clicked through as Kadep SRD: draft, session, publish, QR on screen, participant list with pass badge; registration and check-in through the API (token from the QR endpoint), confirmation email in Mailpit |
| US-22 SSD donations | Done (PR #86) | 22.1–22.5 API + web; clicked through: donation with proof as a student, verification by SSD staff (report, progress, balance), email in Mailpit; drive created through SQL (no Kadep SSD login in dev), disbursement form not clicked |
| US-23 CMI | Done (PR #87, #88) | 23.1–23.2 design requests clicked through as Kadep CMI; 23.3–23.5 publications, social media calendar, engagement, documentation API + web, not yet clicked through in a browser |
| US-24 Personalia GDPF | Done (PR #89, #90, #91) | 24.1–24.8 API + web; not yet clicked through in a browser |
| US-16 SW aspirations | Done (PR #78) | 16.1–16.4 API + web; not yet clicked through in a browser |
| US-17 RT competitions | Done (PR #79) | 17.1–17.3 API + web; not yet clicked through in a browser |
| US-18 STI communities | Done (PR #80) | 18.1–18.3 API + web; not yet clicked through in a browser |
| US-19 EDD merch | Done (PR #81) | 19.1–19.4 API + web; not yet clicked through in a browser |
| US-20 IA internal events | Done (PR #82) | 20.1–20.3 API + web; not yet clicked through in a browser |
| US-21 EA relations | Done (PR #83) | 21.1–21.4 API + web; clicked through: partner, collaboration (ending soon, status), request from the proker page as Kadep; EA status moves through the API with both emails in Mailpit |
| US-13 SPJ & RAB | Done (PR #65) | 13.1 + 13.2 API + web. Clicked through: RAB, LPJ draft with comparison; SPJ verify not clicked (no past event in dev data) |
| US-12 Audit log | Done (PR #92) | 12.1 API + web; not yet clicked through in a browser |
| US-11 Real-time board | Built (`feat/QRM-11-01-realtime-board`, PR open) | 11.1 API + web; handshake checked through the Vite proxy, two browsers not yet clicked side by side |

## Done
- US-11.1 (`feat/QRM-11-01-realtime-board`, ADR-0007): `RealtimeModule` + `BoardGateway` (`/board`, `@Public()`,
  JWT verified in `handleConnection`, `join` checked with `proker:view`, room `proker:<id>`); `TaskChanged` event from
  `TaskService` (proker tasks only). Web: `features/task/use-live-board.ts` (refetch on join and on `task.changed`,
  refresh + reconnect on `unauthorized`), `getAccessToken()` in `lib/api.ts`, Vite proxy `/socket.io` with `ws: true`.
- US-12.1 (PR #92): `AuditModule`; migration `audit_log` (AuditLog, enum AuditEntity);
  `common/audit.events.ts` (`AuditRecorded`); `audit/domain/audit.ts` (`changes`: only changed fields, bookkeeping
  columns dropped, dates as ISO); `snapshot(id)` on the proker, task and document repositories; rule `audit:view`;
  `TaskService.remove` now takes the actor. Web: `/audit` (`features/audit`, menu "Log audit" for BPH + Admin).
- US-24.7–24.8 (`feat/QRM-24-07-gdpf-appreciation`): migration `gdpf_appreciation` (Appreciation, enum
  AppreciationCategory, CHECK rank ≥ 1); `personalia/domain/appreciation.ts` (`rankAppreciation`); `ReportService`
  `myReports` (anonymous sorted comments), `ranking`, `confirm`, `latestAppreciation`; event `report.published` →
  template `reportPublished`. Web: `/laporanku` (`my-report-page.tsx`, menu "Laporanku"), `AppreciationPanel` on
  `/personalia`, `AppreciationCard` on the functionary home (`appreciation.tsx`).
- US-24.4–24.6 (PR #90): migration `gdpf_report` (ObjectiveScore, OneOnOne, SemesterReport,
  CHECK objective score 1–5; trgm DROP INDEX lines removed); `personalia/domain/report.ts` (`taskPunctuality`,
  `lateCount`, `reportScores`); `ReportRepository|Service|Controller` (reuses dashboard `attendanceByKey`); rule
  `gdpf:reports`, helper `worksInPersonalia`. Web: `person-panel.tsx` (supporting data, objective scores, 1-on-1s,
  publish, `ScoreTable`) opened from `/personalia`, `/laporan-gdpf` (menu "Laporan GDPF" for Personalia + Dept
  leads), "Catatan 1-on-1-ku" on `/penilaian`.
- US-24.1–24.3 (PR #89): `PersonaliaModule`; migration `gdpf_assessment` (GdpfSubValue,
  GdpfIndicator, Assessment, RaterAssignment, Rating, enums GdpfAspect/IndicatorKind/RaterRelation, CHECKs on weight,
  window, self-rating and score; trgm DROP INDEX lines removed); `personalia/domain/gdpf.ts` (`assessmentStatus`,
  `indicatorsLocked`, `windowProblem`, `planRaters`, `ratingProblem`); `Actor.membership.ledSpecialBiroCodes`; rules
  `gdpf:manage|rate`; `isRecordNotFound` in `common/prisma-errors.ts`; event `assessment.created` → template
  `assessmentCreated`; seed `--with-structure` adds 11 placeholder sub-values. Web: `features/personalia`
  (`/personalia` sub-values, indicators, assessments, rater assignments with a member picker; `/penilaian` 360 form;
  menus "Penilaian GDPF" and "Personalia").
- US-23.3–23.5 (PR #88): migration `publication_documentation` (Publication, Documentation,
  enums SocialPlatform/PublicationStatus, AttachmentKind DOCUMENTATION_PHOTO; hand-written partial unique index one live
  post per design + platform, CHECKs engagement ≥ 0 and photo-or-link; trgm DROP INDEX lines removed);
  `design/domain/publication.ts` (`publishProblem`, `scheduleProblem`, `waitingProblem`, `engagementProblem`,
  `documentationProblem`); `PublicationRepository|Service|Controller` inside `DesignModule` (reuses
  `DesignService.detail` for access, calendar `rangeProblem`); `PHOTO_FILES` (JPG/PNG); rules
  `publication:process|view`, `documentation:manage|view`; event `publication.posted` → template `publicationPosted`.
  Web: `publication-api.ts`, `PublicationSection` on `/desain/:id`, `/publikasi` (4-week agenda per WIB day, platform
  filter, reschedule / posted / cancel / engagement for Sosial Media, menu "Jadwal publikasi" for CMI + BPH),
  `DocumentationSection` on the proker page.
- US-23.1–23.2 (PR #87, `feat/QRM-23-01-design-requests`): `DesignModule`; migration `design_requests` (DesignRequest, enums
  DesignKind/DesignStatus, AttachmentKind DESIGN_BRIEF/DESIGN_RESULT, CHECK revisions 0–2; trgm DROP INDEX lines
  removed); `design/domain/design.ts` (one `MOVES` table from → to → role, `nextMoves`, `moveProblem` with 400/403/409,
  `deadlineProblem` H+3); `Actor.membership.biroCode` (from the policy repository) and `worksInCmiBiro`; rules
  `design:request|process|view`; status moves are conditional updates; event `design.status-changed` → template
  `designStatusChanged`. The seed `--with-structure` creates CMI biros `CREATIVE_DESIGN` and `SOSIAL_MEDIA` (created
  by SQL in the dev DB). Web: `features/design` (`/desain` queue + Permintaanku, `/desain/:id` with the API's
  `nextMoves` as buttons, result upload; `ProkerDesignSection` on the proker page; menu "Desain CMI"). QA account
  `qa5-designer` (Staff, Biro Creative Design) in the dev DB only.
- US-22 (`feat/QRM-22-01-ssd-donations`): `DonationModule` (controllers `/donation-drives`, `/donations`,
  `/me/donations`, `/disbursements`); migration `ssd_donations` (DonationDrive, Donation, Disbursement, enums
  DriveStatus/DonationStatus, AttachmentKind DONATION_PROOF/DISBURSEMENT_PROOF, CHECKs on amounts, target and period;
  trgm DROP INDEX lines removed); `donation/domain/donation.ts` (`periodProblem`, `donateProblem`, `transferProblem`,
  `decideProblem`, `disburseProblem`, `transparency`, `publicName`); `DONATION_PROOF_FILES` (JPG/PNG/PDF, 2 MB through
  `ImageFileInterceptor`); disbursements lock the drive row (`FOR UPDATE`); rules `donation:view|verify|manage`; event
  `donation.decided` → template `donationDecided`. Web: `features/donation` (`/donasi` with Donasiku, `/donasi/:id`
  with report, SSD queue and disbursement form, menu "Galang dana", `OpenDrivesCard` on the Mahasiswa TC home). QA
  account `qa5-ssd` (Staff SSD) and drive "Galang Dana Banjir Sidoarjo" in the dev DB only.
- US-15 (`feat/QRM-15-01-srd-programs`): `ProgramModule` (controllers `/programs`, `/program-sessions`,
  `/program-registrations`); migration `srd_programs` (DevelopmentProgram, ProgramSession, ProgramRegistration,
  SessionAttendance, enums ProgramStatus/ProgramRegistrationStatus, CHECKs on threshold and window; trgm DROP INDEX
  lines removed); `program/domain/program.ts` (`windowProblem`, `sessionProblem`, `quotaProblem`, `batchProblem`,
  `registerProblem`, `cancelProblem`, `deleteProblem`, `decideProblem`, `openAttendanceProblem`, `passStatus`); QR tokens
  reuse `meeting/domain/attendance-rules`; register and delete lock the program row (`FOR UPDATE`); rules
  `program:view|manage|publish`; events `program.registered`, `program.registration-decided` → templates
  `programRegistered`, `programDecided`. Web: `features/program` (`/program`, `/program/:id` with SRD panel,
  `/program/sesi/:id/hadir`, menu "Program SRD", `OpenProgramsCard` on the Mahasiswa TC home). QA account `qa5-srd`
  (Kadep SRD) and program "Kelas Data Science Dasar" in the dev DB only.
- US-14.3 (`feat/QRM-14-03-student-home`): `features/merch/merch-card.tsx` joins the lomba, acara internal, acara
  komunitas and Aspirasiku cards on the Mahasiswa TC home (`useProducts` takes a `limit`); the Proker menu is shown
  only to members and the Admin (`proker:view`). QA account `qa5-student` (verified) and product "Kaos HMTC 2026" in
  the dev DB only.
- US-21 (`feat/QRM-21-01-ea-relations`): `RelationsModule` (controllers `/partners`, `/alumni`, `/collaborations`,
  `/relation-requests`, `/prokers/:id/relation-requests`); migration `ea_relations` (Partner, Alumnus, Collaboration,
  RelationRequest, enums PartnerKind/CollaborationKind/CollaborationStatus/RelationRequestStatus, AttachmentKind MOU,
  hand-written CHECKs: one counterpart, contact only with consent; trgm DROP INDEX lines removed);
  `relations/domain/relations.ts` (`canMoveCollaboration`, `canMoveRequest`, `endingSoon`/`endingSoonCutoff`,
  `counterpartProblem`, `contactProblem`, `deadlineProblem`); rules `relations:view|manage|request|request-view`; status
  moves are conditional updates (409 on a lost race); event `relation-request.updated` → template
  `relationRequestUpdated`. Web: `features/relations` (`/relasi` tabs Permintaan / Kerja sama / Mitra / Alumni, menu
  "Relasi" for EA + BPH, `ProkerRequestsSection` on the proker page). QA accounts `qa5-ea`, `qa5-kadep` (Kadep CMI) and
  proker "CMI Design Talk" in the dev DB only.
- US-20 (`feat/QRM-20-01-internal-events`): `InternalEventModule`; migration `internal_event` (InternalEvent,
  EventRegistration, enums EventAudience/InternalEventStatus); `internal-event/domain/internal-event.ts` (`inAudience`,
  `scheduleProblem`, `quotaProblem`, `registerProblem`, `cancelProblem`, `openAttendanceProblem`, `attendanceRecap`);
  QR tokens reuse `meeting/domain/attendance-rules`; registration locks the event row (`FOR UPDATE`) so the last seat
  and a double click are safe (e2e races). Web: `features/internal-event` (`/acara`, `/acara/:id` with QR + recap,
  `/acara/:id/hadir`, `UpcomingInternalEventsCard`).
- US-19 (PR #81): `MerchModule` (`ProductController`, `SalesController`); migrations `merch` (Product,
  ProductVariant, ProductPhoto, StockMovement, Sale, ProfitDeposit, enums StockReason/PaymentMethod, AttachmentKind
  PRODUCT_PHOTO/DEPOSIT_PROOF) and hand-written `merch_stock_check` (CHECK stock >= 0); `merch/domain/merch.ts`
  (`availability`, `photoProblem`, `salesReport`); rules `merch:view|manage|report|deposit`; the e2e proves two
  racing sales never oversell. Web: `features/merch` (`/merch` catalogue, `/merch/:id` with EDD panel and stock log,
  `/merch/laporan` report + sales + deposits, `product-form.tsx` with a variant field array).
- US-18 (PR #80): `CommunityModule` (two controllers: `/communities`, `/community-events`);
  migration `community` (Community, CommunityEvent, enum CommunityKind, AttachmentKind LOGO);
  `community/domain/community.ts` (`eventPhase`, `phaseRange`, `scheduleProblem`); rules `community:view|manage`.
  Avatars, posters and logos now share `IMAGE_FILES` + `ImageFileInterceptor` (renamed from the avatar ones). Web:
  `features/community` (`/komunitas` tabs upcoming / archive / communities, `/komunitas/:id`, `/komunitas/acara/:id`,
  forms in `community-forms.tsx`, `UpcomingEventsCard` on the Mahasiswa TC home).
- US-17 (PR #79): `CompetitionModule`; migration `competition` (Competition, enums
  CompetitionCategory/Level, AttachmentKind POSTER); `competition/domain/competition.ts` (`competitionStatus`,
  `statusRange`, `deadlineProblem`); rules `competition:view|manage`; `IMAGE_FILES` + `ImageFileInterceptor` (shared
  with avatars, 2 MB). Web: `features/competition` (`/lomba` grid with filters, `/lomba/:id` with poster + RT edit/archive,
  menu "Info lomba", `UpcomingCompetitionsCard` on the Mahasiswa TC home).
- US-16 (PR #78): `AspirationModule`; migration `aspiration` (Aspiration, AspirationResponse,
  enums AspirationCategory/Status, AttachmentKind ASPIRATION, FileAttachment.uploadedById nullable; trgm DROP INDEX
  lines removed by hand); `aspiration/domain/aspiration.ts` (`canMove`, `dailyLimitReached`/`countOne`,
  `trackingCode`); `AspirationLimitStore` (in memory, `shortcut:` comment); rules `aspiration:use|manage`, Actor gains
  `verifiedStudent` and `membership.departmentCode`; `AspirationFileInterceptor` (5 MB); event `aspiration.responded` →
  template `aspirationResponded`. Web: `features/aspiration` (`/aspirasi` list + stats + Aspirasiku + Lacak kode,
  `/aspirasi/:id` with the SW panel, menu "Layanan → Aspirasi", `MyAspirationsCard` on the Mahasiswa TC home).
- Sort cleanup (`fix/sort-param-lists`): `GET /users` honours `?sort=name|createdAt`; tracker and my meetings refuse
  `?sort=` (DTOs omit it). First e2e for `GET /users`.
- US-14.1/14.2 (PR #76): migration `student_verification` (StudentVerification, enum
  VerificationStatus; hand-written partial unique indexes, trgm DROP INDEX lines removed), `users/domain/verification.ts`
  (`decide`, `requestProblem`, `isMahasiswaTc`, `batchYearProblem`), `VerificationRepository|Service|Controller`, rule
  `verification:manage`, event `verification.decided` → template `verificationDecided`, `/me.isMahasiswaTc`. Web:
  `features/verification` (card on the Guest home, `/admin/verifikasi`), header shows "Mahasiswa TC". `qa3-guest` is a
  verified Mahasiswa TC in the dev DB.
- US-2.10 (PR #75): `users/domain/account-status.ts` (`deactivateProblem`, `reactivateProblem`),
  `UsersRepository.deactivate` (one transaction: flag, revoke refresh tokens, `endMemberships` now shared with
  `MembershipRepository.end`), `POST /users/:id/deactivate|reactivate`, login 403. Web: `/admin/akun`
  (`features/org/accounts-page.tsx`, inline confirm, no button on your own row), login shows the 403 message. Clicked through.
- Browser QA fixes (`fix/qa-click-through`): `DecisionDto` 10-character note only for RETURN (`ValidateBy`; an approval
  note "RAB wajar" was a 400), `documentName()` in `notification/templates.ts` (no "Proposal Proposal …" subject; template key
  `docName` because `name` is the recipient), proposal submit disabled until the RAB exists, receipt upload disabled until the
  event day ended. QA accounts `*@quorum.test` share one password in the dev DB only.
- US-1.2 AC3 (PR #73): `auth/domain/login-attempts.ts` (`isLockedOut`, 5 per 60 s),
  `LoginAttemptStore` (in-memory per IP), `AuthService.login(dto, ip)` → 429; web login shows the 429 message.
- US-8.4 CSV (PR #72): `GET /tracker/export`, `csvCell` + `trackerCsv` in `document/domain/tracker.ts`,
  `wibYmd` in `common/wib.ts`; web "Unduh CSV" on the tracker page (reuses `downloadEvidence`). Not clicked in a browser.
- US-8.5 (PR #71, `feat/QRM-08-05-calendar`): `CalendarModule` (`domain/calendar.ts`: `rangeProblem` max 42 days,
  `clashDays`), `GET /calendar`, rule `calendar:view`, `seesAllMeetings()` shared with `meeting:view`;
  `ProkerRepository.sameDay` → `eventClashes` on proker create/update. Web: `/kalender` (month/week grid,
  `calendar-dates.ts`), `ClashWarning` on the proker page (create passes it through navigation state). Clicked through as
  QA4 Kadep STI (`qa4-kadep@quorum.test`, dev DB only): clash warning on edit, month and week views with the clash flag.
- US-2.5 + US-8.3 (PR #70): `CreatePeriodWithCopyDto.copyFromPeriodId` →
  `OrgRepository.createPeriodFrom` (one interactive transaction); `GET /documents?periodId=` (past period → ARCHIVED only);
  `PROKER_SUMMARY.department.period.isActive`. Web: "Struktur awal" select in `PeriodForm`, `/arsip`
  (`features/search/archive-page.tsx`), `prokerRights` gives nothing for a past period. Not yet clicked through in a browser.
- US-3.10 (`feat/QRM-03-10-evaluation`): migration `proker_evaluation`, `proker/domain/evaluation.ts`
  (`evaluationTooEarly`, `EVALUATION_ITEM_KEY`), rule `proker:evaluate`, `ProkerRepository.saveEvaluation` (upsert +
  tick in one transaction), `PUT /prokers/:id/evaluation`; `findStatus` also returns `eventDate`. Web:
  `evaluation-section.tsx` on the proker detail page.
- US-1.6 (`feat/QRM-01-06-reset-password`): migration `password_reset` (PasswordResetToken), `auth/domain/password-reset.ts`
  (`RESET_TOKEN_TTL_MS`, `resetTokenProblem`), `PasswordResetRepository` (`replace`, conditional `reset` that also
  revokes refresh tokens in one transaction), event `PasswordResetRequested` → template `passwordReset`. Web:
  `/lupa-password`, `/reset-password?token=` (outside the guest guard), "Lupa password?" on login, shared
  `password-schema.ts`.
- SPJ reminder (`feat/QRM-10-03-spj-reminder`): `spjReminderEventDay` (event day whose H+5 is in two days),
  `NotificationRepository.spjDue`, one more line in the daily digest, linking to the LPJ or else the proker.
- US-13 (#13, `feat/QRM-13-01-rab-spj`): migration `rab_spj` (RabLine, SpjItem, enums BudgetCategory, SpjStatus;
  trgm DROP INDEX lines removed by hand), `document/domain/budget.ts` (`rabTotal`, `budgetTable`, `spjLate`,
  `spjProblem`), `submitProblem` needs the RAB, rule `spj:verify`, `BudgetService` + `BudgetController`,
  `SPJ_FILES`; `GET /documents/:id` returns `rabLines`, `spjItems`, `budget` (rows per category + total).
  Web: `budget-section.tsx` (RAB editor with field array, SPJ list/upload/fix/verify, comparison table),
  `DecisionForm` moved to `decision-form.tsx`; a proposal's budget field is gone from `DocumentForm`.
- US-10 (#11, `feat/QRM-10-01-reminders`): `@nestjs/schedule`, `notification/domain/reminders.ts` (`wibDayAhead`,
  `minutesReminderWindow`, `groupByRecipient`), `ReminderService` (daily 07:00 WIB + hourly), repository queries
  `tasksDue|checklistDue|deadlinesDue|meetingsWithoutMinutes`, templates `reminder|minutesReminder`.
- US-9 (#10, `feat/QRM-09-01-dashboard`): `DashboardModule` (read-only; `domain/next-step.ts` reuses `can()` +
  `transition()`, `domain/stats.ts` for proker summary, attendance rate, budget totals; `wibMonthStart`), rules
  `dashboard:organization|budget`. Web: `features/dashboard/home-page.tsx` replaces the greeting-only `App.tsx`:
  "Perlu tindakanmu" for every member, then department / organization / budget sections by position.
- US-1.5 (#58, `feat/QRM-01-05-profile-avatar`): migration `profile_avatar` (User.avatarPath → avatarFileId FK to
  FileAttachment, kind AVATAR; hand-trimmed so the pg_trgm indexes stay), `UpdateMeDto`, `IMAGE_FILES` +
  `ImageFileInterceptor` (2 MB), `UsersService.updateMe|setAvatar|avatar`. Web: `/profil` (RHF+Zod form, picture
  upload), `Avatar` in the header (blob fetch, initials fallback), `useAuth().setUser`.
- Notifications (#56, `feat/QRM-00-01-notifications`): `NotificationModule` (listener, repository, `audience.ts`,
  Handlebars `templates.ts`, Nodemailer `MailService`); emails for proker, task, document and meeting events
  (see architecture.md → Notifications). Not yet checked in Mailpit by hand.
- US-7 (`feat/QRM-07-01-qr-attendance`): `attendance-rules.ts` (`signToken`/`verifyToken` HMAC with `timingSafeEqual`,
  `openProblem`, `checkInProblem`, 60 s TTL, 30 min early window), `AttendanceService` + `AttendanceController`, rule
  `attendance:check-in` (invitees only). Web: `attendance-section.tsx` (open/close, `qrcode.react` QR of
  `/rapat/:id/hadir?t=…` refetched every 30 s, manual marks, recap), `check-in-page.tsx` (confirm button, no auto POST);
  login now returns to the original path with its query.
- US-6 PR 3 web (`feat/QRM-06-08-meeting-web`): `features/meeting` (api hooks, `meeting-rights.ts` mirrors
  `meeting:schedule` for the type list and `changeProblem`/`minutesProblem` for the buttons), `/rapat` (upcoming/past),
  `/rapat/baru` (RHF+Zod, agenda field array, 24 h rule checked client-side for a new start only), `/rapat/:id`
  (reschedule, cancel with inline confirm, minutes form with invitee-only PICs, minutes file, next-action tasks).
  `labels.ts` gained `formatDateTime`, `dateTimeInput`, `fromDateTimeInput` (datetime-local read as WIB, +07:00).
- US-6 PR 2 API (`feat/QRM-06-03-minutes`): `minutes-rules.ts` (`minutesProblem`, `minutesLate`, `nextActionProblem`),
  `MinutesService` (publish → minutes + tasks + DONE in one transaction, edit adds new next actions, optional file),
  migration `minutes_file` (Minutes.fileId → FileAttachment, kind MINUTES); `taskScope` carries the meeting organizer,
  who may manage next-action tasks (`task:manage|status`); event `minutes.published`.
- US-6 PR 1 API (`feat/QRM-06-01-meeting-schedule`): `MeetingModule`; `meeting-rules.ts` (`agendaProblem` 24 h rule,
  `changeProblem`, `SCOPE_FIELD`, `endOf`), `invitees.ts` (`planInvitees`: defaults per type, organizer, optional
  visiting Sekjen Bidang and extra invitees); rules `meeting:schedule|view|organize`, scope source `meeting`,
  `PolicyService.authorize(..., extra)`; events `meeting.scheduled|updated|cancelled`; `qrSecret` generated now for US-7.
- US-8 PR 2 web (`feat/QRM-08-02-search-web`): `components/pager.tsx` (shared prev/next), `features/search/unit-filters.tsx`
  (kesekjenan → department, event-day range from the active period's structure), Proker list filters, `/dokumen`
  search page, `/tracker` page; menu "Dokumen" (members) and "Tracker" (same groups as `tracker:view`). Clicked
  through as Sekdep: tracker row, document search, proker search + kesekjenan filter.
- US-8 PR 1 API (`feat/QRM-08-01-search-tracker`): `EventRangeQueryDto` (kesekjenan, department, event-day range)
  shared by `GET /prokers` (q on name OR description) and new `GET /documents`; `documentVisibility()` +
  `PolicyService.documentVisibility()`; rule `tracker:view`; `document/domain/tracker.ts` (`trackerRow`,
  `compareTrackerRows`); `GET /tracker`; pg_trgm indexes (ADR-0006).
- US-5 PR 2 web (`feat/QRM-05-02-document-web`): `features/document` (api hooks, `documentRights` mirror, RHF+Zod
  `DocumentForm`, "Proposal & LPJ" cards on proker detail, `/dokumen/:id` with actions, decision form, versions,
  deadlines, timeline, LPJ budget comparison). Clicked through as Sekdep and Sekjen Adm: draft, Kaprodi discussion,
  submit, return with note, new version, resubmit; both approvals done through the API, page showed REVIEWED.
  QA accounts `qa-doc-{sekdep,adm,keu}@quorum.test` exist in the dev DB only.
- US-5 PR 1 API (`feat/QRM-05-01-document-flow`): `DocumentModule`, `document-workflow.ts` (`transition` table,
  `submitProblem`, `lpjTooEarly`, `budgetDifference`), `deadlines.ts` (H-21/18/15/14, `deadlineState`), rules
  `document:view|draft|submit|review|approve|archive`, scope source `document`, `PolicyService.allows()`, event
  `document.status-changed`, `proker.event-date-changed` (awaited) re-plans deadlines, optimistic lock on
  `updatedAt`. Proposal submit needs a complete committee (409). Uploads take an `Accept` list (DOCUMENT_FILES,
  SIGNED_FILES); `SingleFileInterceptor` (renamed); `dayHasPassed` moved to `common/wib.ts`.
- Evidence (#44, ADR-0005): `UploadModule` (Multer memory storage,
  `file-type` magic bytes, 10 MB → 413, JPG/PNG/WebP/PDF/DOCX/XLSX/PPTX, random names in UPLOAD_DIR), shared
  `FileAttachment`; `PUT …/evidence` + `GET …/evidence/file` for tasks and checklist items; DONE / tick need a link
  or file. Web: `features/evidence` (form + view with authenticated download). Clicked through in the browser.
- Checklist edit (#43): leaders edit an item (label, due day, note, evidence) and undo a
  tick; hand-edited items are `customized` and skipped by `planChecklistSync`. Web: `checklist-section.tsx`
  ("Selesai" / "Batal" / edit form). Clicked through in the browser as Kadep.
- US-4 tasks (#42): `TaskModule` (`task-rules.ts`: `canMoveTask`, `dayHasPassed`, `isTaskOverdue`),
  rules `task:manage` (D, B, P) and `task:status` (+ assignee), scope source `task`, event `task.assigned`;
  ending a membership unassigns its open tasks. Web: `features/task` (board in proker detail with native
  drag-and-drop and step buttons, `/tugas`). Clicked through in the browser.
- Dynamic kesekjenan (#41, ADR-0004): Kesekjenan.code is free text,
  `SEKJEN_BIDANG` + `Membership.kesekjenanId` replace the three fixed Sekjen positions (hand-written migration
  converts existing rows), `POST /periods/:id/kesekjenan`, `PATCH|DELETE /kesekjenan/:id`, Struktur page edits
  kesekjenan, Anggota form picks the kesekjenan for a Sekjen Bidang. Not yet clicked through in a browser.
- US-3 PR 3 (#39): `features/proker` (hooks, list, create, detail with assignment/status/
  checklist/committee), `permissions.ts` mirrors the policy only to hide buttons, `features/org/overview-pages.tsx`,
  menus Proker + unit overview by role group. API: `GET /prokers/:id/members`; ending a membership also leaves
  every committee. Not yet clicked through in a browser.
- US-3 PR 2 (#38): `checklist-templates.ts` (`buildChecklist`, `planChecklistSync`, `checklistProgress`), `committee.ts`
  (`checkCommittee`, `isCommitteeComplete` for US-5's submit check), rules `checklist:tick`, `committee:set`,
  `biro:overview`, scope source `biro`, event `proker.committee-changed`.
- US-3 PR 1 (#37): `ProkerModule`, `proker:view|manage|edit|status` rules, `proker` scope
  source, `proker.created` / `proker.pic-assigned` events via `@nestjs/event-emitter` (no listener until the
  notification module), `common/wib.ts`.
- US-2 web (`feat/QRM-02-01-org-web`): `AppShell` (menus from `/me`, ADMIN group for `isAdmin`), `RequireAdmin`
  403 state, `features/org` (TanStack Query hooks; every org write invalidates all org queries), Struktur and
  Anggota pages. Web has no test runner yet; rules stay enforced and tested in the API.
- #1 scaffold (merged, PR #16): pnpm monorepo, docker compose, ESLint/Prettier/Husky, CI, Nest app with
  `setupApp` (prefix `/api/v1`, ValidationPipe, error filter, Swagger `/api/docs`), web app shell.
- #1 part 2 (merged, PR #30): Prisma schema for the Must entities, `init` migration with
  partial unique indexes, ERD in `docs/erd.md`, e2e helpers `resetDatabase` + `createUser`
  (`test/database.ts`, `test/factories.ts`), CI runs `prisma migrate deploy` before e2e.
- US-1 auth (PR open, `feat/QRM-01-01-auth`): register, login, refresh rotation with reuse detection,
  logout, `GET /me`, global JWT guard; web login/register with HMTC tokens. Factories: `createUser`
  (real argon2 hash of `TEST_PASSWORD`), `loginAs`.
- Design approved (PR #29 merged): direction, references and logo in `docs/design/README.md`;
  mockups in a private Claude canvas linked there.

## Current coverage
- api (Jest, unit + e2e, 974 tests): statements 99.42%, branches 87.78% (reported, not enforced), functions 99.88%, lines 99.84%.
  Uncovered lines are defensive branches (non-unique DB errors, rows deleted between guard and query) and the
  admin upsert used only by the seed.

## Next steps
1. Click US-16 … 20 through in a browser (aspirations with SW respond/hide; RT competitions; STI communities + events;
   EDD product with variants, sale, oversell 409, cancel, report, deposit as Kadep EDD; IA event draft → publish →
   register → QR check-in → recap); US-21 still unclicked: alumni consent, MoU upload, EA status buttons in the web.
2. Click US-23.3–23.5 and US-24.1–24.8 through (needs QA accounts for Biro Sosial Media and Biro Personalia).
3. Still not clicked: US-3 and the kesekjenan editor as Admin/Kabiro/Sekjen Bidang/Guest, meeting reschedule and cancel,
   SPJ verify/return (needs a proker whose event day has passed), the archive page (needs a past period).
4. Record the demo video (deadline 21 Dec); the QA data from 29 Nov (SSD proker, meeting, archived proposal) can be reused.

## Assumptions (confirm with the user if they matter)
- Documents of a kesekjenan no Sekjen Adm/Keu covers (Biro Personalia) can be reviewed by either holder.
- Kesekjenan are Admin-defined per period and may be renamed or deleted (decided by the user, ADR-0004).
- LPJ follows the same flow as the proposal, including the Kaprodi steps; LPJ has no H- deadlines.
  (Confirmed: LPJ drafts allowed before the event; submission only after the event date.)
- Seed period dates (2026-01-01 → 2026-12-31) and department names ("Departemen SRD", …) are placeholders
  the Admin edits in the app.
- Checklist items are confirmed by ticking, now with a required link or file as evidence; a tick can be undone and items
  edited by D, B, P (requested by the user).
- Evidence for tasks and checklist items: link or file, one is enough, required to finish; files up to 10 MB incl. Office (decided by the user).
- Monthly attendance recap per member is out of scope (decided by the user); the dashboards show only the
  attendance % of the current WIB month (present / invited, excused lowers it), per department and per member (decided by the user).
- Kaprodi discussion (H-21) is tracked as a deadline step, not a status.
- Late steps are allowed and flagged, never blocked.
- PRODUK_NON_PUBLIKASI checklist is minimal (output defined, evaluation after delivery).

- Notifications (chosen, tell the user if wrong): emails go to whoever acts next; partial approvals, Kaprodi steps,
  archive and attendance send nothing; the actor and the meeting organizer get no copy.
- Checklist offsets not fixed by the Buku Biru (decided by the user): WBS H-45; BPH presentations H-35 and H-25
  (Proyek Menengah: one, H-25); briefing H-3 (Proyek Besar) / H-7 (Agenda Besar); leaders present on H;
  PRODUK_PUBLIKASI: content draft H-7, material review H-5, design review H-3, engagement review H+7.
  Chosen without a Buku Biru number (tell the user if wrong): AGENDA_MENENGAH async evaluation H+3;
  PRODUK_NON_PUBLIKASI output defined H-14, evaluation H+3.
- Proker status is changed by Dept lead, executing biro lead and PIC; not by the Ketua (decided by the user).
- Task deadline is a WIB day (no time), overdue after that day ends; ending a membership unassigns its
  unfinished tasks, DONE ones keep the assignee (decided by the user).
- Task deadline is required (the story lists it as a field); tasks are hard-deleted (only Proker and Document soft-delete).
- US-5 (decided by the user): a returned document is edited in REVISION and submitted again directly (no step back
  to DRAFT); the Kaprodi discussion (H-21) is marked held by the Dept lead; emails wait for the notification
  module; documents have no delete endpoint yet.
- US-6 (decided by the user): emails come with the notification module after US-6 (events only now); any BPH
  member (Ketua, Sekjen Bidang/Adm/Keu) organizes BPH and KABINET; invitees are the type defaults plus optional
  extra people (no removing defaults); minutes stay editable after publishing.
- US-7 (chosen, tell the user if wrong): attendance opens from 30 min before the start and stays open until the
  organizer closes it (also after the end); manual marks are allowed any time except for a cancelled meeting and
  overwrite a QR check-in; the QR refreshes every 30 s so a scanned code stays valid ≥ 30 s.
- US-6 web (chosen): the proker picker lists the first 20 proker of the member's department (all proker for BPH);
  the extra-invitee picker waits for a member directory endpoint.
- US-6 (chosen, tell the user if wrong): the Ketua and Sekjen Adm see every meeting (US-8.5 AC3); "upcoming" means
  not started yet; the organizer is always invited.
- US-8 (decided by the user): `?q=` is ILIKE + pg_trgm (ADR-0006); the document date filter uses the proker event
  day; the tracker is open to Ketua, Sekjen Bidang (own kesekjenan), Sekjen Adm/Keu (covered + uncovered), Dept
  lead (own department) and Admin. CSV (chosen): enum codes as values, not Indonesian labels; dates as WIB `YYYY-MM-DD`.
- US-5 (chosen, tell the user if wrong): a draft may be created without a file but needs one to be submitted; a
  PROPOSAL needs budget > 0 and a funding source to be submitted, an LPJ may report 0; an LPJ can be submitted
  once the event day has ended (WIB); Sekjen Bidang and every member of the department see drafts.

- US-3.10 (chosen, tell the user if wrong): the evaluation opens at 00:00 WIB on the event day (Proyek Menengah
  evaluates on H); it stays editable afterwards (no lock); a cancelled proker can still be evaluated; untick of the
  checklist item does not delete the evaluation.
- US-1.6 (chosen, tell the user if wrong): a deactivated account gets no link (still 202); a new request voids older
  links; the reset page is reachable while logged in; no rate limit on forgot-password.
- US-1.2 AC3 (chosen, tell the user if wrong): only wrong email/password counts (a deactivated account does not);
  the 6th attempt is 429 even with the right password; the counter is in memory per process (`shortcut:` comment).
- US-13 (decided by the user): SPJ belongs to the LPJ (draft LPJ first); a proposal needs a RAB to be submitted;
  a returned SPJ item is fixed in place (PUT), not deleted and re-uploaded.
- US-13 (chosen, tell the user if wrong): the RAB is edited as a whole list (PUT replaces every line); a PATCH of a
  proposal's totalBudget that differs from the RAB sum is 400; SPJ is compared with the proker's live proposal RAB
  (any stage); SPJ items have no delete endpoint; no emails for SPJ decisions; the SPJ step deadline row
  (StepDeadline SPJ) is not used, lateness is a flag per item.
- US-10 (chosen, tell the user if wrong): all open document deadline steps (H-21/18/15/14) are reminded 2 days ahead,
  not only H-18/15/14; one digest email per person; a missed hourly run is not caught up (no "reminded" flag).
  SPJ is reminded on H+3 for every live, not cancelled proker, whether or not receipts were already uploaded.

- US-2.5 / 8.3 (chosen, tell the user if wrong): a copy replaces the three default kesekjenan; the new period is not
  activated; the archive shows every live proker of the past period but only ARCHIVED documents, to any member and Admin.
- US-8.5 (chosen, tell the user if wrong): clash = more than one live, not cancelled proker on a WIB day anywhere in the
  cabinet, flagged even when the view is filtered; cancelled meetings are hidden; a unit filter matches meetings of that
  unit (department filter also its biros); BPH/Kabinet meetings disappear under a unit filter; Admin sees the calendar.
- US-2.10 (chosen, tell the user if wrong): an access token already issued stays valid up to 15 min, but the account
  has no membership left, so the policy treats it as a Guest at once; reactivation does not restore jabatan.
- US-14 (chosen, tell the user if wrong): one row per request (history kept); a request needs no jabatan in the active
  period; the batch year runs from 2000 to this year; approval copies the NRP to the account; reject and revoke need a
  reason of ≥ 10 characters; US-14.3 home is built as the department services arrive.

- US-16 (decided by the user): the 3-per-day limit counts anonymous aspirations through an in-memory counter (no
  author in the DB); FORWARDED is optional; every SW functionary responds and hides; a hidden aspiration is a 404 for
  everyone outside SW, its author included.
- US-16 (chosen, tell the user if wrong): SW is the department with code `SW` in the active period; the Admin may read
  but not respond; hiding sends no email; an anonymous author cannot download their own attachment (no author to
  check); title ≥ 5, body ≥ 20, response/reason ≥ 10 characters; responses show no responder name outside SW.

- US-17 (chosen, tell the user if wrong): the deadline is a WIB day (open through 23:59 WIB); a past deadline is a 400 on
  create and on edit; an archived competition is found only by a search (`q`), stays editable and cannot be unarchived;
  the API lists every status by default, the web page opens on "Buka"; posters follow the avatar rules (JPG/PNG/WebP,
  2 MB); every RT functionary manages competitions; no emails.

- US-18 (chosen, tell the user if wrong): an event is "past" once it has ended (endsAt), so a running event is still
  upcoming; an event cannot be posted or moved into the past (400); an archived community keeps its events visible but
  cannot post new ones (409) and cannot be unarchived; community names are unique across all time; events have no
  delete; every STI functionary manages; no emails.

- US-19 (chosen, tell the user if wrong): `ProductVariant.stock` is a running balance kept with the movement log in one
  transaction (not summed on every read); prices and stock change only through their own actions (no editing a
  variant's stock directly, no deleting variants or sales; a sale is cancelled instead); the sale price defaults to the
  product price and may be lowered (discount); the Sekjen Keuangan also sees stock numbers; archived products sell and
  restock nothing; the report adds the total deposited in the same range; a deposit proof may be a photo, PDF or Office
  file up to 10 MB.

- US-20 (chosen, tell the user if wrong): every Mahasiswa TC sees published events with their audience label, and only
  registering is limited (403 for students on a functionaries-only event); drafts are IA-only (404); any IA functionary
  drafts and edits, only the Kadep/Sekdep IA publishes; there is no unpublish or delete; the registration deadline may
  not be after the start; cancelling is allowed until the deadline (deletes the registration); attendance opens 30 min
  before the start like meetings and only registered people check in (no manual marks); the recap groups by the
  department of the active jabatan ("Tanpa departemen" for students) and by the batch of the approved Mahasiswa TC
  verification ("Tidak diketahui" for functionaries without one); no emails.

- US-21 (decided by the user): partners, alumni, collaborations and the request inbox are read by EA + BPH only (403
  otherwise, the Admin included); no delete endpoints; withdrawing consent erases the contact; request statuses move
  DITERIMA → DIPROSES → TERPENUHI / TIDAK_TERPENUHI, linking a collaboration is optional; collaboration status changes
  send no email.
- US-21 (chosen, tell the user if wrong): a collaboration has exactly one counterpart (partner or alumnus), fixed after
  creation; "ending soon" = running (not SELESAI/BATAL) with endDate within 30 days, overdue ones included; the MoU is a
  PDF only; only the Kadep/Sekdep of the proker's department files a request (active period), its department members
  read it on the proker page; the request deadline may be today but not earlier; the email links to the proker page.

- US-15 (decided by the user): target batches are a hard limit (403), using the batch of the approved Mahasiswa TC
  verification, so a functionary without one is refused when batches are set; a selective program emails the
  decision too.
- US-15 (chosen, tell the user if wrong): the pass rule counts all sessions of the program; PASSED as soon as the
  threshold is reached, NOT_PASSED once every session has ended below it (derived on read); only ACCEPTED participants
  check in; a CLOSED program stays readable and takes no edits, sessions or attendance; `selective` cannot change after
  creation; a rejected registration frees its seat; there are no manual attendance marks.

- US-22 (decided by the user): the transparency report is for every logged-in Mahasiswa TC (no public link); an
  anonymous donor is stored (emails, Donasiku) but never named to anyone else, SSD included.
- US-22 (chosen, tell the user if wrong): a CLOSED drive takes no donations but still records disbursements and cannot
  reopen; disbursement proofs are required and public (image or PDF ≤ 10 MB); the target and period can change while
  the drive is OPEN; donations cannot be cancelled or deleted; the transfer date cannot be in the future but may be
  before the drive started; the anonymous donor also gets the decision email.

- US-23 (decided by the user): CMI work goes by biro code — Biro `CREATIVE_DESIGN` designs, Biro `SOSIAL_MEDIA` posts
  (PR 2), plus the Kadep/Sekdep CMI for both; the deadline is at least H+3; any Creative Design member accepts and
  assigns the designer (a Creative Design member); US-23 ships in two PRs.
- US-24 (decided by the user): the GDPF sub-values are data Biro Personalia names (11 placeholders seeded), under four
  fixed aspects; every peer rates every peer (no sampling); US-24 ships in three PRs.
- US-24.1–24.3 (chosen, tell the user if wrong): Personalia = department `PERSONALIA` (Asisten Biro) plus the Sekjen
  Bidang leading it; indicators are retired (`active`), never deleted; while any assessment is OPEN every sub-value and
  indicator change is 409; one assessment at a time (409 until the running one closes); the window is WIB days, from
  today on, last day inclusive; raters are planned at creation from active memberships: direct superiors (Kabiro +
  Wakabiro for biro staff, Kadep for staff without a biro and for biro leads, Sekjen Bidang for Kadep/Sekdep and Asisten
  Biro, Ketua for every Sekjen), peers on the same level of the same unit (the three Sekjen groups are one BPH level),
  and reports (the inverse of superior); emails go out at creation, even if it opens later; a rating covers every
  active 360 indicator once and can be changed until it closes; Personalia removes only raters who have not answered;
  a Personalia member does not see their own raters in the assignment list.
- US-24.4–24.6 (decided by the user): supporting data covers the cabinet period start until the assessment opened;
  a report may be published any time and republishing recomputes it; publishing is per person.
- US-24.4–24.6 (chosen, tell the user if wrong): objective scores are 1–5 like the 360, partial saves allowed; tasks
  count when their deadline day ended before the assessment opened, on time = completed before that day ended; late
  checklist items are counted for the proker PIC, late document steps for the author; a sub-value is the weighted mean
  of its active indicators that have a score (360 = mean of every rater), an aspect the plain mean of its scored
  sub-values, the overall score the mean of the scored aspects, rounded to 2 decimals; a 1-on-1 day may not be in the
  future and is recorded with the recording Personalia member as PIC; reports send no email yet (24.7).
- US-11/12 (decided by the user): US-11 uses Socket.IO; US-12 audits proker, tasks and documents, read by BPH + Admin.
- US-11.1 (chosen, tell the user if wrong): the socket carries only `{taskId, action}` and the board refetches over
  REST; every functionary who may open the proker (`proker:view`) may join its board, a Guest may not; evidence uploads
  are not broadcast; one API process (no Socket.IO adapter).
- US-12.1 (chosen, tell the user if wrong): audited writes are proker create/update/PIC assign/status/delete, task
  create/update/status/delete and document create/update plus every workflow move (action = the workflow action, the
  return note in `after`); checklist, committee, evaluation, RAB/SPJ, evidence and meeting next-action tasks are not
  audited; an update that changed nothing is not written; a failed audit write is logged and never fails the request;
  entries are append-only.
- US-24.7–24.8 (decided by the user): Kawakabiro = Kabiro + Wakabiro in one top 3; confirming again recomputes and
  replaces the announced winners.
- US-24.7–24.8 (chosen, tell the user if wrong): the best Staf is chosen per department and special biro (Asisten Biro
  count as Staf); only people with a scored report are ranked; equal scores are ordered by name; the home card shows the
  last confirmed assessment only; 360 comments are shown as sorted text with no rater or relation; publishing (and
  republishing) a report emails the person; appreciation sends no email.
- US-23.3–23.5 (decided by the user): the social media calendar is for CMI + BPH; a design may go to several
  platforms, one live post per platform; Biro Sosial Media reschedules a waiting post; documentation is uploaded by CMI
  and the proker's department.
- US-23.3–23.5 (chosen, tell the user if wrong): only the design's requester asks to publish (not every D/B/P); the
  requester or Sosial Media cancels while SCHEDULED; only POSTED emails (to the requester), reschedule and cancel send
  nothing; engagement can be overwritten later; one photo or one video link per documentation item, no delete; the
  calendar hides cancelled posts.
- US-23 (chosen, tell the user if wrong): the requester is the person who filed it (not every D/B/P of the proker) and
  only they approve or ask a revision; a revision needs a 10-character note; REJECTED is possible only before the work
  starts (SUBMITTED / ACCEPTED); the result may be a file, a link or both and can be replaced while working; one brief
  attachment per request (`shortcut:` none — a second file can go in the brief as a link); CMI emails go to the
  requester, requester decisions to the designer.

## Open questions / blockers
- (none)

## Deviations from the plan
- Prisma 7 driver adapter, TypeScript ~6.0 ([ADR-0002](../adr/0002-toolchain-esm-vitest-prisma7.md)).
- Jest on a CommonJS API, with `--experimental-vm-modules` because NestJS 12 is ESM-only; Node >= 24.9;
  branches coverage reported but not enforced ([ADR-0003](../adr/0003-jest-for-fp-compliance.md)).
- Redis removed from the stack: nothing needs it (events are in-process, reminders use @nestjs/schedule, the live
  board runs in one process).
- Socket.IO added for US-11 ([ADR-0007](../adr/0007-socketio-live-board.md)).
- ERD as Mermaid (`prisma-markdown` → `docs/erd.md`) instead of `docs/erd.png`.
- #3 closed with US-2.7/2.8 web pages pending; they were built in US-3 PR 3.
