-- CreateEnum
CREATE TYPE "CompetitionCategory" AS ENUM ('CP', 'CTF', 'UIUX', 'DATA', 'BUSINESS_PLAN', 'KARYA_TULIS', 'LAINNYA');

-- CreateEnum
CREATE TYPE "CompetitionLevel" AS ENUM ('NASIONAL', 'INTERNASIONAL');

-- AlterEnum
ALTER TYPE "AttachmentKind" ADD VALUE 'POSTER';

-- CreateTable
CREATE TABLE "Competition" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "organizer" TEXT NOT NULL,
    "category" "CompetitionCategory" NOT NULL,
    "level" "CompetitionLevel" NOT NULL,
    "registrationDeadline" TIMESTAMP(3) NOT NULL,
    "fee" INTEGER NOT NULL,
    "link" TEXT NOT NULL,
    "posterFileId" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Competition_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Competition_posterFileId_key" ON "Competition"("posterFileId");

-- CreateIndex
CREATE INDEX "Competition_registrationDeadline_idx" ON "Competition"("registrationDeadline");

-- CreateIndex
CREATE INDEX "Competition_category_level_idx" ON "Competition"("category", "level");

-- AddForeignKey
ALTER TABLE "Competition" ADD CONSTRAINT "Competition_posterFileId_fkey" FOREIGN KEY ("posterFileId") REFERENCES "FileAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Competition" ADD CONSTRAINT "Competition_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Competition" ADD CONSTRAINT "Competition_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
