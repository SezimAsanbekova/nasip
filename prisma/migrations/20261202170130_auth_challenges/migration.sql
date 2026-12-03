-- CreateEnum
CREATE TYPE "AuthChallengePurpose" AS ENUM ('admin_login', 'password_reset');

-- CreateEnum
CREATE TYPE "AuthChallengeChannel" AS ENUM ('telegram', 'sms', 'email');

-- CreateTable
CREATE TABLE "auth_challenges" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" "AuthChallengePurpose" NOT NULL,
    "channel" "AuthChallengeChannel" NOT NULL,
    "code_hash" VARCHAR(64) NOT NULL,
    "attempts_count" SMALLINT NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "ip_address" INET,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "auth_challenges_user_id_purpose_created_at_idx" ON "auth_challenges"("user_id", "purpose", "created_at");

-- CreateIndex
CREATE INDEX "auth_challenges_expires_at_idx" ON "auth_challenges"("expires_at");

-- AddForeignKey
ALTER TABLE "auth_challenges" ADD CONSTRAINT "auth_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
