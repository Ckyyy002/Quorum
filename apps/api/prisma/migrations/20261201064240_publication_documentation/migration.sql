-- CreateEnum
CREATE TYPE "SocialPlatform" AS ENUM ('INSTAGRAM', 'LINKEDIN', 'X', 'WEBSITE');

-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('SCHEDULED', 'POSTED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "AttachmentKind" ADD VALUE 'DOCUMENTATION_PHOTO';

-- CreateTable
CREATE TABLE "Publication" (
    "id" TEXT NOT NULL,
    "designRequestId" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "caption" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "status" "PublicationStatus" NOT NULL DEFAULT 'SCHEDULED',
    "postLink" TEXT,
    "postedAt" TIMESTAMP(3),
    "reach" INTEGER,
    "likes" INTEGER,
    "comments" INTEGER,
    "requesterId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Publication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Documentation" (
    "id" TEXT NOT NULL,
    "prokerId" TEXT NOT NULL,
    "designRequestId" TEXT,
    "title" TEXT NOT NULL,
    "fileId" TEXT,
    "videoLink" TEXT,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Documentation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Publication_scheduledAt_idx" ON "Publication"("scheduledAt");

-- CreateIndex
CREATE INDEX "Publication_designRequestId_idx" ON "Publication"("designRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "Documentation_fileId_key" ON "Documentation"("fileId");

-- CreateIndex
CREATE INDEX "Documentation_prokerId_createdAt_idx" ON "Documentation"("prokerId", "createdAt");

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_designRequestId_fkey" FOREIGN KEY ("designRequestId") REFERENCES "DesignRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Documentation" ADD CONSTRAINT "Documentation_prokerId_fkey" FOREIGN KEY ("prokerId") REFERENCES "Proker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Documentation" ADD CONSTRAINT "Documentation_designRequestId_fkey" FOREIGN KEY ("designRequestId") REFERENCES "DesignRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Documentation" ADD CONSTRAINT "Documentation_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Documentation" ADD CONSTRAINT "Documentation_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: one live publication per design and platform (US-23.3); a cancelled one may be requested again.
CREATE UNIQUE INDEX "Publication_live_platform_key" ON "Publication"("designRequestId", "platform") WHERE "status" <> 'CANCELLED';

-- Hand-written: engagement numbers are counts.
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_engagement_check"
  CHECK (COALESCE("reach", 0) >= 0 AND COALESCE("likes", 0) >= 0 AND COALESCE("comments", 0) >= 0);

-- Hand-written: a documentation item is a photo or a video link, never both (the service requires one).
ALTER TABLE "Documentation" ADD CONSTRAINT "Documentation_one_media_check"
  CHECK ("fileId" IS NULL OR "videoLink" IS NULL);
