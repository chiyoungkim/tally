-- AlterTable
ALTER TABLE "people" ADD COLUMN     "gamePalaceUserId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "people_gamePalaceUserId_key" ON "people"("gamePalaceUserId");
