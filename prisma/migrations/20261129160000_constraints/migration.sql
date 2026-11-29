-- =====================================================================
--  Бизнес-ограничения, которые Prisma schema не умеет описывать:
--  CHECK-ограничения и триггеры. Раздел ТЗ «Обязательные ограничения PostgreSQL».
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. CHECK-ограничения
-- ---------------------------------------------------------------------

-- users: нормализованные телефон (E.164) и e-mail
ALTER TABLE "users"
  ADD CONSTRAINT "users_phone_e164_chk" CHECK ("phone" ~ '^\+[1-9][0-9]{7,14}$'),
  ADD CONSTRAINT "users_email_normalized_chk" CHECK ("email" IS NULL OR "email" = lower(btrim("email")));

-- profiles
ALTER TABLE "profiles"
  ADD CONSTRAINT "profiles_completion_percent_chk" CHECK ("completion_percent" BETWEEN 0 AND 100),
  ADD CONSTRAINT "profiles_height_cm_chk"          CHECK ("height_cm" IS NULL OR "height_cm" BETWEEN 120 AND 250),
  ADD CONSTRAINT "profiles_weight_kg_chk"          CHECK ("weight_kg" IS NULL OR "weight_kg" BETWEEN 30 AND 300),
  ADD CONSTRAINT "profiles_children_count_chk"     CHECK ("children_count" >= 0);

-- profile_preferences
ALTER TABLE "profile_preferences"
  ADD CONSTRAINT "profile_preferences_age_chk"
    CHECK ("min_age" >= 18 AND "max_age" <= 100 AND "min_age" <= "max_age"),
  ADD CONSTRAINT "profile_preferences_height_chk"
    CHECK ("min_height_cm" IS NULL OR "max_height_cm" IS NULL OR "min_height_cm" <= "max_height_cm");

-- Самому себе нельзя: симпатия, пара, избранное, скрытие, блокировка, вали
ALTER TABLE "profile_likes"   ADD CONSTRAINT "profile_likes_not_self_chk"   CHECK ("sender_user_id" <> "receiver_user_id");
-- Упорядоченная пара: исключает и пару с собой, и дубль (A,B)/(B,A)
ALTER TABLE "matches"         ADD CONSTRAINT "matches_ordered_pair_chk"     CHECK ("user_one_id" < "user_two_id");
ALTER TABLE "favorites"       ADD CONSTRAINT "favorites_not_self_chk"       CHECK ("user_id" <> "target_user_id");
ALTER TABLE "hidden_profiles" ADD CONSTRAINT "hidden_profiles_not_self_chk" CHECK ("user_id" <> "target_user_id");
ALTER TABLE "user_blocks"     ADD CONSTRAINT "user_blocks_not_self_chk"     CHECK ("blocker_user_id" <> "blocked_user_id");
ALTER TABLE "wali_relationships" ADD CONSTRAINT "wali_relationships_not_self_chk" CHECK ("ward_user_id" <> "wali_user_id");
ALTER TABLE "success_stories" ADD CONSTRAINT "success_stories_distinct_users_chk"
  CHECK ("first_user_id" IS NULL OR "second_user_id" IS NULL OR "first_user_id" <> "second_user_id");

-- messages: максимум 1000 символов, пустые запрещены
ALTER TABLE "messages" ADD CONSTRAINT "messages_body_length_chk"
  CHECK (char_length("body") BETWEEN 1 AND 1000);

-- Видеозвонки
ALTER TABLE "video_calls"
  ADD CONSTRAINT "video_calls_not_self_chk"     CHECK ("initiator_user_id" <> "receiver_user_id"),
  ADD CONSTRAINT "video_calls_price_chk"        CHECK ("price_amount" >= 0),
  ADD CONSTRAINT "video_calls_duration_chk"     CHECK ("duration_seconds" IS NULL OR "duration_seconds" >= 0);
ALTER TABLE "video_call_daily_usage" ADD CONSTRAINT "video_call_daily_usage_counts_chk"
  CHECK ("distinct_partners_count" >= 0 AND "calls_count" >= 0);
ALTER TABLE "video_call_daily_partners" ADD CONSTRAINT "video_call_daily_partners_not_self_chk"
  CHECK ("user_id" <> "partner_user_id");

