-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED');

-- CreateTable
CREATE TABLE "StudentVerification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nrp" TEXT NOT NULL,
    "batchYear" INTEGER NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentVerification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudentVerification_status_batchYear_idx" ON "StudentVerification"("status", "batchYear");

-- CreateIndex
CREATE INDEX "StudentVerification_userId_idx" ON "StudentVerification"("userId");

-- AddForeignKey
ALTER TABLE "StudentVerification" ADD CONSTRAINT "StudentVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentVerification" ADD CONSTRAINT "StudentVerification_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written (Prisma cannot express partial indexes): a user has at most one live request, and a live
-- request's NRP belongs to one user only. REJECTED and REVOKED rows stay as history.
CREATE UNIQUE INDEX "StudentVerification_live_user_key" ON "StudentVerification"("userId")
  WHERE "status" IN ('PENDING', 'APPROVED');
CREATE UNIQUE INDEX "StudentVerification_live_nrp_key" ON "StudentVerification"("nrp")
  WHERE "status" IN ('PENDING', 'APPROVED');
