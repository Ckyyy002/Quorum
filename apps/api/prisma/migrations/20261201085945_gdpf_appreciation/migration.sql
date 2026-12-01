-- CreateEnum
CREATE TYPE "AppreciationCategory" AS ENUM ('STAFF', 'BIRO_LEAD', 'KEPALA_DEPARTEMEN', 'SEKRETARIS_DEPARTEMEN');

-- CreateTable
CREATE TABLE "Appreciation" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "category" "AppreciationCategory" NOT NULL,
    "membershipId" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "overall" DOUBLE PRECISION NOT NULL,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Appreciation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Appreciation_confirmedAt_idx" ON "Appreciation"("confirmedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Appreciation_assessmentId_category_membershipId_key" ON "Appreciation"("assessmentId", "category", "membershipId");

-- AddForeignKey
ALTER TABLE "Appreciation" ADD CONSTRAINT "Appreciation_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appreciation" ADD CONSTRAINT "Appreciation_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: places start at 1.
ALTER TABLE "Appreciation" ADD CONSTRAINT "Appreciation_rank_check" CHECK ("rank" >= 1);
