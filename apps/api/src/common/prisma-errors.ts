import { Prisma } from '../generated/prisma/client';

/** True for a unique-constraint violation (P2002). Repositories use it to turn races into a clean 409. */
export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}

/** True when an update or delete found no row (P2025), so the service can answer 404 without a second read. */
export function isRecordNotFound(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025';
}
