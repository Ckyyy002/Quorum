-- CreateEnum
CREATE TYPE "PartnerKind" AS ENUM ('PERUSAHAAN', 'KOMUNITAS', 'ORMAWA', 'INSTANSI', 'MEDIA_PARTNER');

-- CreateEnum
CREATE TYPE "CollaborationKind" AS ENUM ('SPONSORSHIP', 'MEDIA_PARTNER', 'PEMBICARA', 'KUNJUNGAN', 'MOU');

-- CreateEnum
CREATE TYPE "CollaborationStatus" AS ENUM ('PENJAJAKAN', 'NEGOSIASI', 'DISEPAKATI', 'SELESAI', 'BATAL');

-- CreateEnum
CREATE TYPE "RelationRequestStatus" AS ENUM ('DITERIMA', 'DIPROSES', 'TERPENUHI', 'TIDAK_TERPENUHI');

-- AlterEnum
ALTER TYPE "AttachmentKind" ADD VALUE 'MOU';

-- CreateTable
CREATE TABLE "Partner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "PartnerKind" NOT NULL,
    "contactPerson" TEXT NOT NULL,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Partner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alumnus" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "batchYear" INTEGER NOT NULL,
    "company" TEXT,
    "position" TEXT,
    "field" TEXT,
    "consentToContact" BOOLEAN NOT NULL DEFAULT false,
    "contact" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Alumnus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Collaboration" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "CollaborationKind" NOT NULL,
    "status" "CollaborationStatus" NOT NULL DEFAULT 'PENJAJAKAN',
    "partnerId" TEXT,
    "alumnusId" TEXT,
    "prokerId" TEXT,
    "value" INTEGER,
    "endDate" TIMESTAMP(3),
    "mouFileId" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Collaboration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RelationRequest" (
    "id" TEXT NOT NULL,
    "prokerId" TEXT NOT NULL,
    "need" "CollaborationKind" NOT NULL,
    "description" TEXT NOT NULL,
    "deadline" TIMESTAMP(3) NOT NULL,
    "status" "RelationRequestStatus" NOT NULL DEFAULT 'DITERIMA',
    "response" TEXT,
    "collaborationId" TEXT,
    "requesterId" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RelationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Partner_name_key" ON "Partner"("name");

-- CreateIndex
CREATE INDEX "Partner_kind_idx" ON "Partner"("kind");

-- CreateIndex
CREATE INDEX "Alumnus_batchYear_idx" ON "Alumnus"("batchYear");

-- CreateIndex
CREATE UNIQUE INDEX "Collaboration_mouFileId_key" ON "Collaboration"("mouFileId");

-- CreateIndex
CREATE INDEX "Collaboration_status_endDate_idx" ON "Collaboration"("status", "endDate");

-- CreateIndex
CREATE INDEX "Collaboration_partnerId_idx" ON "Collaboration"("partnerId");

-- CreateIndex
CREATE INDEX "Collaboration_alumnusId_idx" ON "Collaboration"("alumnusId");

-- CreateIndex
CREATE INDEX "Collaboration_prokerId_idx" ON "Collaboration"("prokerId");

-- CreateIndex
CREATE INDEX "RelationRequest_prokerId_idx" ON "RelationRequest"("prokerId");

-- CreateIndex
CREATE INDEX "RelationRequest_status_deadline_idx" ON "RelationRequest"("status", "deadline");

-- AddForeignKey
ALTER TABLE "Partner" ADD CONSTRAINT "Partner_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Partner" ADD CONSTRAINT "Partner_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alumnus" ADD CONSTRAINT "Alumnus_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alumnus" ADD CONSTRAINT "Alumnus_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collaboration" ADD CONSTRAINT "Collaboration_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collaboration" ADD CONSTRAINT "Collaboration_alumnusId_fkey" FOREIGN KEY ("alumnusId") REFERENCES "Alumnus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collaboration" ADD CONSTRAINT "Collaboration_prokerId_fkey" FOREIGN KEY ("prokerId") REFERENCES "Proker"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collaboration" ADD CONSTRAINT "Collaboration_mouFileId_fkey" FOREIGN KEY ("mouFileId") REFERENCES "FileAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collaboration" ADD CONSTRAINT "Collaboration_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collaboration" ADD CONSTRAINT "Collaboration_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RelationRequest" ADD CONSTRAINT "RelationRequest_prokerId_fkey" FOREIGN KEY ("prokerId") REFERENCES "Proker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RelationRequest" ADD CONSTRAINT "RelationRequest_collaborationId_fkey" FOREIGN KEY ("collaborationId") REFERENCES "Collaboration"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RelationRequest" ADD CONSTRAINT "RelationRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RelationRequest" ADD CONSTRAINT "RelationRequest_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written invariants (the domain checks them too; these stop a bad row from any other path).
-- A collaboration has exactly one counterpart: a partner or an alumnus.
ALTER TABLE "Collaboration" ADD CONSTRAINT "Collaboration_one_counterpart_check"
  CHECK (num_nonnulls("partnerId", "alumnusId") = 1);
-- US-21.2: an alumnus contact exists only with consent.
ALTER TABLE "Alumnus" ADD CONSTRAINT "Alumnus_contact_consent_check"
  CHECK ("consentToContact" OR "contact" IS NULL);
