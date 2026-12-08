-- Вали может войти по ссылке без почты и телефона: у такого аккаунта есть только имя
ALTER TABLE "users" DROP CONSTRAINT "users_contact_chk";
ALTER TABLE "users" ADD CONSTRAINT "users_contact_chk" CHECK ("phone" IS NOT NULL OR "email" IS NOT NULL OR "wali_name" IS NOT NULL);
