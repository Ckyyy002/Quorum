/**
 * Emitted after a task is created or reassigned (US-4.1 AC3, US-4.2 AC1). The notification module (not
 * built yet) will email the assignee; the task module never imports the mailer (architecture rule 4).
 */
export class TaskAssigned {
  static readonly event = 'task.assigned';
  constructor(
    readonly taskId: string,
    readonly assigneeMembershipId: string,
  ) {}
}

/**
 * US-11.1: a proker's board changed. The realtime module tells every client viewing that proker to refetch; the
 * task module never imports the gateway (architecture rule 4).
 */
export class TaskChanged {
  static readonly event = 'task.changed';
  constructor(
    readonly prokerId: string,
    readonly taskId: string,
    readonly action: 'CREATE' | 'UPDATE' | 'STATUS' | 'DELETE',
  ) {}
}