-- Финансы: баланс не может стать отрицательным, суммы положительны
ALTER TABLE "wallets"
  ADD CONSTRAINT "wallets_balance_non_negative_chk" CHECK ("balance" >= 0),
  ADD CONSTRAINT "wallets_held_balance_chk"         CHECK ("held_balance" >= 0 AND "held_balance" <= "balance");
ALTER TABLE "wallet_transactions"   ADD CONSTRAINT "wallet_transactions_amount_chk"   CHECK ("amount" > 0);
ALTER TABLE "wallet_ledger_entries" ADD CONSTRAINT "wallet_ledger_entries_amount_chk" CHECK ("amount" > 0);
ALTER TABLE "payments"              ADD CONSTRAINT "payments_amount_chk"              CHECK ("amount" > 0);
ALTER TABLE "refunds"               ADD CONSTRAINT "refunds_amount_chk"               CHECK ("amount" > 0);
ALTER TABLE "wallet_holds"
  ADD CONSTRAINT "wallet_holds_amount_chk" CHECK ("amount" > 0),
  ADD CONSTRAINT "wallet_holds_state_chk" CHECK (
    ("status" = 'captured') = ("captured_at" IS NOT NULL AND "capture_transaction_id" IS NOT NULL)
    AND ("status" = 'released') = ("released_at" IS NOT NULL)
  );

-- Прочее
ALTER TABLE "user_violations"         ADD CONSTRAINT "user_violations_severity_chk"       CHECK ("severity" BETWEEN 1 AND 5);
ALTER TABLE "data_retention_policies" ADD CONSTRAINT "data_retention_policies_days_chk"   CHECK ("retention_days" > 0);
ALTER TABLE "landing_counters_settings" ADD CONSTRAINT "landing_counters_threshold_chk"   CHECK ("minimum_threshold" >= 0);
ALTER TABLE "support_attachments"     ADD CONSTRAINT "support_attachments_size_chk"       CHECK ("file_size_bytes" >= 0);
ALTER TABLE "data_deletion_requests"  ADD CONSTRAINT "data_deletion_requests_schedule_chk" CHECK ("scheduled_at" >= "requested_at");
ALTER TABLE "idempotency_records"     ADD CONSTRAINT "idempotency_records_expiry_chk"     CHECK ("expires_at" > "created_at");

-- ---------------------------------------------------------------------
-- 2. profile_photos: максимум 5 активных фото на анкету
--    Блокировка строки анкеты сериализует параллельные загрузки.
-- ---------------------------------------------------------------------
CREATE FUNCTION "trg_profile_photos_max_active"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  active_count integer;
BEGIN
  IF NEW."deleted_at" IS NOT NULL THEN
    RETURN NEW;
  END IF;

  PERFORM 1 FROM "profiles" WHERE "id" = NEW."profile_id" FOR UPDATE;

  SELECT count(*) INTO active_count
  FROM "profile_photos"
  WHERE "profile_id" = NEW."profile_id"
    AND "deleted_at" IS NULL
    AND "id" <> NEW."id";

  IF active_count >= 5 THEN
    RAISE EXCEPTION 'profile % already has 5 active photos', NEW."profile_id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'profile_photos_max_active_chk';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "profile_photos_max_active"
  BEFORE INSERT OR UPDATE OF "deleted_at", "profile_id" ON "profile_photos"
  FOR EACH ROW EXECUTE FUNCTION "trg_profile_photos_max_active"();

-- ---------------------------------------------------------------------
-- 3. wallet_holds: резерв нельзя списать/вернуть дважды —
--    из финального состояния переходов нет.
-- ---------------------------------------------------------------------
CREATE FUNCTION "trg_wallet_holds_transition"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" <> 'active' AND NEW."status" IS DISTINCT FROM OLD."status" THEN
    RAISE EXCEPTION 'wallet hold % is already %', OLD."id", OLD."status"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'wallet_holds_transition_chk';
  END IF;
  IF NEW."amount" <> OLD."amount" OR NEW."wallet_id" <> OLD."wallet_id" THEN
    RAISE EXCEPTION 'wallet hold amount/wallet are immutable'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "wallet_holds_transition"
  BEFORE UPDATE ON "wallet_holds"
  FOR EACH ROW EXECUTE FUNCTION "trg_wallet_holds_transition"();

