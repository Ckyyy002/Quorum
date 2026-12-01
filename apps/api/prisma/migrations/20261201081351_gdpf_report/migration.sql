-- CreateTable
CREATE TABLE "ObjectiveScore" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "indicatorId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "note" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ObjectiveScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OneOnOne" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "picMembershipId" TEXT NOT NULL,
    "heldOn" TIMESTAMP(3) NOT NULL,
    "summary" TEXT NOT NULL,
    "followUp" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OneOnOne_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SemesterReport" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "scores" JSONB NOT NULL,
    "overall" DOUBLE PRECISION,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SemesterReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ObjectiveScore_assessmentId_membershipId_indicatorId_key" ON "ObjectiveScore"("assessmentId", "membershipId", "indicatorId");

-- CreateIndex
CREATE INDEX "OneOnOne_assessmentId_membershipId_idx" ON "OneOnOne"("assessmentId", "membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "SemesterReport_assessmentId_membershipId_key" ON "SemesterReport"("assessmentId", "membershipId");

-- AddForeignKey
ALTER TABLE "ObjectiveScore" ADD CONSTRAINT "ObjectiveScore_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObjectiveScore" ADD CONSTRAINT "ObjectiveScore_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObjectiveScore" ADD CONSTRAINT "ObjectiveScore_indicatorId_fkey" FOREIGN KEY ("indicatorId") REFERENCES "GdpfIndicator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OneOnOne" ADD CONSTRAINT "OneOnOne_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OneOnOne" ADD CONSTRAINT "OneOnOne_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OneOnOne" ADD CONSTRAINT "OneOnOne_picMembershipId_fkey" FOREIGN KEY ("picMembershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SemesterReport" ADD CONSTRAINT "SemesterReport_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SemesterReport" ADD CONSTRAINT "SemesterReport_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: objective scores use the same 1–5 scale as the 360 ratings.
ALTER TABLE "ObjectiveScore" ADD CONSTRAINT "ObjectiveScore_score_check" CHECK ("score" BETWEEN 1 AND 5);
