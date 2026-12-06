-- Регистрация только по e-mail: телефон необязателен, но у аккаунта должен быть
-- хотя бы один способ связи.
ALTER TABLE "users" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "users" ADD CONSTRAINT "users_contact_chk" CHECK ("phone" IS NOT NULL OR "email" IS NOT NULL);
