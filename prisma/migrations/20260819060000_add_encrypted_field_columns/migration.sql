-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "descriptionEnc" TEXT,
ADD COLUMN     "amountEnc" TEXT,
ADD COLUMN     "taxAmountEnc" TEXT,
ADD COLUMN     "tipAmountEnc" TEXT,
ADD COLUMN     "receiptUrlEnc" TEXT,
ADD COLUMN     "notesEnc" TEXT,
ADD COLUMN     "occasionEnc" TEXT;

-- AlterTable
ALTER TABLE "expense_payments" ADD COLUMN     "amountEnc" TEXT;

-- AlterTable
ALTER TABLE "expense_splits" ADD COLUMN     "amountEnc" TEXT,
ADD COLUMN     "shareValueEnc" TEXT;

-- AlterTable
ALTER TABLE "expense_items" ADD COLUMN     "descriptionEnc" TEXT,
ADD COLUMN     "amountEnc" TEXT;

-- AlterTable
ALTER TABLE "recurring_expenses" ADD COLUMN     "descriptionEnc" TEXT,
ADD COLUMN     "amountEnc" TEXT,
ADD COLUMN     "splitTemplateEnc" TEXT;

-- AlterTable
ALTER TABLE "settlements" ADD COLUMN     "amountEnc" TEXT,
ADD COLUMN     "noteEnc" TEXT;

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN     "changesEnc" TEXT;
