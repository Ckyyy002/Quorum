import Handlebars from 'handlebars';

/**
 * Email texts. Handlebars escapes every `{{value}}`, so a proker name or meeting note typed by a member
 * cannot inject HTML into someone else's inbox. Kept as strings next to the code (not .hbs files) so the
 * build needs no asset copying.
 */
const LAYOUT = Handlebars.compile(`<!doctype html>
<html lang="id"><body style="font-family:Arial,sans-serif;color:#1f2937;max-width:560px;margin:auto">
  <p style="font-weight:bold;color:#0b3a5b">Quorum · HMTC ITS</p>
  <p>Halo {{name}},</p>
  {{{body}}}
  <p><a href="{{link}}" style="background:#0b3a5b;color:#fff;padding:8px 14px;border-radius:6px;text-decoration:none">Buka di Quorum</a></p>
  <p style="font-size:12px;color:#6b7280">Email otomatis dari Quorum. Jangan dibalas.</p>
</body></html>`);

interface Message {
  subject: string;
  body: string;
}

const MESSAGES = {
  prokerPic: {
    subject: 'Kamu menjadi PIC proker {{proker}}',
    body: '<p>Kamu ditunjuk sebagai PIC (Ketua Pelaksana) proker <b>{{proker}}</b> di {{department}}.</p>',
  },
  prokerBiro: {
    subject: 'Proker baru untuk {{biro}}: {{proker}}',
    body: '<p>Proker <b>{{proker}}</b> dibuat dan dieksekusi oleh {{biro}}.</p>',
  },
  committeeAdded: {
    subject: 'Kamu masuk kepanitiaan {{proker}}',
    body: '<p>Kamu ditambahkan ke kepanitiaan proker <b>{{proker}}</b>.</p>',
  },
  taskAssigned: {
    subject: 'Tugas baru: {{title}}',
    body: '<p>Kamu mendapat tugas <b>{{title}}</b>{{#if source}} dari {{source}}{{/if}}, tenggat <b>{{deadline}}</b>.</p>',
  },
  documentStep: {
    subject: '{{docName}}: {{headline}}',
    body: `<p><b>{{docName}}</b> (proker {{proker}}): {{headline}}.</p>
{{#if note}}<p>Catatan: {{note}}</p>{{/if}}`,
  },
  meeting: {
    subject: '{{headline}}: {{title}}',
    body: `<p>{{headline}}: <b>{{title}}</b></p>
<p>{{when}} WIB · {{durationMin}} menit · {{location}}</p>
{{#if urgentReason}}<p>Mendesak: {{urgentReason}}</p>{{/if}}
{{#if agenda.length}}<p>Agenda:</p><ol>{{#each agenda}}<li>{{topic}} — output: {{expectedOutput}}{{#if materials}} (bahan: {{materials}}){{/if}}</li>{{/each}}</ol>{{/if}}`,
  },
  minutes: {
    subject: 'Notulen {{title}}',
    body: `<p>Notulen rapat <b>{{title}}</b> sudah terbit.</p>
<p>{{summary}}</p>
{{#if decisions.length}}<p>Keputusan:</p><ul>{{#each decisions}}<li>{{text}}</li>{{/each}}</ul>{{/if}}`,
  },
  reminder: {
    subject: 'Pengingat tenggat: {{count}} hal perlu diselesaikan',
    body: `<p>Tenggat yang sudah dekat:</p>
<ul>{{#each items}}<li><a href="{{url}}">{{text}}</a></li>{{/each}}</ul>`,
  },
  verificationDecided: {
    subject: 'Verifikasi Mahasiswa TC: {{headline}}',
    body: `<p>Pengajuan verifikasi Mahasiswa TC-mu {{headline}}.</p>
{{#if reason}}<p>Alasan: {{reason}}</p>{{/if}}`,
  },
  aspirationResponded: {
    subject: 'Aspirasi "{{title}}" {{headline}}',
    body: `<p>Departemen SW menanggapi aspirasimu <b>{{title}}</b>: {{headline}}.</p>
<p>Tanggapan: {{response}}</p>`,
  },
  designStatusChanged: {
    subject: 'Desain {{prokerName}}: {{headline}}',
    body: `<p>Permintaan desain untuk proker <b>{{prokerName}}</b> {{headline}}.</p>
{{#if note}}<p>Catatan: {{note}}</p>{{/if}}`,
  },
  publicationPosted: {
    subject: 'Desain {{prokerName}} sudah tayang di {{platform}}',
    body: `<p>Biro Sosial Media sudah memublikasikan desain proker <b>{{prokerName}}</b> di {{platform}}.</p>
<p><a href="{{postLink}}">Lihat postingan</a></p>`,
  },
  assessmentCreated: {
    subject: 'Penilaian GDPF {{assessmentName}}: kamu menilai {{count}} orang',
    body: `<p>Biro Personalia membuka penilaian <b>{{assessmentName}}</b> dari {{opens}} sampai {{lastDay}}.</p>
<p>Kamu diminta mengisi penilaian 360 untuk {{count}} orang. Identitasmu tidak ditunjukkan kepada yang dinilai.</p>`,
  },
  reportPublished: {
    subject: 'Laporan GDPF {{assessmentName}} sudah terbit',
    body: `<p>Biro Personalia menerbitkan laporan penilaian <b>{{assessmentName}}</b>-mu: nilai per sub-nilai dan aspek,
komentar 360 tanpa nama penilai, dan catatan 1-on-1.</p>`,
  },
  donationDecided: {
    subject: 'Donasi {{driveTitle}}: {{headline}}',
    body: `<p>Donasimu sebesar <b>{{amount}}</b> untuk <b>{{driveTitle}}</b> {{headline}}.</p>
{{#if reason}}<p>Alasan: {{reason}}</p>{{/if}}`,
  },
  programRegistered: {
    subject: 'Pendaftaran {{programName}}: {{headline}}',
    body: `<p>Pendaftaranmu di program <b>{{programName}}</b> Departemen SRD {{headline}}.</p>`,
  },
  programDecided: {
    subject: 'Hasil seleksi {{programName}}: {{headline}}',
    body: `<p>Pendaftaranmu di program <b>{{programName}}</b> {{headline}}.</p>`,
  },
  relationRequestUpdated: {
    subject: 'Permintaan relasi {{prokerName}}: {{headline}}',
    body: `<p>Departemen EA memperbarui permintaan relasi untuk proker <b>{{prokerName}}</b>: {{headline}}.</p>
{{#if response}}<p>Catatan: {{response}}</p>{{/if}}`,
  },
  passwordReset: {
    subject: 'Atur ulang password Quorum',
    body: '<p>Ada permintaan untuk mengatur ulang password akun Quorum-mu. Link di bawah berlaku 30 menit dan hanya bisa dipakai sekali.</p><p>Kalau kamu tidak memintanya, abaikan email ini; password-mu tidak berubah.</p>',
  },
  minutesReminder: {
    subject: 'Notulen {{title}} belum terbit',
    body: '<p>Rapat <b>{{title}}</b> selesai 20 jam lalu dan notulennya belum terbit. Notulen wajib terbit paling lambat 24 jam setelah rapat selesai.</p>',
  },
} satisfies Record<string, Message>;

export type MessageKind = keyof typeof MESSAGES;

const compiled = Object.fromEntries(
  Object.entries(MESSAGES).map(([kind, m]) => [
    kind,
    // A subject is plain text, not HTML, so it is not escaped.
    {
      subject: Handlebars.compile(m.subject, { noEscape: true }),
      body: Handlebars.compile(m.body),
    },
  ]),
) as Record<MessageKind, { subject: HandlebarsTemplateDelegate; body: HandlebarsTemplateDelegate }>;

/** Subject and HTML for one recipient. */
export function render(
  kind: MessageKind,
  data: Record<string, unknown> & { name: string; link: string },
): { subject: string; html: string } {
  const t = compiled[kind];
  return {
    subject: t.subject(data),
    html: LAYOUT({ ...data, body: t.body(data) }),
  };
}

/** "Proposal Bluecamp" for the title "Bluecamp", but not "Proposal Proposal Bluecamp" when the title has it. */
export function documentName(type: string, title: string): string {
  return title.toLowerCase().startsWith(type.toLowerCase()) ? title : `${type} ${title}`;
}
