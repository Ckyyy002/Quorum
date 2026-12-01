-- CreateEnum
CREATE TYPE "DesignKind" AS ENUM ('FEED', 'STORY', 'BANNER', 'VIDEO', 'LAINNYA');

-- CreateEnum
CREATE TYPE "DesignStatus" AS ENUM ('SUBMITTED', 'ACCEPTED', 'IN_PROGRESS', 'AWAITING_APPROVAL', 'REVISION', 'DONE', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AttachmentKind" ADD VALUE 'DESIGN_BRIEF';
ALTER TYPE "AttachmentKind" ADD VALUE 'DESIGN_RESULT';

-- CreateTable
CREATE TABLE "DesignRequest" (
    "id" TEXT NOT NULL,
    "prokerId" TEXT NOT NULL,
    "kind" "DesignKind" NOT NULL,
    "brief" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "deadline" TIMESTAMP(3) NOT NULL,
    "status" "DesignStatus" NOT NULL DEFAULT 'SUBMITTED',
    "revisions" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "briefFileId" TEXT,
    "resultFileId" TEXT,
    "resultLink" TEXT,
    "designerMembershipId" TEXT,
    "requesterId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DesignRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DesignRequest_briefFileId_key" ON "DesignRequest"("briefFileId");

-- CreateIndex
CREATE UNIQUE INDEX "DesignRequest_resultFileId_key" ON "DesignRequest"("resultFileId");

-- CreateIndex
CREATE INDEX "DesignRequest_status_deadline_idx" ON "DesignRequest"("status", "deadline");

-- CreateIndex
CREATE INDEX "DesignRequest_prokerId_idx" ON "DesignRequest"("prokerId");

-- CreateIndex
CREATE INDEX "DesignRequest_requesterId_idx" ON "DesignRequest"("requesterId");

-- AddForeignKey
ALTER TABLE "DesignRequest" ADD CONSTRAINT "DesignRequest_prokerId_fkey" FOREIGN KEY ("prokerId") REFERENCES "Proker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignRequest" ADD CONSTRAINT "DesignRequest_designerMembershipId_fkey" FOREIGN KEY ("designerMembershipId") REFERENCES "Membership"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignRequest" ADD CONSTRAINT "DesignRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignRequest" ADD CONSTRAINT "DesignRequest_briefFileId_fkey" FOREIGN KEY ("briefFileId") REFERENCES "FileAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignRequest" ADD CONSTRAINT "DesignRequest_resultFileId_fkey" FOREIGN KEY ("resultFileId") REFERENCES "FileAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written invariant (the domain checks it too): at most two revisions.
ALTER TABLE "DesignRequest" ADD CONSTRAINT "DesignRequest_revisions_check" CHECK ("revisions" BETWEEN 0 AND 2);
