-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "isDirect" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "directKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "groups_directKey_key" ON "groups"("directKey");

-- AlterTable
ALTER TABLE "expenses" ALTER COLUMN "groupId" SET NOT NULL;

-- AlterTable
ALTER TABLE "recurring_expenses" ALTER COLUMN "groupId" SET NOT NULL;

-- AlterTable
ALTER TABLE "settlements" ALTER COLUMN "groupId" SET NOT NULL;

-- DropForeignKey
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_groupId_fkey";

-- DropForeignKey
ALTER TABLE "recurring_expenses" DROP CONSTRAINT "recurring_expenses_groupId_fkey";

-- DropForeignKey
ALTER TABLE "settlements" DROP CONSTRAINT "settlements_groupId_fkey";

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
