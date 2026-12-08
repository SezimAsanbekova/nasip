-- AlterTable
ALTER TABLE "wali_invitations" ADD COLUMN     "invited_email" VARCHAR(255),
ALTER COLUMN "invited_phone" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "wali_invitations_invited_email_status_idx" ON "wali_invitations"("invited_email", "status");
