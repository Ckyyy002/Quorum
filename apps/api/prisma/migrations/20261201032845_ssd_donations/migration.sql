-- CreateEnum
CREATE TYPE "DriveStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "DonationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AttachmentKind" ADD VALUE 'DONATION_PROOF';
ALTER TYPE "AttachmentKind" ADD VALUE 'DISBURSEMENT_PROOF';

-- CreateTable
CREATE TABLE "DonationDrive" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "startsOn" TIMESTAMP(3) NOT NULL,
    "endsOn" TIMESTAMP(3) NOT NULL,
    "officialAccount" TEXT NOT NULL,
    "posterFileId" TEXT,
    "status" "DriveStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DonationDrive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Donation" (
    "id" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "displayName" TEXT,
    "anonymous" BOOLEAN NOT NULL DEFAULT false,
    "amount" INTEGER NOT NULL,
    "transferredOn" TIMESTAMP(3) NOT NULL,
    "proofFileId" TEXT NOT NULL,
    "status" "DonationStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Donation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Disbursement" (
    "id" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "disbursedOn" TIMESTAMP(3) NOT NULL,
    "recipient" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "proofFileId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Disbursement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DonationDrive_posterFileId_key" ON "DonationDrive"("posterFileId");

-- CreateIndex
CREATE INDEX "DonationDrive_status_endsOn_idx" ON "DonationDrive"("status", "endsOn");

-- CreateIndex
CREATE UNIQUE INDEX "Donation_proofFileId_key" ON "Donation"("proofFileId");

-- CreateIndex
CREATE INDEX "Donation_driveId_status_idx" ON "Donation"("driveId", "status");

-- CreateIndex
CREATE INDEX "Donation_donorId_idx" ON "Donation"("donorId");

-- CreateIndex
CREATE UNIQUE INDEX "Disbursement_proofFileId_key" ON "Disbursement"("proofFileId");

-- CreateIndex
CREATE INDEX "Disbursement_driveId_idx" ON "Disbursement"("driveId");

-- AddForeignKey
ALTER TABLE "DonationDrive" ADD CONSTRAINT "DonationDrive_posterFileId_fkey" FOREIGN KEY ("posterFileId") REFERENCES "FileAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DonationDrive" ADD CONSTRAINT "DonationDrive_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DonationDrive" ADD CONSTRAINT "DonationDrive_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "DonationDrive"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_proofFileId_fkey" FOREIGN KEY ("proofFileId") REFERENCES "FileAttachment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disbursement" ADD CONSTRAINT "Disbursement_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "DonationDrive"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disbursement" ADD CONSTRAINT "Disbursement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disbursement" ADD CONSTRAINT "Disbursement_proofFileId_fkey" FOREIGN KEY ("proofFileId") REFERENCES "FileAttachment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written invariants (the domain checks them too).
ALTER TABLE "DonationDrive" ADD CONSTRAINT "DonationDrive_period_check" CHECK ("endsOn" >= "startsOn");
ALTER TABLE "DonationDrive" ADD CONSTRAINT "DonationDrive_target_check" CHECK ("target" > 0);
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_amount_check" CHECK ("amount" > 0);
ALTER TABLE "Disbursement" ADD CONSTRAINT "Disbursement_amount_check" CHECK ("amount" > 0);
