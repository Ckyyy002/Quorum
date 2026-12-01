# Architecture

Modular monolith in NestJS with four layers per module. Domain logic sits in the middle so it can be
unit tested without HTTP or a database.

```
React SPA (apps/web)
   │ HTTPS + JSON (access token in Authorization header, refresh token in httpOnly cookie)
   ▼
NestJS API (apps/api)
   Controller + Guards (JwtAuthGuard, PolicyGuard) + ValidationPipe
   Service (use case: orchestration, transactions, emits events)
   Domain (pure TS: DocumentStateMachine, policies, QR token rules)
   Repository (Prisma; the only layer that touches the DB)
   ▼
PostgreSQL

Side modules: Upload (local disk), EventEmitter → Notification/Mail (Nodemailer → Mailpit in dev),
Scheduler (@nestjs/schedule for reminders and summaries)
Read-only views across modules: Dashboard (US-9), Calendar (US-8.5); each has its own repository and pure domain.
```

## Module layout (per module)
```
src/document/          (modules sit directly under src/, e.g. src/auth, src/users)
  document.module.ts
  document.controller.ts      thin: DTO in, one service call out
  document.service.ts         use cases; emits document.status-changed
  document.repository.ts      the only Prisma access; transactions
  document.events.ts
  domain/
    document-workflow.ts      state machine (pure TS) + spec
    deadlines.ts              H-n rules (pure TS) + spec
  dto/document.dto.ts
```
Shared code: `src/common/` (filters, guards, decorators, pagination helpers), `src/config/` (env validation),
`src/prisma/` (global `PrismaService`). `src/setup-app.ts` holds the global prefix, pipes, filter and Swagger;
`main.ts` and every e2e test call it, so tests run the production HTTP setup.

## Patterns and why
| Pattern | Where | Why |
| --- | --- | --- |
| State | Document workflow | Illegal transitions rejected in one place |
| Policy + Guard | `PolicyService`, `@CheckPolicy()` | Contextual rules (department, ownership) not repeated per endpoint |
| Observer (events) | `@nestjs/event-emitter` | Document/meeting modules don't know how mail is sent |
| Repository | One per module | Services mockable in tests; Prisma isolated |
| DTO + Pipe | All inputs | Declarative validation, consistent 400s |
| DI | Nest default | Swappable, testable components |

## Document state machine
```
DRAFT ──submit──▶ IN_REVIEW ──(Sekjen Adm ✓ AND Sekjen Keu ✓)──▶ REVIEWED ──pengesahan──▶ APPROVED
      ──to Kaprodi──▶ AT_KAPRODI ──signed PDF──▶ SIGNED ──archive──▶ ARCHIVED
IN_REVIEW / REVIEWED ──return (note required)──▶ REVISION ──edit, submit again──▶ IN_REVIEW
```
Names are the `DocumentStatus` enum values; who may fire each transition is in `product.md` → Document workflow.
The table is `FROM` in `src/document/domain/document-workflow.ts` (`transition()`); a wrong starting status or a
repeated approval is a 409. Every step writes an `ApprovalLog` row (from, to, action, actor, position, note) and
completes its `StepDeadline` in one transaction, then emits `document.status-changed`. The update is conditional
on `updatedAt` (optimistic lock), so two reviewers approving at once cannot both leave it IN_REVIEW: the loser gets 409.
Proposal deadlines (H-21/18/15/14) are rows created with the proposal; `ProkerService.update` awaits
`proker.event-date-changed` (`emitAsync`) and `DocumentService` re-plans them, keeping done steps.

## Notifications
`NotificationModule` only listens (`@OnEvent`); nothing imports it. `NotificationListener` loads recipients through
`NotificationRepository`, picks them with `domain/audience.ts` (pure: `documentAudience`, `reviewersFor`,
`uniqueRecipients`), renders `templates.ts` (Handlebars strings, escaped; one layout) and sends one email per
recipient through `MailService` (Nodemailer; `MAIL_TRANSPORT=json` in tests, SMTP → Mailpit in dev).
A failure is logged, never thrown: the request already succeeded.

| Event | Recipients |
| --- | --- |
| `proker.created` | PIC + leads of the executing biro |
| `proker.pic-assigned` / `proker.committee-changed` | the new PIC / the added members |
| `task.assigned` | the assignee (also meeting next actions) |
| `document.status-changed` | IN_REVIEW → covering Sekjen Adm + Keu (all holders of a role nobody covers); REVIEWED → Ketua; REVISION (with the note) / APPROVED → author + Dept leads; never the actor; nothing when the status stays |
| `meeting.scheduled|updated|cancelled`, `minutes.published` | invitees except the organizer |
| `verification.decided` | the applicant |
| `aspiration.responded` | the author of a named aspiration (anonymous ones have nobody) |
| `design.status-changed` | the requester when Creative Design moves it; the designer when the requester approves or asks for a revision |
| `publication.posted` | the requester, with the post link (links to the design page) |
| `assessment.created` | every planned rater, with how many people they rate and the window |
| `report.published` | the person whose semester report was (re)published, linking to `/laporanku` |
| `audit.recorded` | not an email: `AuditService` (audit module) writes an AuditLog row with the changed fields. Emitted by the proker (create, update, assign, status, delete), task (create, update, status, delete) and document (create, update, every workflow move) services; the class lives in `common/audit.events.ts` so those modules never import the audit module |
| `task.changed` | not an email: `BoardGateway` (realtime module, Socket.IO namespace `/board`) tells clients in room `proker:<id>` to refetch the board (ADR-0007); emitted by task create, update, status and delete for proker tasks |
| `donation.decided` | the donor, anonymous ones too (verified / rejected with the reason) |
| `program.registered` | the person who registered (confirmation; "menunggu seleksi" on a selective program) |
| `program.registration-decided` | the participant (accepted / rejected) |
| `relation-request.updated` | the requester (link to the proker page) |

