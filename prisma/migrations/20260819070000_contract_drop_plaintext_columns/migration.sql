-- Contract phase of the encryption-at-rest rollout: every row has already been
-- backfilled and verified (encrypt -> write -> decrypt -> compare) against its
-- plaintext counterpart. This migration removes the plaintext columns, which is
-- what actually makes the data unreadable without the encryption master key.

-- DropIndex
DROP INDEX "expenses_occasion_idx";

-- AlterTable
ALTER TABLE "expenses"
  ALTER COLUMN "descriptionEnc" SET NOT NULL,
  ALTER COLUMN "amountEnc" SET NOT NULL,
  DROP COLUMN "description",
  DROP COLUMN "amount",
  DROP COLUMN "taxAmount",
  DROP COLUMN "tipAmount",
  DROP COLUMN "receiptUrl",
  DROP COLUMN "notes",
  DROP COLUMN "occasion";

-- AlterTable
ALTER TABLE "expense_payments"
  ALTER COLUMN "amountEnc" SET NOT NULL,
  DROP COLUMN "amount";

-- AlterTable
ALTER TABLE "expense_splits"
  ALTER COLUMN "amountEnc" SET NOT NULL,
  DROP COLUMN "amount",
  DROP COLUMN "shareValue";

-- AlterTable
ALTER TABLE "expense_items"
  ALTER COLUMN "descriptionEnc" SET NOT NULL,
  ALTER COLUMN "amountEnc" SET NOT NULL,
  DROP COLUMN "description",
  DROP COLUMN "amount";

-- AlterTable
ALTER TABLE "recurring_expenses"
  ALTER COLUMN "descriptionEnc" SET NOT NULL,
  ALTER COLUMN "amountEnc" SET NOT NULL,
  ALTER COLUMN "splitTemplateEnc" SET NOT NULL,
  DROP COLUMN "description",
  DROP COLUMN "amount",
  DROP COLUMN "splitTemplate";

-- AlterTable
ALTER TABLE "settlements"
  ALTER COLUMN "amountEnc" SET NOT NULL,
  DROP COLUMN "amount",
  DROP COLUMN "note";

-- AlterTable
ALTER TABLE "audit_logs"
  ALTER COLUMN "changes" DROP NOT NULL;
