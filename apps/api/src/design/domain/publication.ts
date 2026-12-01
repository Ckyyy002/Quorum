/**
 * US-23.3–23.5: publishing an approved design through Biro Sosial Media, and CMI documentation.
 * Plain TypeScript: no Nest or Prisma.
 */
import type { DesignStatus } from './design';

export const SOCIAL_PLATFORMS = ['INSTAGRAM', 'LINKEDIN', 'X', 'WEBSITE'] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const PUBLICATION_STATUSES = ['SCHEDULED', 'POSTED', 'CANCELLED'] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

type Problem = { status: 400 | 403 | 409; message: string };

/** 400 when a post is scheduled in the past (a request or a reschedule). */
export const scheduleProblem = (scheduledAt: Date, now: Date): string | null =>
  scheduledAt <= now ? 'The schedule must be in the future' : null;

/** US-23.3: only the requester publishes, only an approved (DONE) design, never in the past. */
export function publishProblem(facts: {
  isRequester: boolean;
  designStatus: DesignStatus;
  scheduledAt: Date;
  now: Date;
}): Problem | null {
  if (!facts.isRequester) {
    return { status: 403, message: 'Only the requester asks to publish the design' };
  }
  if (facts.designStatus !== 'DONE') {
    return { status: 409, message: 'Only an approved design can be published' };
  }
  const late = scheduleProblem(facts.scheduledAt, facts.now);
  return late ? { status: 400, message: late } : null;
}

/** Posting, rescheduling and cancelling happen only while the post waits for its slot (409 otherwise). */
export const waitingProblem = (status: PublicationStatus): string | null =>
  status === 'SCHEDULED' ? null : `The publication is already ${status}`;

/** US-23.4: engagement is recorded only for a post that went out. */
export const engagementProblem = (status: PublicationStatus): string | null =>
  status === 'POSTED' ? null : 'Engagement is recorded after the post is published';

/**
 * US-23.5: a documentation item is one photo or one video link (400 otherwise); when it names a design
 * request, that request must belong to the same proker.
 */
export function documentationProblem(facts: {
  hasFile: boolean;
  hasVideoLink: boolean;
  requestProkerId?: string | null;
  prokerId: string;
}): string | null {
  if (facts.hasFile === facts.hasVideoLink) return 'Give either one photo or one video link';
  if (facts.requestProkerId !== undefined && facts.requestProkerId !== facts.prokerId) {
    return 'The design request belongs to another proker';
  }
  return null;
}
