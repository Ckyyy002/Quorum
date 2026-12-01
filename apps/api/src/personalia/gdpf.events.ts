type Person = { userId: string; name: string; email: string };

/** US-24.2: an assessment was created; the notification module emails every rater how many people they rate. */
export class AssessmentCreated {
  static readonly event = 'assessment.created';
  constructor(
    readonly assessmentName: string,
    readonly opensAt: Date,
    readonly closesAt: Date,
    readonly raters: (Person & { count: number })[],
  ) {}
}
