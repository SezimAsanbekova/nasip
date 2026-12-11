-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "country_code" VARCHAR(2) NOT NULL DEFAULT 'KG';

-- CreateIndex
CREATE INDEX "profiles_country_code_idx" ON "profiles"("country_code");
