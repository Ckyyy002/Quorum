import { Injectable } from '@nestjs/common';
import { isLockedOut, recentFailures } from './domain/login-attempts';

/**
 * Failed login times per IP (US-1.2 AC3).
 * shortcut: kept in this process's memory, so it resets on restart and is not shared between instances, and
 * behind a reverse proxy every client has the proxy's IP. Move it to Redis or the database and set Express
 * `trust proxy` when Quorum runs on more than one instance or behind a proxy.
 */
@Injectable()
export class LoginAttemptStore {
  private readonly failures = new Map<string, number[]>();

  isLockedOut(ip: string, now = Date.now()): boolean {
    return isLockedOut(this.failures.get(ip) ?? [], now);
  }

  recordFailure(ip: string, now = Date.now()): void {
    // Dropping expired times on every write keeps each list at most five or six entries long.
    this.failures.set(ip, [...recentFailures(this.failures.get(ip) ?? [], now), now]);
  }

  reset(ip: string): void {
    this.failures.delete(ip);
  }
}
