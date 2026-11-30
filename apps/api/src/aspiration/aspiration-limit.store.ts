import { Injectable } from '@nestjs/common';
import { wibYmd } from '../common/wib';
import { countOne, dailyLimitReached, type DailyCount } from './domain/aspiration';

/**
 * Aspirations sent per user today (US-16.1, 3 per WIB day). Anonymous aspirations store no author, so the
 * database cannot count them; this counter is the only link between a user and what they sent today
 * (decided by the user).
 * shortcut: kept in this process's memory, so it resets on restart and is not shared between instances. Move
 * it to Redis (with a one-day expiry) when Quorum runs on more than one instance.
 */
@Injectable()
export class AspirationLimitStore {
  private readonly sent = new Map<string, DailyCount>();

  limitReached(userId: string, now = new Date()): boolean {
    return dailyLimitReached(this.sent.get(userId), wibYmd(now));
  }

  record(userId: string, now = new Date()): void {
    this.sent.set(userId, countOne(this.sent.get(userId), wibYmd(now)));
  }
}
