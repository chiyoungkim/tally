-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "occasion" TEXT;

-- CreateIndex
CREATE INDEX "expenses_occasion_idx" ON "expenses"("occasion");
