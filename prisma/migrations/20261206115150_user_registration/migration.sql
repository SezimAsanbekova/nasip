-- AlterEnum
ALTER TYPE "AuthChallengePurpose" ADD VALUE 'registration';

-- Документы согласий, которые пользователь принимает при регистрации (ТЗ 3.2).
-- content_hash — sha256 опубликованного текста; при смене текста добавляется новая версия.
INSERT INTO consent_documents (id, consent_type, version, content_hash, is_required)
VALUES
  (gen_random_uuid(), 'terms_of_service', '1.0', encode(sha256(convert_to('nasip:terms_of_service:1.0', 'UTF8')), 'hex'), true),
  (gen_random_uuid(), 'privacy_policy', '1.0', encode(sha256(convert_to('nasip:privacy_policy:1.0', 'UTF8')), 'hex'), true),
  (gen_random_uuid(), 'personal_data_processing', '1.0', encode(sha256(convert_to('nasip:personal_data_processing:1.0', 'UTF8')), 'hex'), true)
ON CONFLICT (consent_type, version) DO NOTHING;
