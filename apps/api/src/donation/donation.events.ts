/** US-22.3: SSD decided a donation; the notification module emails the donor (anonymous ones too). */
export class DonationDecided {
  static readonly event = 'donation.decided';
  constructor(
    readonly driveId: string,
    readonly driveTitle: string,
    readonly amount: number,
    readonly status: 'VERIFIED' | 'REJECTED',
    readonly reason: string | null,
    readonly donor: { userId: string; name: string; email: string },
  ) {}
}
