import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  can,
  documentVisibility,
  type Action,
  type Actor,
  type DocumentVisibility,
  type Scope,
} from './domain/policy';
import { PolicyRepository } from './policy.repository';

/** Which kind of resource a route's `:id` names, so the guard can load its scope. */
export type ScopeSource =
  'department' | 'kesekjenan' | 'biro' | 'proker' | 'task' | 'document' | 'meeting';

@Injectable()
export class PolicyService {
  constructor(private readonly repo: PolicyRepository) {}

  /** Loaded fresh on every request, so a changed or ended membership takes effect immediately (US-2.4). */
  async actorFor(userId: string): Promise<Actor> {
    const user = await this.repo.findUser(userId);
    if (!user) throw new UnauthorizedException();
    return {
      userId,
      isAdmin: user.isAdmin,
      verifiedStudent: user.verifiedStudent,
      membership: await this.repo.findActorMembership(userId),
    };
  }

  async authorize(
    userId: string,
    action: Action,
    source?: ScopeSource,
    id?: string,
    /** Facts the route's `:id` cannot carry, e.g. the meeting type from the request body. */
    extra: Scope = {},
  ): Promise<void> {
    const actor = await this.actorFor(userId);
    let scope: Scope = { ...extra };
    if (source && id) {
      // Guards run before ParseUUIDPipe, so a malformed id must be a 400 here, not a 404.
      if (!isUUID(id)) throw new BadRequestException('id must be a UUID');
      const found = await this.loadScope(source, id);
      if (!found) throw new NotFoundException(`${source} not found`);
      scope = { ...found, ...extra };
    }
    if (!can(actor, action, scope)) throw new ForbiddenException('You are not allowed to do this');
  }

  /** US-8.2, 8.4: which documents (and tracker rows) this user may see, for a SQL filter. */
  async documentVisibility(userId: string): Promise<DocumentVisibility> {
    const actor = await this.actorFor(userId);
    const group = actor.membership?.roleGroup;
    const uncovered =
      group === 'SEKJEN_ADM' || group === 'SEKJEN_KEU'
        ? await this.repo.uncoveredKesekjenanIds(group)
        : [];
    return documentVisibility(actor, uncovered);
  }

  /** The same check as a boolean, for filtering a list (a proker's documents) row by row. */
  async allows(userId: string, action: Action, source: ScopeSource, id: string): Promise<boolean> {
    const scope = await this.loadScope(source, id);
    return !!scope && can(await this.actorFor(userId), action, scope);
  }

  private loadScope(source: ScopeSource, id: string): Promise<Scope | null> {
    if (source === 'department') return this.repo.departmentScope(id);
    if (source === 'kesekjenan') return this.repo.kesekjenanScope(id);
    if (source === 'biro') return this.repo.biroScope(id);
    if (source === 'task') return this.repo.taskScope(id);
    if (source === 'document') return this.repo.documentScope(id);
    if (source === 'meeting') return this.repo.meetingScope(id);
    return this.repo.prokerScope(id);
  }
}
