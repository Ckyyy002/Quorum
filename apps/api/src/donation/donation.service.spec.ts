import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { PolicyService } from '../policy/policy.service';
import type { UploadService } from '../upload/upload.service';
import type { DonationRepository } from './donation.repository';
import { DonationService } from './donation.service';

/** The failures the e2e tests cannot trigger on demand: a database error after a file was stored, and races. */
describe('DonationService failures', () => {
  const file = {} as Express.Multer.File;
  const openDrive = {
    title: 'Galang Dana',
    status: 'OPEN',
    startsOn: new Date(Date.now() - 86_400_000),
    endsOn: new Date(Date.now() + 86_400_000),
    posterFileId: null,
  };
  const build = (repo: Partial<Record<keyof DonationRepository, jest.Mock>>) => {
    const uploads = {
      store: jest.fn().mockResolvedValue({ id: 'f1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    const events = { emit: jest.fn() };
    const service = new DonationService(
      repo as unknown as DonationRepository,
      uploads as unknown as UploadService,
      {} as PolicyService,
      events as unknown as EventEmitter2,
    );
    return { service, uploads, events };
  };
  const dbDown = () => jest.fn().mockRejectedValue(new Error('db down'));

  it('removes the stored poster when creating the drive fails', async () => {
    // Arrange
    const { service, uploads } = build({ createDrive: dbDown() });

    // Act
    const result = service.createDrive(
      'u1',
      {
        title: 'Galang Dana',
        description: 'Bantuan logistik.',
        target: 1000,
        startsOn: '2026-12-01',
        endsOn: '2026-12-10',
        officialAccount: 'BNI 0123456789',
      },
      file,
    );

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(uploads.remove).toHaveBeenCalledWith('f1');
  });

  it('removes the stored proof when recording the donation fails', async () => {
    // Arrange
    const { service, uploads } = build({
      findDriveState: jest.fn().mockResolvedValue(openDrive),
      createDonation: dbDown(),
    });

    // Act
    const result = service.donate(
      'u1',
      'd1',
      { amount: 1000, transferredOn: '2026-01-01', displayName: 'Budi' },
      file,
    );

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(uploads.remove).toHaveBeenCalledWith('f1');
  });

  it('removes the stored proof when recording the disbursement fails', async () => {
    // Arrange
    const { service, uploads } = build({
      findDriveState: jest.fn().mockResolvedValue(openDrive),
      createDisbursement: dbDown(),
    });

    // Act
    const result = service.disburse(
      'd1',
      'u1',
      { disbursedOn: '2026-12-02', recipient: 'Posko', amount: 1000, description: 'Beras.' },
      file,
    );

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(uploads.remove).toHaveBeenCalledWith('f1');
  });

  it('answers 409 and emails nobody when the donation was decided meanwhile', async () => {
    // Arrange
    const { service, events } = build({
      findDonationState: jest.fn().mockResolvedValue({
        status: 'PENDING',
        driveId: 'd1',
        amount: 1000,
        drive: { title: 'Galang Dana' },
        donor: { id: 'u2', name: 'Budi', email: 'b@x.test' },
      }),
      decide: jest.fn().mockResolvedValue(false),
    });

    // Act
    const result = service.decide('x1', 'u1', { status: 'VERIFIED' });

    // Assert
    await expect(result).rejects.toThrow('decided already');
    expect(events.emit).not.toHaveBeenCalled();
  });
});
