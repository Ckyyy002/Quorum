import { randomInt } from 'node:crypto';

/**
 * US-16 student aspirations handled by Departemen SW. Plain TypeScript: no Nest or Prisma.
 */
export const ASPIRATION_CATEGORIES = [
  'AKADEMIK',
  'PERKULIAHAN',
  'FASILITAS',
  'ADMINISTRASI',
  'LAINNYA',
] as const;
export type AspirationCategory = (typeof ASPIRATION_CATEGORIES)[number];

export const ASPIRATION_STATUSES = [
  'RECEIVED',
  'IN_PROGRESS',
  'FORWARDED',
  'RESOLVED',
  'REJECTED',
] as const;
export type AspirationStatus = (typeof ASPIRATION_STATUSES)[number];

/** The department whose functionaries handle aspirations (Department.code, unique per period). */
export const SW_DEPARTMENT_CODE = 'SW';

/**
 * US-16.2 (decided by the user): forward only; FORWARDED (to the jurusan) is optional, and an aspiration can
 * be rejected until SW forwards it. RESOLVED and REJECTED are final.
 */
const NEXT: Record<AspirationStatus, readonly AspirationStatus[]> = {
  RECEIVED: ['IN_PROGRESS', 'REJECTED'],
  IN_PROGRESS: ['FORWARDED', 'RESOLVED', 'REJECTED'],
  FORWARDED: ['RESOLVED'],
  RESOLVED: [],
  REJECTED: [],
};

export const canMove = (from: AspirationStatus, to: AspirationStatus): boolean =>
  NEXT[from].includes(to);

/** US-16.1: at most 3 aspirations per user per WIB day, anonymous ones included. */
export const MAX_DAILY_ASPIRATIONS = 3;

/** How many a user sent on `day` (a WIB `YYYY-MM-DD`); a count from an earlier day no longer matters. */
export interface DailyCount {
  day: string;
  count: number;
}

export const dailyLimitReached = (sent: DailyCount | undefined, today: string): boolean =>
  sent?.day === today && sent.count >= MAX_DAILY_ASPIRATIONS;

export const countOne = (sent: DailyCount | undefined, today: string): DailyCount => ({
  day: today,
  count: sent?.day === today ? sent.count + 1 : 1,
});

// No 0/O or 1/I/L, so a code read aloud or copied by hand is not mistaken.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * The code an author follows an aspiration with, e.g. `ASP-7KQ2-M9XD`. 31^8 ≈ 8.5e11 codes, so guessing one is
 * impractical and a clash is left to the unique index.
 */
export function trackingCode(): string {
  const chars = Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]);
  return `ASP-${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

export const TRACKING_CODE_PATTERN = /^ASP-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/;
