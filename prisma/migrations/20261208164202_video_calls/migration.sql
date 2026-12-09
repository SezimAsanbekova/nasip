-- AlterTable
ALTER TABLE "users" ADD COLUMN     "call_rules_accepted_at" TIMESTAMPTZ(6),
ADD COLUMN     "calls_with_wali_only" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "video_calls" ADD COLUMN     "last_full_at" TIMESTAMPTZ(6);

-- ТЗ 3.12 / раздел 4: длительность звонка — 5 минут (в начальных настройках было 900 с)
UPDATE "system_settings" SET "setting_value" = '300'::jsonb, "description" = 'Максимальная длительность звонка (ТЗ: 5 минут)' WHERE "setting_key" = 'video_call_duration_seconds' AND "setting_value" = '900'::jsonb;
