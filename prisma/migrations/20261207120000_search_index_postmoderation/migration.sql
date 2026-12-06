-- Постмодерация: анкета видна кандидатам сразу после отправки (ждёт проверки или с замечанием)
DROP INDEX IF EXISTS "profiles_search_idx";
CREATE INDEX "profiles_search_idx" ON "profiles"("gender_id", "region_id") WHERE (is_searchable AND moderation_status IN ('approved', 'pending', 'changes_requested'));
