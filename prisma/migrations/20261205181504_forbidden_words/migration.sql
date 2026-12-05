-- CreateEnum
CREATE TYPE "ForbiddenWordCategory" AS ENUM ('profanity', 'sexual', 'insult', 'nationalism', 'scam', 'contacts');

-- CreateEnum
CREATE TYPE "ForbiddenWordSeverity" AS ENUM ('gross', 'borderline');

-- CreateTable
CREATE TABLE "forbidden_words" (
    "id" UUID NOT NULL,
    "phrase" VARCHAR(200) NOT NULL,
    "language" VARCHAR(10),
    "category" "ForbiddenWordCategory" NOT NULL,
    "severity" "ForbiddenWordSeverity" NOT NULL DEFAULT 'gross',
    "is_regex" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "forbidden_words_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "forbidden_words_is_active_category_idx" ON "forbidden_words"("is_active", "category");

-- CreateIndex
CREATE UNIQUE INDEX "forbidden_words_phrase_language_key" ON "forbidden_words"("phrase", "language");

-- AddForeignKey
ALTER TABLE "forbidden_words" ADD CONSTRAINT "forbidden_words_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
