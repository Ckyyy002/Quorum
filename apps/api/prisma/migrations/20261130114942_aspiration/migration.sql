-- CreateEnum
CREATE TYPE "AspirationCategory" AS ENUM ('AKADEMIK', 'PERKULIAHAN', 'FASILITAS', 'ADMINISTRASI', 'LAINNYA');

-- CreateEnum
CREATE TYPE "AspirationStatus" AS ENUM ('RECEIVED', 'IN_PROGRESS', 'FORWARDED', 'RESOLVED', 'REJECTED');

-- AlterEnum
ALTER TYPE "AttachmentKind" ADD VALUE 'ASPIRATION';

-- DropForeignKey
ALTER TABLE "FileAttachment" DROP CONSTRAINT "FileAttachment_uploadedById_fkey";

-- AlterTable
ALTER TABLE "FileAttachment" ALTER COLUMN "uploadedById" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Aspiration" (
    "id" TEXT NOT NULL,
    "authorId" TEXT,
    "trackingCode" TEXT NOT NULL,
    "category" "AspirationCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "AspirationStatus" NOT NULL DEFAULT 'RECEIVED',
    "fileId" TEXT,
    "hiddenAt" TIMESTAMP(3),
    "hiddenReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Aspiration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AspirationResponse" (
    "id" TEXT NOT NULL,
    "aspirationId" TEXT NOT NULL,
    "status" "AspirationStatus" NOT NULL,
    "body" TEXT NOT NULL,
    "responderId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AspirationResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Aspiration_trackingCode_key" ON "Aspiration"("trackingCode");

-- CreateIndex
CREATE UNIQUE INDEX "Aspiration_fileId_key" ON "Aspiration"("fileId");

-- CreateIndex
CREATE INDEX "Aspiration_authorId_idx" ON "Aspiration"("authorId");

-- CreateIndex
CREATE INDEX "Aspiration_category_status_idx" ON "Aspiration"("category", "status");

-- CreateIndex
CREATE INDEX "AspirationResponse_aspirationId_idx" ON "AspirationResponse"("aspirationId");

-- AddForeignKey
ALTER TABLE "FileAttachment" ADD CONSTRAINT "FileAttachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Aspiration" ADD CONSTRAINT "Aspiration_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Aspiration" ADD CONSTRAINT "Aspiration_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AspirationResponse" ADD CONSTRAINT "AspirationResponse_aspirationId_fkey" FOREIGN KEY ("aspirationId") REFERENCES "Aspiration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AspirationResponse" ADD CONSTRAINT "AspirationResponse_responderId_fkey" FOREIGN KEY ("responderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