Scheduled reminders (US-10, `ReminderService`, `@nestjs/schedule`): daily 07:00 WIB, tasks due tomorrow → assignee;
checklist items and open document deadlines due in two days → PIC + Dept leads (Sekjen Bidang for a special biro),
one email per person (`groupByRecipient`). Hourly: meetings that ended 20–21 h ago without minutes → organizer.
The cron methods only pass `new Date()` to `daily(now)` / `minutes(now)`, which the e2e tests call directly.

Env (all defaulted): `MAIL_TRANSPORT`, `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `WEB_URL` (links in emails).

## API conventions
- `?sort=` goes through `parseSort` with an allow-list; a list with a fixed order (tracker, my meetings) leaves `sort` out
  of its DTO (`OmitType`), so a sort is refused with 400 instead of silently ignored.
- Prefix `/api/v1`. Swagger at `/api/docs`.
- List response: `{ data: T[], meta: { page, limit, total, totalPages } }`.
- Error response: `{ statusCode, message, error, path, timestamp }`.

## Endpoints
> Filled in as stories are implemented (by `context-sync`). Format: `METHOD /path — who — purpose`.

- `GET /api/v1/health` — public — liveness check
- `POST /api/v1/auth/register` — public — create a Guest account (201, 409 on duplicate email/NRP)
- `POST /api/v1/auth/login` — public (403 for a deactivated account) — access token in body, refresh token in httpOnly cookie; 5 failed logins from one IP within 60 s → 429 for the next attempt (`login-attempts.ts` + in-memory `LoginAttemptStore`, reset by a successful login; US-1.2 AC3)
- `POST /api/v1/auth/refresh` — refresh cookie — new access token, rotates the cookie; reuse revokes the family
- `POST /api/v1/auth/logout` — refresh cookie — revokes it and clears the cookie (204)
- `POST /api/v1/auth/forgot-password` — public — always 202; an active account gets a 30-min single-use link by email (event `auth.password-reset-requested`) (US-1.6)
- `POST /api/v1/auth/reset-password` — public — token + new password → 200, every refresh token revoked; invalid/used/expired → 400
- `GET /api/v1/me` — any logged-in user — profile + active membership (position, role group, kesekjenan, department, biro, covered kesekjenan, PIC proker); `membership: null` = Guest
- `GET /api/v1/users?q=&sort=name|createdAt` — Admin — user picker (name, email, NRP), paginated, A–Z by default (also the "Akun pengguna" list; includes `deactivatedAt`)
- `POST /api/v1/users/:id/deactivate` — Admin — US-2.10: in one transaction sets `deactivatedAt`, revokes every refresh token and ends active memberships (`endMemberships`: PIC cleared, committees left, open tasks unassigned); 400 yourself, 404, 409 already inactive. Login then answers **403**
- `POST /api/v1/users/:id/reactivate` — Admin — clears `deactivatedAt`; memberships are not restored; 409 when active
- `GET|POST /api/v1/me/verification` — any logged-in user — US-14.1: my latest Mahasiswa TC request (empty body when none) / a new one `{nrp, batchYear}`; 400 bad NRP or batch (2000 … this year), 409 functionary, pending, verified or NRP of another account
- `GET /api/v1/verifications?status&batchYear&q&page` — Admin (`verification:manage`) — US-14.2 list; `q` on name or NRP
- `POST /api/v1/verifications/:id/approve|reject|revoke` — Admin — `decide()` transitions; reject/revoke need `{reason}` ≥ 10; approval copies the NRP to the account in the same transaction (409 if taken meanwhile); emits `verification.decided` → email to the applicant
- `GET /api/v1/me` also returns `isMahasiswaTc` (active membership or an APPROVED verification)
- `POST /api/v1/aspirations` — Mahasiswa TC + Admin (`aspiration:use`) — US-16.1, multipart `{category, title, body, anonymous}` + optional `file` (≤ 5 MB → 413); returns the tracking code; 429 past 3 per WIB day (`AspirationLimitStore`, in memory, anonymous ones included)
- `GET /api/v1/aspirations?category&status&q&page&sort=createdAt|updatedAt` — `aspiration:use` — US-16.3: never author, code or file; SW gets hidden ones, authors and responders (`SW_SELECT`)
- `GET /api/v1/aspirations/stats` — `aspiration:use` — counts per category and status (visible only)
- `GET /api/v1/me/aspirations` — `aspiration:use` — US-16.4 my named, visible aspirations with code and file
- `GET /api/v1/aspirations/track/:code` — `aspiration:use` — case-insensitive; 400 malformed, 404 unknown or hidden
- `GET /api/v1/aspirations/:id` — `aspiration:use` — 404 when hidden, except for SW
- `POST /api/v1/aspirations/:id/responses` — SW functionaries (`aspiration:manage`) — `{status, body ≥ 10}`; 409 for a move `canMove` refuses or a concurrent move; emits `aspiration.responded` (named authors only)
- `POST /api/v1/aspirations/:id/hide` — `aspiration:manage` — `{reason ≥ 10}`; 409 when hidden already
- `GET /api/v1/aspirations/:id/file` — SW, or the named author (403 for others, 404 when hidden)
- `POST /api/v1/competitions` — RT functionaries (`competition:manage`) — US-17.1, multipart fields + optional `file` poster (image ≤ 2 MB, `ImageFileInterceptor`); 400 for a deadline that has passed
- `PATCH /api/v1/competitions/:id` — RT — US-17.2, any fields; a new poster replaces and deletes the old one
- `POST /api/v1/competitions/:id/archive` — RT — 409 archived already
- `GET /api/v1/competitions?category&level&status=OPEN|CLOSED&deadlineFrom&deadlineTo&q&page&sort=registrationDeadline|createdAt` — Mahasiswa TC + Admin (`competition:view`) — US-17.3, nearest deadline first; archived ones only when `q` is given; every row carries the derived `status` (`competitionStatus`; the filter uses `statusRange`)
- `GET /api/v1/competitions/:id`, `GET /api/v1/competitions/:id/poster` — `competition:view` — 404 unknown or no poster
- `POST /api/v1/communities`, `PATCH /api/v1/communities/:id` — STI functionaries (`community:manage`) — US-18.1, multipart + optional `file` logo (image ≤ 2 MB); 409 duplicate name; a new logo deletes the old one
- `POST /api/v1/communities/:id/archive` — STI — 409 archived already
- `GET /api/v1/communities?kind&archived&q&page` (by name), `GET /api/v1/communities/:id`, `GET …/:id/logo` — Mahasiswa TC + Admin (`community:view`); archived ones only with `archived=true`
- `POST /api/v1/community-events`, `PATCH /api/v1/community-events/:id` — STI — US-18.2, multipart + optional poster; 400 end ≤ start or already ended (`scheduleProblem`, checked on the merged schedule when editing); 404 unknown / 409 archived community; `signupLink: ''` clears it
- `GET /api/v1/community-events?communityId&kind&past&from&to&q&page` — `community:view` — US-18.3: upcoming (endsAt > now) soonest first, `past=true` is the archive, latest first; `from`/`to` are inclusive WIB days on the start; each row carries `phase`
- `GET /api/v1/community-events/:id`, `GET …/:id/poster` — `community:view`
- `POST /api/v1/products` — EDD functionaries (`merch:manage`) — US-19.1 `{name, description, price, costPrice, variants[{name, stock}]}`; opening stock logged as INITIAL; 409 duplicate name, 400 two variants named alike
- `GET /api/v1/products?archived&q&page`, `GET /api/v1/products/:id` — Mahasiswa TC + Admin (`merch:view`) — variants carry `availability` (TERSEDIA / HAMPIR_HABIS < 5 / HABIS); `stock` and `costPrice` only for `merch:report` (EDD, Sekjen Keu)
- `PATCH /api/v1/products/:id`, `POST …/:id/archive`, `POST …/:id/variants` (409 duplicate / archived), `POST …/:id/photos` (image ≤ 2 MB, 409 past 3), `DELETE …/:id/photos/:photoId`, `GET …/:id/movements` — EDD; `GET …/:id/photos/:photoId` — `merch:view`
- `POST /api/v1/variants/:id/restock` — EDD — `{quantity, note}`; 409 archived product
- `POST /api/v1/sales` — EDD — US-19.2 `{variantId, quantity, unitPrice?, method, buyerName?, soldAt?}`; price defaults to the product's, cost copied; 409 not enough stock (conditional decrement) or archived product
- `GET /api/v1/sales?from&to&productId&page` — `merch:report`; `POST /api/v1/sales/:id/cancel` — EDD — restores stock once (409 again)
- `GET /api/v1/merch/report?from&to` — `merch:report` — US-19.4 `{products[{revenue, cost, profit}], totals, deposited}` for WIB days, cancelled sales excluded (`salesReport`)
- `POST /api/v1/profit-deposits` — Kadep/Sekdep EDD (`merch:deposit`) — multipart `{depositedOn, amount, note?}` + required `file` proof (≤ 10 MB); `GET /api/v1/profit-deposits`, `GET …/:id/proof` — `merch:report`
- `POST /api/v1/internal-events`, `PATCH …/:id` — IA functionaries (`internal-event:manage`) — US-20.1, multipart + optional poster; 400 bad schedule (end ≤ start, deadline after start, already over); 409 quota below those registered
- `POST /api/v1/internal-events/:id/publish` — Kadep/Sekdep IA (`internal-event:publish`) — 409 published already
- `GET /api/v1/internal-events?past&q&page`, `GET …/:id`, `GET …/:id/poster` — Mahasiswa TC + Admin (`internal-event:view`); drafts only for IA (404 otherwise); detail adds `inAudience` and `myRegistration`
- `POST /api/v1/internal-events/:id/registrations` — `internal-event:view` — US-20.2 register myself; 403 outside the audience, 409 closed / full / registered already (checked under `SELECT … FOR UPDATE` on the event row); `DELETE …/:id/registrations/me` — cancel until the deadline (409 after, 404 not registered)
- `GET …/:id/registrations`, `POST …/:id/attendance/open|close`, `GET …/:id/attendance/token`, `GET …/:id/attendance/recap` — IA — US-20.3, open from 30 min before the start for a published event; tokens are the meeting HMAC tokens (`meeting/domain/attendance-rules`)
- `POST /api/v1/internal-events/:id/check-in` — `internal-event:view` — `{token}`; 400 closed / invalid / expired, 403 not registered, 409 checked in already
- `POST /api/v1/prokers/:id/design-requests` — PIC, executing biro leads, Kadep/Sekdep (`design:request`, scope `proker`) — US-23.1 multipart `{kind, brief, size, deadline}` + optional brief file (≤ 10 MB); 400 deadline under H+3. `GET …/prokers/:id/design-requests` — department, Creative Design, BPH (`design:view`)
- `GET /api/v1/design-requests?status&kind&q&page` — Creative Design (`design:process`) queue, nearest deadline first; `GET /api/v1/me/design-requests` — mine; `GET /api/v1/design-designers` — Creative Design members to assign
- `GET /api/v1/design-requests/:id`, `GET …/:id/brief|result` — requester, Creative Design, or `design:view` on the proker (403 otherwise); every row carries the viewer's `nextMoves`
- `POST /api/v1/design-requests/:id/status` — `{status, note?, designerMembershipId?}`; the service picks the role (requester / Creative Design) and `moveProblem` answers 403 (other side's step), 400 (no designer, reason or revision note), 409 (no such step, third revision, no result yet, concurrent move); emits `design.status-changed`
- `PUT /api/v1/design-requests/:id/result` — Creative Design — multipart file (≤ 10 MB) and/or `resultLink`, while ACCEPTED / IN_PROGRESS / REVISION (409 otherwise)
- `POST /api/v1/design-requests/:id/publications` — the design's requester only (403), design DONE (409), `{platform, caption, scheduledAt}` in the future (400); 409 a second live post on the same platform (partial unique index). `GET …/:id/publications` — whoever sees the design
- `GET /api/v1/publications?from&to&platform` — CMI + BPH (`publication:view`) — US-23.4 calendar, inclusive WIB days ≤ 42 (`rangeProblem` from calendar), cancelled posts hidden
- `PATCH /api/v1/publications/:id` `{scheduledAt}` (reschedule), `POST …/:id/posted` `{postLink}` (emits `publication.posted`), `PUT …/:id/engagement` `{reach, likes, comments}` — Biro Sosial Media + Kadep/Sekdep CMI (`publication:process`); 409 when not SCHEDULED (engagement: not POSTED) or changed meanwhile (conditional update). `POST …/:id/cancel` — the requester or Sosial Media
- `POST /api/v1/prokers/:id/documentation` — CMI or the proker's department, active period (`documentation:manage`) — multipart `{title, videoLink?, designRequestId?}` + optional photo (JPG/PNG ≤ 10 MB); exactly one of photo / link (400). `GET …/prokers/:id/documentation?q&page` — department, CMI, BPH (`documentation:view`); `GET /api/v1/documentation/:id/file`
- `GET /api/v1/gdpf/sub-values` — every functionary (`gdpf:rate`) — sub-values with their indicators. `POST /api/v1/gdpf/sub-values`, `PATCH …/:id`, `POST /api/v1/gdpf/indicators`, `PATCH …/:id` `{label?, weight?, active?}` — Biro Personalia (`gdpf:manage`); 409 while an assessment is OPEN (`indicatorsLocked`) or a taken name, 404 unknown rows (P2025 → `isRecordNotFound`)
- `POST /api/v1/assessments` `{name, opensOn, lastDay}` — Personalia — US-24.2: 400 window in the past or reversed; 409 another assessment not closed or a taken name; plans raters with `planRaters` over active memberships in one transaction; emits `assessment.created`. `GET /api/v1/assessments`; `GET /api/v1/gdpf/members?q` (rater picker, 20 max)
- `GET /api/v1/assessments/:id/assignments?rateeMembershipId&q&page` — Personalia; the viewer's own rows show `rater: null`. `POST …/:id/assignments` (400 self / not an active member, 409 closed or duplicate), `DELETE /api/v1/assessment-assignments/:id` (204; 409 once rated or closed)
- `GET /api/v1/me/assessment-assignments` — the people I rate in assessments not closed, with my answers; `PUT /api/v1/assessment-assignments/:id/ratings` `{ratings[]}` — the assigned rater only (403), while OPEN (409), every active 360 indicator exactly once (400); replaces earlier answers in one transaction
- `GET /api/v1/assessments/:id/people/:membershipId` — Personalia — US-24.4 supporting data from the period start until the assessment opened (meeting attendance via `attendanceByKey`, tasks on time `taskPunctuality`, late checklist items as PIC and late document steps as author `lateCount`), objective scores, 1-on-1s, report; 404 outside the period. `PUT …/objective-scores` `{scores[]}` (400 not an active OBJECTIVE indicator or repeated; upserts). `POST …/one-on-ones` (400 future day). `POST …/report` (200; 409 without a 1-on-1; computes `reportScores` and upserts)
- `GET /api/v1/me/one-on-ones` — my own 1-on-1 notes. `GET /api/v1/assessments/:id/reports?page` — `gdpf:reports`: Personalia all, a Kadep/Sekdep their department; `GET /api/v1/assessments` is also open to `gdpf:reports`
- Socket.IO `/board` — handshake `auth.token` = access token (else `unauthorized` + disconnect); `join {prokerId}` → ack `{ ok }` or `{ ok: false, error: 'invalid' | 'forbidden' }` (`proker:view`), one board at a time; server event `task.changed {taskId, action}`
- `GET /api/v1/audit-logs?actorId&entity&entityId&from&to&page&limit` — BPH + Admin (`audit:view`) — US-12.1 newest first; `from`/`to` inclusive WIB days
- `GET /api/v1/me/gdpf-reports` — every functionary — US-24.7 my published reports with the 360 comments I received (text only, sorted) and my 1-on-1s of that assessment
- `GET /api/v1/assessments/:id/appreciation` — Personalia — US-24.8 ranking from published reports (`rankAppreciation`); `POST …/appreciation/confirm` (200; 409 nothing to rank; replaces earlier winners); `GET /api/v1/appreciation/latest` — every functionary — the last confirmed winners for the home page
- `POST /api/v1/donation-drives`, `PATCH …/:id` — Kadep/Sekdep SSD (`donation:manage`) — US-22.1 multipart + optional poster (≤ 2 MB); 400 period ends before it starts; 409 closed drive. `POST …/:id/close` — 409 closed already
- `GET /api/v1/donation-drives?status&q&page`, `GET …/:id`, `GET …/:id/poster` — Mahasiswa TC + Admin (`donation:view`); every drive carries `collected`, `percent` (+ `disbursed`, `balance` on the detail)
- `POST /api/v1/donation-drives/:id/donations` — `donation:view` — US-22.2 multipart `{amount, transferredOn, anonymous?, displayName?}` + required proof (JPG/PNG/PDF ≤ 2 MB, 413 above); 400 future transfer or missing name; 409 closed or outside the period. `GET /api/v1/me/donations` — Donasiku
- `GET /api/v1/donation-drives/:id/donations?status&page` — SSD functionaries (`donation:verify`); anonymous rows read "Anonim" with `donor: null`. `POST /api/v1/donations/:id/decision` — SSD — `{status: VERIFIED|REJECTED, reason?}`; 400 rejection without a 10-character reason, 409 decided already; emits `donation.decided`. `GET /api/v1/donations/:id/proof` — SSD or the donor (403 otherwise)
- `POST /api/v1/donation-drives/:id/disbursements` — `donation:manage` — US-22.4 multipart + required proof (≤ 10 MB); 409 more than the verified donations left (under `SELECT … FOR UPDATE`); allowed after closing
- `GET /api/v1/donation-drives/:id/report?page` — `donation:view` — US-22.5 `{drive (totals), donations (name or "Anonim", amount, date), disbursements}`; no donor account or proof. `GET /api/v1/disbursements/:id/proof` — `donation:view`
- `POST /api/v1/programs`, `PATCH …/:id` — SRD functionaries (`program:manage`) — US-15.1 JSON; 400 window closes before it opens, threshold outside 1–100; 409 closed program or quota below seats taken. `DELETE …/:id` — SRD — 204, 409 once somebody registered (row locked like registering)
- `POST /api/v1/programs/:id/publish|close` — Kadep/Sekdep SRD (`program:publish`) — 409 not a draft / not published
- `GET /api/v1/programs?status&q&page`, `GET …/:id` — Mahasiswa TC + Admin (`program:view`); drafts only for SRD (404 otherwise); detail adds `taken`, `inTargetBatch`, `myRegistration`
- `POST /api/v1/programs/:id/sessions`, `PATCH /api/v1/program-sessions/:id` — SRD — 400 end ≤ start or already over, 409 closed program
- `POST /api/v1/programs/:id/registrations` — `program:view` — US-15.2; 403 outside the target batches (batch from the approved verification), 409 window / full / registered already (under `SELECT … FOR UPDATE`); emits `program.registered`. `DELETE …/:id/registrations/me` — until the window closes (409 after, 404 not registered)
- `GET /api/v1/programs/:id/registrations` — SRD — rows carry `pass {attended, total, percent, status}`; `POST /api/v1/program-registrations/:id/decision` — SRD — `{status: ACCEPTED|REJECTED}` on a selective program, 409 otherwise or decided already; emits `program.registration-decided`
- `POST /api/v1/program-sessions/:id/attendance/open|close`, `GET …/:id/attendance/token` — SRD — US-15.3, published program, from 30 min before the start; `POST …/:id/check-in` — `program:view` — `{token}`; 400 closed / invalid / expired, 403 not ACCEPTED, 409 checked in already
- `GET /api/v1/programs/:id/me` — `program:view` — US-15.4 my sessions with `attended`, and `pass`; 404 not registered
- `POST /api/v1/partners`, `PATCH …/:id` — EA functionaries (`relations:manage`) — US-21.1; 409 duplicate name. `GET /api/v1/partners?kind&q&page`, `GET …/:id` — EA + BPH (`relations:view`), 403 for everyone else (contact data)
- `POST /api/v1/alumni`, `PATCH …/:id` — EA — US-21.2; 400 contact without consent, consent false erases the contact. `GET /api/v1/alumni?batchYear&q&page`, `GET …/:id` — `relations:view`
- `POST /api/v1/collaborations`, `PATCH …/:id` — EA — US-21.3; exactly one of partnerId/alumnusId (400), 404 unknown partner/alumnus/proker; counterpart fixed after create. `POST …/:id/status` — EA — 409 skipped step or concurrent move. `PUT …/:id/mou` — EA — PDF ≤ 10 MB (400/413). `GET /api/v1/collaborations?status&kind&partnerId&alumnusId&prokerId&endingSoon&q&page`, `GET …/:id`, `GET …/:id/mou` — `relations:view`; rows carry `endingSoon`
- `POST /api/v1/prokers/:id/relation-requests` — Kadep/Sekdep of the proker's department, active period (`relations:request`, scope `proker`) — US-21.4 `{need, description, deadline}`; 400 past deadline. `GET /api/v1/prokers/:id/relation-requests` — department members, EA, BPH (`relations:request-view`)
- `GET /api/v1/relation-requests?status&need&q&page`, `GET …/:id` — `relations:view`; `POST …/:id/status` — EA — `{status, response?, collaborationId?}`; 409 refused or concurrent move; emits `relation-request.updated`
- `GET /api/v1/periods` — any member — list; `POST` (optional `copyFromPeriodId`: copies kesekjenan → departments → biros, no members or proker, in one transaction, 404 unknown source; US-2.5), `PATCH /:id`, `DELETE /:id` (409 when in use), `POST /:id/activate` — Admin
- `GET /api/v1/periods/:id/structure` — any member — kesekjenan → departments → biros
- `POST /api/v1/periods/:id/kesekjenan`, `PATCH|DELETE /kesekjenan/:id` — Admin — 409 on duplicate code or when in use
- `POST /api/v1/departments`, `PATCH|DELETE /departments/:id`, `POST /departments/:id/biros`, `PATCH|DELETE /biros/:id` — Admin — 409 on duplicate code or when in use
- `GET /api/v1/departments/:id/overview` — Admin, Ketua, Sekjen Bidang (K), Dept lead (D) — biros, leaders, members, proker with checklist progress
- `GET /api/v1/kesekjenan/:id/overview` — Admin, Ketua, Sekjen Bidang (K) — departments with leaders, counts and proker progress
- `GET /api/v1/biros/:id/overview` — Admin, Ketua, Sekjen Bidang (K), D, Biro lead of the biro — members and executed proker with progress (US-3.5)
- `GET|POST /api/v1/memberships`, `PATCH /memberships/:id` (replaces position + unit), `POST /memberships/:id/end` — Admin
- `GET /api/v1/prokers?q&departmentId&biroId&status&type&periodId` — any logged-in user (Guest too) — public summary (no members, `department.period.isActive` so the web shows a past proker read-only); active period by default
- `POST /api/v1/departments/:id/prokers` — Dept lead (D) — create (400 biro/PIC outside dept, 409 name taken); emits `proker.created`; returns `eventClashes` (US-8.5 AC4)
- `GET /api/v1/prokers/:id` — any member (Guest → 403) — detail with PIC, committee (PIC first as Ketua Pelaksana), checklist with `overdue`, `progress` (`done/total/overdue/next`), `needsPic`
- `PATCH /api/v1/prokers/:id` — Ketua, D, B, P — name, description, type, event date (`YYYY-MM-DD`, WIB), budget; a new type/date moves open checklist items in the same transaction; a sent event date returns `eventClashes` (other live, not cancelled proker that day; a warning, the save succeeds)
- `GET /api/v1/prokers/:id/members` — any member — active members of the proker's department (PIC and committee picker)
- `PATCH /api/v1/prokers/:id/assignment` — D — executing biro + PIC (`null` clears); emits `proker.pic-assigned`
- `DELETE /api/v1/prokers/:id` — D — soft delete (409 once the proposal is APPROVED or later)
- `PUT /api/v1/prokers/:id/evaluation` — D, B, P (`proker:evaluate`) — fill or edit the post-event evaluation from the event day (else 409); ticks the `evaluation` checklist item in the same transaction (US-3.10)
- `POST /api/v1/prokers/:id/checklist/:key/tick` — D, B, P — tick with optional note/evidence URL; idempotent
- `DELETE /api/v1/prokers/:id/checklist/:key/tick` — D, B, P — undo a tick (note and evidence kept); no-op on an open item
- `PATCH /api/v1/prokers/:id/checklist/:key` — D, B, P — label, due day, note, evidence URL (`""` clears note/URL); a new label or due day sets `customized`
- `PUT /api/v1/prokers/:id/committee` — D, P — replace SEKBEN/KADIV(+division)/ANGGOTA list (400 outside dept, duplicate, PIC listed); emits `proker.committee-changed` with added members
- `POST /api/v1/prokers/:id/status` — D, B, P — PLANNED → ONGOING → DONE, or → CANCELLED with reason (400); DONE needs the LPJ in review (409)
- `GET /api/v1/prokers/:id/tasks?status&assigneeMembershipId&sort` — any member — board, `isOverdue` per task
- `POST /api/v1/prokers/:id/tasks` — D, B, P — title, description, deadline (`YYYY-MM-DD` WIB, not past → 400), assignee (active member of the department → 400); emits `task.assigned`
- `PATCH|DELETE /api/v1/tasks/:id` — D, B, P — edit / reassign (emits `task.assigned` for a new assignee) / hard delete (204)
- `POST /api/v1/tasks/:id/status` — D, B, P, assignee — TODO → IN_PROGRESS → DONE, DONE → IN_PROGRESS (400 on a skip); DONE sets `completedAt`
- `PATCH /api/v1/me` `{name?, nrp?}` — any logged-in user — US-1.5; `email` in the body → 400 (not whitelisted); NRP taken → 409; `nrp: null` clears it
- `PUT /api/v1/me/avatar` — any logged-in user — multipart `file`, JPG/PNG/WebP by magic bytes (400), > 2 MB → 413 (`ImageFileInterceptor`); stores a FileAttachment (kind AVATAR), links it, then removes the old one
- `GET /api/v1/users/:id/avatar` — any logged-in user — the picture; 404 when none
- `GET /api/v1/me/tasks?status&prokerId&source&deadlineFrom&deadlineTo` — any logged-in user — my tasks in the active period, nearest deadline first
- `PUT /api/v1/tasks/:id/evidence` — D, B, P, assignee — multipart `evidenceUrl` and/or `file` (400 neither / bad type, 413 > 10 MB); DONE needs it (ADR-0005)
- `GET /api/v1/tasks/:id/evidence/file` — any member — download (attachment)
- `PUT /api/v1/prokers/:id/checklist/:key/evidence`, `GET …/evidence/file` — D, B, P / any member — same for checklist items; a tick needs a link or file
- `GET /api/v1/documents?q&type&status&kesekjenanId&departmentId&prokerId&periodId&late&eventFrom&eventTo&sort` — any member — US-8.2 search; visibility applied in SQL (`documentVisibility`); a past `periodId` lists only ARCHIVED documents (US-8.3)
- `GET /api/v1/tracker?q&kesekjenanId&departmentId&eventFrom&eventTo` — Ketua, Sekjen Bidang/Adm/Keu, Dept lead, Admin — US-8.4: per proker in scope the proposal/LPJ stage, next open deadline, `late`; nearest deadline first (sorted in memory; `?sort=` → 400, the order is fixed)
- `GET /api/v1/tracker/export` — same as `/tracker` (`tracker:view`, same filters) — US-8.4 AC1: every row as `text/csv` attachment (`trackerCsv`: UTF-8 BOM, CRLF, RFC 4180 quoting, `= + - @` prefixed with `'` against CSV injection, WIB days)
- `POST /api/v1/meetings` — by type (`meeting:schedule`, checked in the service because type and unit come from the body): BPH/KABINET any BPH member; KESEKJENAN its Sekjen Bidang; DEPARTEMEN D; BIRO B; PROKER D or P — 400 missing unit id / agenda < 24 h without urgent + reason / unknown extra invitee; emits `meeting.scheduled`
- `GET /api/v1/meetings/:id` — invitees, organizer, Ketua, Sekjen Adm — agenda, invitations, `attendanceOpen`, `attendances` (US-7.4 recap; never `qrSecret`)
- `PATCH /api/v1/meetings/:id`, `POST /api/v1/meetings/:id/cancel` — organizer — 409 once started or not SCHEDULED; a new time obeys the 24 h rule; emits `meeting.updated` / `meeting.cancelled`
- `POST /api/v1/meetings/:id/minutes` — organizer — summary, decisions, carriedOver, nextActions → one Task each (source MEETING, meetingId, the meeting's proker if any) in the same transaction as the minutes; meeting → DONE; 409 before the start / cancelled / already published; 400 PIC not invited or past deadline; `late` if > 24 h after the end; emits `minutes.published` + `task.assigned`
- `PATCH /api/v1/meetings/:id/minutes` — organizer — edit any field; `nextActions` are added as new tasks; 404 before publishing
- `PUT|GET /api/v1/meetings/:id/minutes/file` — organizer / meeting viewers — optional file (FileAttachment kind MINUTES), replaces the old one
- `POST /api/v1/meetings/:id/attendance/open|close` — organizer — open rotates `qrSecret` (old tokens die); 409 cancelled or > 30 min before the start
- `GET /api/v1/meetings/:id/attendance/token` — organizer — `{ token, expiresAt }`, token = `<exp ms>.<HMAC-SHA256(qrSecret, meetingId.exp)>`, 60 s; 409 when closed
- `POST /api/v1/meetings/:id/check-in` `{token}` — invitees (`attendance:check-in`) — 201 PRESENT/QR; 400 expired/invalid token, closed, > 30 min early; 409 second check-in (unique)
- `PUT /api/v1/meetings/:id/attendance/:membershipId` `{status: PRESENT|EXCUSED, note?}` — organizer — manual mark (upsert, method MANUAL); 400 not invited; 409 cancelled
- `GET /api/v1/calendar?from&to&kesekjenanId&departmentId&kind=PROKER|MEETING` — any member + Admin (`calendar:view`) — US-8.5: `{ prokers, meetings, clashDays }`; inclusive WIB days, at most 42 (else 400); meetings only invited/organized unless `seesAllMeetings` (Ketua, Sekjen Adm, Admin); `clashDays` counts every live proker of the cabinet, ignoring the filters; cancelled proker and meetings left out
- `GET /api/v1/dashboard/me` — any logged-in user — "Perlu tindakanmu": documents whose next step is mine (`nextStepFor`: the same policy rule + workflow transition the endpoint would run), open/overdue tasks + 5 nearest, next 3 meetings
- `GET /api/v1/dashboard/organization` — Admin, Ketua, every Sekjen (`dashboard:organization`; kesekjenan narrowed by `documentVisibility`) — US-9.1 per department: proker by status + checklist, late documents, attendance % this WIB month
- `GET /api/v1/dashboard/department/:id` — `department:overview` — US-9.2: proker per biro, overdue tasks (per member), late documents, attendance % per member this month
- `GET /api/v1/dashboard/budget` — Admin, Ketua, Sekjen Keu (`dashboard:budget`) — US-9.3: approved proposals vs LPJ (APPROVED or later) per kesekjenan/department and funding source
- `GET /api/v1/me/meetings?range=upcoming|past` — any member — my meetings with `myAttendance`, `hasMinutes`; nearest/latest first, `?sort=` → 400
- `GET /api/v1/prokers/:id/documents` — any member — the proker's proposal/LPJ, filtered by `document:view`
- `POST /api/v1/prokers/:id/documents` — D, B, P — multipart type, title, totalBudget, fundingSource, optional `file` (PDF/DOCX → 400, > 10 MB → 413); 409 if a live one of that type exists
- `GET /api/v1/documents/:id` — `document:view` — versions, ApprovalLog timeline, deadlines with `state` (DONE/LATE/PENDING), LPJ `budgetComparison`
- `PATCH /api/v1/documents/:id` — D, B, P — fields and/or `file` (next version, old ones kept); 409 outside DRAFT/REVISION
- `GET /api/v1/documents/:id/files/:fileId` — `document:view` — download a version
- `POST /api/v1/documents/:id/submit` — D — 400 no file / proposal without budget or funding; 409 LPJ before the event day ended
- `POST /api/v1/documents/:id/review` `{decision, note}` — covering Sekjen Adm/Keu (part from position), not the author — 409 already approved
- `POST /api/v1/documents/:id/pengesahan` `{decision, note}` — Ketua, not the author; RETURN needs a note ≥ 10 chars (400)
- `POST /api/v1/documents/:id/kaprodi-discussion` | `to-kaprodi` | `signed` (PDF) — D
- `POST /api/v1/documents/:id/archive` — D or covering Sekjen Adm
- `PUT /api/v1/documents/:id/rab` — D, B, P (`document:draft`) — replace a proposal's RAB lines; totalBudget becomes their sum (US-13.1)
- `POST /api/v1/documents/:id/spj` — D, B, P — multipart receipt (JPG/PNG/WebP/PDF) + category, description, amount on an LPJ after the event (US-13.2)
- `PUT /api/v1/documents/:id/spj/:itemId` — D, B, P — fix a pending or returned item (fields and/or new file); back to PENDING
- `POST /api/v1/documents/:id/spj/:itemId/verify` — covering Sekjen Keu (`spj:verify`) — APPROVE or RETURN with note
- `GET /api/v1/documents/:id/spj/:itemId/file` — `document:view` — download the receipt

## Authorization
- Rules live in one table, `src/policy/domain/policy.ts` (`can(actor, action, scope)`), unit tested.
- The actor also carries `verifiedStudent` (an APPROVED StudentVerification), `membership.departmentCode` and `membership.biroCode` (US-23), so the
  department services (EP-15 … 24) check "Mahasiswa TC" and "Fungsionaris <DEPT>" without new scope sources
  (`aspiration:manage` = department code `SW`, `competition:manage` = `RT`, `community:manage` = `STI`, `merch:*` = `EDD` (+ Sekjen Keu for `merch:report`, Kadep/Sekdep only for `merch:deposit`), `internal-event:*` = `IA` (Kadep/Sekdep only for `internal-event:publish`), `design:process` = Biro `CREATIVE_DESIGN` of `CMI` + Kadep/Sekdep CMI (`worksInCmiBiro`), `design:request` = D/B/P of the proker, `publication:process` = Biro `SOSIAL_MEDIA` + Kadep/Sekdep CMI, `publication:view` = CMI + BPH, `documentation:manage|view` = CMI + the proker's department (+ BPH to view), `gdpf:manage` = department `PERSONALIA` or the Sekjen Bidang whose kesekjenan holds that special biro (`ledSpecialBiroCodes` on the actor), `gdpf:rate` = any functionary, `gdpf:reports` = Personalia + Dept leads (`worksInPersonalia`), `audit:view` = BPH + Admin, `donation:view` = Mahasiswa TC, `donation:verify` = `SSD`, `donation:manage` = Kadep/Sekdep `SSD`, `program:*` = `SRD` (Kadep/Sekdep only for `program:publish`), `relations:view` = `EA` + BPH, `relations:manage` = `EA`; helpers `usesServices` and `worksIn`). Services that change what they return by role call
  `policy.actorFor()` + `can()` (e.g. `AspirationService.isSw`).
- `@CheckPolicy('department:overview', 'department')` on a route: `PolicyGuard` loads the actor (user +
  active membership in the active period, fresh on every request) and, if a scope source is given, the
  resource named by `:id` (404 if missing) before evaluating the rule (403 if denied).
- Scope sources: `department`, `kesekjenan`, `biro`, `proker`, `task` (proker scope + `assigneeMembershipId`, plus the meeting's `organizerMembershipId` for a next action, who may manage it; a soft-deleted proker and its tasks have no scope → 404), `document` (proker scope + `authorId` for G9, status for visibility, and whether an active Sekjen Adm/Keu covers the kesekjenan). `PolicyService.authorize(user, action, source, id, extra)` takes `extra` scope facts a route `:id` cannot carry (the meeting type from the body). `PolicyService.allows()` is the boolean form, used to filter short lists. For searches, `documentVisibility(actor)` in `policy.ts` turns `document:view` into data (`all`, `finalStages`, `departmentId`, `picMembershipId`, `kesekjenanIds`) that the repository maps to a Prisma `OR`; `policy.spec.ts` checks both agree for every role. Scopes carry
  `periodActive`, so every write rule denies past periods (G5). A malformed `:id` is a 400 in the guard,
  because guards run before `ParseUUIDPipe`. A Sekjen Bidang counts as Dept lead of the special biro in their kesekjenan.
- `OrgModule` imports `ProkerModule` (exports `ProkerService.progress`) for the overviews; proker never imports org.
- Role groups come from `src/policy/domain/role-group.ts`; position ↔ unit rules from
  `src/org/domain/position-rules.ts`. Seat uniqueness is enforced by partial unique indexes (migration
  `membership_seats`).

## Authentication
- `JwtAuthGuard` is global (`APP_GUARD` in `AuthModule`); routes opt out with `@Public()`, so a forgotten
  guard fails closed. `@CurrentUser()` gives `{ userId }`.
- Access token: HS256 JWT, 15 min, `JWT_ACCESS_SECRET` (required, ≥ 32 chars). Refresh token: 32 random
  bytes, stored as SHA-256 (high-entropy, so no slow hash needed), cookie `refresh_token`
  (`httpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`), 7 days. Rules in `src/auth/domain/refresh-token.ts`.
- Web keeps the access token in memory only (`src/lib/api.ts`); a single shared refresh request serves
  concurrent 401s and the startup restore (a duplicate refresh would look like token reuse).