-- ---------------------------------------------------------------------
-- 4. wallet_ledger_entries: двойная запись.
--    a) проводки неизменяемы;
--    b) на коммите сумма debit = сумме credit по каждой транзакции
--       (DEFERRABLE INITIALLY DEFERRED — проверка в конце транзакции БД).
-- ---------------------------------------------------------------------
CREATE FUNCTION "trg_immutable_row"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only (% is not allowed)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER "wallet_ledger_entries_immutable"
  BEFORE UPDATE OR DELETE ON "wallet_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "trg_immutable_row"();

CREATE FUNCTION "trg_wallet_ledger_balanced"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  diff bigint;
BEGIN
  SELECT COALESCE(SUM(CASE WHEN "direction" = 'debit' THEN "amount" ELSE -"amount" END), 0)
    INTO diff
  FROM "wallet_ledger_entries"
  WHERE "transaction_id" = NEW."transaction_id";

  IF diff <> 0 THEN
    RAISE EXCEPTION 'ledger for transaction % is unbalanced (debit - credit = %)', NEW."transaction_id", diff
      USING ERRCODE = 'check_violation', CONSTRAINT = 'wallet_ledger_balanced_chk';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER "wallet_ledger_balanced"
  AFTER INSERT ON "wallet_ledger_entries"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "trg_wallet_ledger_balanced"();

-- ---------------------------------------------------------------------
-- 5. audit_logs: журнал нельзя редактировать.
--    UPDATE и TRUNCATE запрещены всегда. DELETE — только фоновой задаче
--    хранения (SET LOCAL nasip.audit_retention = 'on'). Дополнительно роль
--    приложения в БД не должна иметь прав UPDATE/DELETE на эту таблицу.
-- ---------------------------------------------------------------------
CREATE FUNCTION "trg_audit_logs_protect"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('nasip.audit_retention', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_logs is append-only (% is not allowed)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER "audit_logs_protect"
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION "trg_audit_logs_protect"();

CREATE TRIGGER "audit_logs_no_truncate"
  BEFORE TRUNCATE ON "audit_logs"
  FOR EACH STATEMENT EXECUTE FUNCTION "trg_immutable_row"();

-- ---------------------------------------------------------------------
-- 6. success_stories: публикация только при действующем согласии обоих.
--    Отзыв согласия автоматически снимает историю с публикации.
-- ---------------------------------------------------------------------
CREATE FUNCTION "trg_success_stories_require_consent"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  consents integer;
BEGIN
  IF NEW."status" <> 'published' THEN
    RETURN NEW;
  END IF;

  IF NEW."first_user_id" IS NULL OR NEW."second_user_id" IS NULL THEN
    RAISE EXCEPTION 'success story % cannot be published without both participants', NEW."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'success_stories_consent_chk';
  END IF;

  SELECT count(DISTINCT "user_id") INTO consents
  FROM "success_story_consents"
  WHERE "story_id" = NEW."id"
    AND "user_id" IN (NEW."first_user_id", NEW."second_user_id")
    AND "consent_given"
    AND "revoked_at" IS NULL;

  IF consents < 2 THEN
    RAISE EXCEPTION 'success story % requires consent from both participants', NEW."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'success_stories_consent_chk';
  END IF;

  NEW."published_at" := COALESCE(NEW."published_at", now());
  RETURN NEW;
END $$;

CREATE TRIGGER "success_stories_require_consent"
  BEFORE INSERT OR UPDATE ON "success_stories"
  FOR EACH ROW EXECUTE FUNCTION "trg_success_stories_require_consent"();

CREATE FUNCTION "trg_success_story_consent_revoked"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."revoked_at" IS NOT NULL AND OLD."revoked_at" IS NULL)
     OR (OLD."consent_given" AND NOT NEW."consent_given") THEN
    UPDATE "success_stories"
       SET "status" = 'approved', "published_at" = NULL
     WHERE "id" = NEW."story_id" AND "status" = 'published';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "success_story_consent_revoked"
  AFTER UPDATE ON "success_story_consents"
  FOR EACH ROW EXECUTE FUNCTION "trg_success_story_consent_revoked"();
