-- CreateEnum
CREATE TYPE "GdpfAspect" AS ENUM ('PENDIDIKAN', 'KESEJAHTERAAN', 'HARMONIS', 'SUPORTIF');

-- CreateEnum
CREATE TYPE "IndicatorKind" AS ENUM ('SUBJECTIVE_360', 'OBJECTIVE');

-- CreateEnum
CREATE TYPE "RaterRelation" AS ENUM ('SUPERIOR', 'PEER', 'REPORT');

-- CreateTable
CREATE TABLE "GdpfSubValue" (
    "id" TEXT NOT NULL,
    "aspect" "GdpfAspect" NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GdpfSubValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GdpfIndicator" (
    "id" TEXT NOT NULL,
    "subValueId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" "IndicatorKind" NOT NULL,
    "weight" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GdpfIndicator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assessment" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "opensAt" TIMESTAMP(3) NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RaterAssignment" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "raterMembershipId" TEXT NOT NULL,
    "rateeMembershipId" TEXT NOT NULL,
    "relation" "RaterRelation" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RaterAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rating" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "indicatorId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rating_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GdpfSubValue_name_key" ON "GdpfSubValue"("name");

-- CreateIndex
CREATE INDEX "GdpfIndicator_subValueId_idx" ON "GdpfIndicator"("subValueId");

-- CreateIndex
CREATE UNIQUE INDEX "Assessment_name_key" ON "Assessment"("name");

-- CreateIndex
CREATE INDEX "Assessment_closesAt_idx" ON "Assessment"("closesAt");

-- CreateIndex
CREATE INDEX "RaterAssignment_raterMembershipId_idx" ON "RaterAssignment"("raterMembershipId");

-- CreateIndex
CREATE INDEX "RaterAssignment_rateeMembershipId_idx" ON "RaterAssignment"("rateeMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "RaterAssignment_assessmentId_raterMembershipId_rateeMembers_key" ON "RaterAssignment"("assessmentId", "raterMembershipId", "rateeMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "Rating_assignmentId_indicatorId_key" ON "Rating"("assignmentId", "indicatorId");

-- AddForeignKey
ALTER TABLE "GdpfIndicator" ADD CONSTRAINT "GdpfIndicator_subValueId_fkey" FOREIGN KEY ("subValueId") REFERENCES "GdpfSubValue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "Period"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaterAssignment" ADD CONSTRAINT "RaterAssignment_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaterAssignment" ADD CONSTRAINT "RaterAssignment_raterMembershipId_fkey" FOREIGN KEY ("raterMembershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaterAssignment" ADD CONSTRAINT "RaterAssignment_rateeMembershipId_fkey" FOREIGN KEY ("rateeMembershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "RaterAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_indicatorId_fkey" FOREIGN KEY ("indicatorId") REFERENCES "GdpfIndicator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: weights are relative shares inside a sub-value.
ALTER TABLE "GdpfIndicator" ADD CONSTRAINT "GdpfIndicator_weight_check" CHECK ("weight" BETWEEN 1 AND 100);

-- Hand-written: an assessment closes after it opens.
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_window_check" CHECK ("closesAt" > "opensAt");

-- Hand-written: nobody rates themselves.
ALTER TABLE "RaterAssignment" ADD CONSTRAINT "RaterAssignment_not_self_check"
  CHECK ("raterMembershipId" <> "rateeMembershipId");

-- Hand-written: 360 scores are 1–5.
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_score_check" CHECK ("score" BETWEEN 1 AND 5);
