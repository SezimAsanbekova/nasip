-- AlterTable
ALTER TABLE "profile_preferences" ADD COLUMN     "religiosity" VARCHAR(20);

-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "beard" VARCHAR(20),
ADD COLUMN     "children_live_together" BOOLEAN,
ADD COLUMN     "city" VARCHAR(100),
ADD COLUMN     "desired_children" VARCHAR(20),
ADD COLUMN     "draft" JSONB,
ADD COLUMN     "employment" VARCHAR(20),
ADD COLUMN     "hijab" VARCHAR(20),
ADD COLUMN     "housing" VARCHAR(20),
ADD COLUMN     "interests" VARCHAR(500),
ADD COLUMN     "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "madhab" VARCHAR(20),
ADD COLUMN     "quran_reading" VARCHAR(20),
ADD COLUMN     "wife_work" VARCHAR(20);
