/**
 * Начальные данные: языки, справочники, роли, настройки и feature flags.
 * Идемпотентен (upsert) — можно запускать повторно: `npx prisma db seed`.
 *
 * Значения, помеченные «предложение», взяты из рекомендаций ТЗ и требуют
 * утверждения; меняются админом в system_settings без релиза.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../lib/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const LANGUAGES = [
  { code: "ru", name: "Русский", isDefault: true, sortOrder: 1 },
  { code: "kg", name: "Кыргызча", isDefault: false, sortOrder: 2 },
];

const GENDERS = [
  { id: 1, code: "male", ru: "Мужчина", kg: "Эркек" },
  { id: 2, code: "female", ru: "Женщина", kg: "Аял" },
];

const REGIONS = [
  { code: "bishkek", ru: "Бишкек", kg: "Бишкек" },
  { code: "osh_city", ru: "Ош", kg: "Ош" },
  { code: "chuy", ru: "Чуйская область", kg: "Чүй облусу" },
  { code: "issyk_kul", ru: "Иссык-Кульская область", kg: "Ысык-Көл облусу" },
  { code: "naryn", ru: "Нарынская область", kg: "Нарын облусу" },
  { code: "talas", ru: "Таласская область", kg: "Талас облусу" },
  { code: "jalal_abad", ru: "Джалал-Абадская область", kg: "Жалал-Абад облусу" },
  { code: "osh", ru: "Ошская область", kg: "Ош облусу" },
  { code: "batken", ru: "Баткенская область", kg: "Баткен облусу" },
  { code: "abroad", ru: "За рубежом", kg: "Чет өлкөдө" },
];

const NATIONALITIES = [
  { code: "kyrgyz", ru: "Кыргыз(ка)", kg: "Кыргыз" },
  { code: "uzbek", ru: "Узбек(чка)", kg: "Өзбек" },
  { code: "kazakh", ru: "Казах(шка)", kg: "Казак" },
  { code: "tajik", ru: "Таджик(чка)", kg: "Тажик" },
  { code: "uyghur", ru: "Уйгур(ка)", kg: "Уйгур" },
  { code: "dungan", ru: "Дунганин / дунганка", kg: "Дунган" },
  { code: "turk", ru: "Турок / турчанка", kg: "Түрк" },
  { code: "tatar", ru: "Татарин / татарка", kg: "Татар" },
  { code: "other", ru: "Другая", kg: "Башка" },
];

const ROLES = [
  { code: "user", name: "Пользователь" },
  { code: "wali", name: "Вали" },
  { code: "moderator", name: "Модератор" },
  { code: "support", name: "Поддержка" },
  { code: "admin", name: "Администратор" },
  { code: "super_admin", name: "Суперадминистратор" },
] as const;

type Setting = {
  key: string;
  value: Prisma.InputJsonValue;
  type: "integer" | "boolean" | "string" | "json";
  description: string;
};

const SETTINGS: Setting[] = [
  { key: "minimum_age", value: 18, type: "integer", description: "Минимальный возраст доступа к знакомствам" },
  { key: "support_email", value: "", type: "string", description: "E-mail поддержки на странице «Поддержка» (пусто — не показывается)" },
  { key: "support_telegram", value: "", type: "string", description: "Telegram поддержки: @имя или ссылка t.me (пусто — не показывается)" },
  { key: "daily_likes_limit", value: 50, type: "integer", description: "Симпатий в сутки (предложение)" },
  { key: "daily_video_calls_limit", value: 5, type: "integer", description: "Разных собеседников по видео в сутки" },
  { key: "video_call_per_partner_daily_limit", value: 1, type: "integer", description: "Звонков одному собеседнику в сутки" },
  { key: "video_call_duration_seconds", value: 300, type: "integer", description: "Максимальная длительность звонка (ТЗ: 5 минут)" },
  { key: "video_call_price", value: 20000, type: "integer", description: "Стоимость звонка в тыйынах (200 сом)" },
  { key: "video_call_wait_seconds", value: 30, type: "integer", description: "Ожидание ответа до возврата резерва" },
  { key: "video_call_reconnect_seconds", value: 60, type: "integer", description: "Окно переподключения без расхода лимита" },
  { key: "video_call_timezone", value: "Asia/Bishkek", type: "string", description: "Часовой пояс расчёта суток" },
  { key: "message_max_length", value: 1000, type: "integer", description: "Максимальная длина сообщения" },
  { key: "message_rate_limit", value: { count: 30, windowSeconds: 60 }, type: "json", description: "Сообщений за окно (предложение)" },
  { key: "like_expiration_days", value: 30, type: "integer", description: "Срок жизни симпатии без ответа (предложение)" },
  { key: "like_decline_cooldown_days", value: 90, type: "integer", description: "Запрет повторной симпатии после отказа (предложение)" },
  { key: "chat_history_retention_months", value: 12, type: "integer", description: "Хранение истории чата" },
  { key: "profile_moderation_sla_hours", value: 24, type: "integer", description: "SLA модерации анкеты (предложение)" },
  { key: "report_auto_hide_threshold", value: 3, type: "integer", description: "Жалоб для автоскрытия анкеты (предложение)" },
  { key: "report_auto_hide_period_days", value: 7, type: "integer", description: "Период подсчёта жалоб (предложение)" },
  { key: "public_stats_minimum_count", value: 10, type: "integer", description: "Минимальный размер группы в статистике" },
  { key: "account_deletion_grace_days", value: 30, type: "integer", description: "Период отмены удаления аккаунта" },
  { key: "max_active_photos", value: 5, type: "integer", description: "Максимум активных фото (жёстко — триггер БД)" },
  // Вход в админку: код 2FA отправляется этим ботом на этот Telegram ID.
  // Значения заполняет администратор (seed создаёт пустые и не перезаписывает).
  { key: "ADMIN_TELEGRAM_BOT_TOKEN", value: "", type: "string", description: "Токен Telegram-бота для кодов входа в админку" },
  { key: "ADMIN_TELEGRAM_USER_ID", value: "", type: "string", description: "Telegram ID, на который приходят коды входа в админку" },
];

const FEATURE_FLAGS = [
  { key: "daily_candidates", name: "Кандидаты дня" },
  { key: "telegram_notifications", name: "Уведомления в Telegram" },
  { key: "video_calls", name: "Видеозвонки" },
  { key: "document_verification", name: "Верификация по документу" },
  { key: "wallet_top_up", name: "Пополнение баланса" },
];

const RETENTION_POLICIES = [
  { entityType: "messages", retentionDays: 365, strategy: "delete" },
  { entityType: "verification_files", retentionDays: 90, strategy: "delete" },
  { entityType: "rate_limit_events", retentionDays: 90, strategy: "delete" },
  { entityType: "idempotency_records", retentionDays: 2, strategy: "delete" },
  { entityType: "notifications", retentionDays: 180, strategy: "delete" },
  { entityType: "audit_logs", retentionDays: 1825, strategy: "archive" },
  { entityType: "deleted_user_profiles", retentionDays: 30, strategy: "anonymize" },
] as const;

// Фиксированные UUID — чтобы повторный seed обновлял, а не дублировал FAQ
const FAQ_CATEGORY_ID = "01930000-0000-7000-8000-00000000fa00";
const FAQ = [
  {
    id: "01930000-0000-7000-8000-00000000fa01",
    ru: {
      q: "Кто такой вали и обязательно ли его подключать?",
      a: "Вали — близкий родственник-мужчина (отец, брат, дядя), который помогает девушке в знакомстве. Он может одобрять открытие чата и видеозвонки. Подключать вали или нет — решает сама девушка.",
    },
    kg: {
      q: "Вали деген ким жана аны сөзсүз кошуу керекпи?",
      a: "Вали — таанышууда кызга жардам берген жакын эркек тууганы (атасы, агасы, таякеси). Ал чатты ачууга жана видеочалууга макулдук бере алат. Валини кошуу-кошпоону кыз өзү чечет.",
    },
  },
  {
    id: "01930000-0000-7000-8000-00000000fa02",
    ru: {
      q: "Кто увидит мои фотографии?",
      a: "Фото размыты для всех, пока симпатия не станет взаимной. Модераторы видят фото только для проверки анкеты.",
    },
    kg: {
      q: "Менин сүрөттөрүмдү ким көрөт?",
      a: "Өз ара жактыруу болмоюнча сүрөттөр баарына бүдөмүк көрүнөт. Модераторлор сүрөттү анкетаны текшерүү үчүн гана көрүшөт.",
    },
  },
  {
    id: "01930000-0000-7000-8000-00000000fa03",
    ru: {
      q: "Как проверяются анкеты?",
      a: "Каждую анкету и фото проверяет модератор — обычно в течение суток. Отметку «Проверено» получают те, кто подтвердил личность по селфи.",
    },
    kg: {
      q: "Анкеталар кантип текшерилет?",
      a: "Ар бир анкетаны жана сүрөттү модератор текшерет — адатта бир сутканын ичинде. «Текшерилген» белгисин селфи аркылуу инсандыгын ырастагандар алышат.",
    },
  },
  {
    id: "01930000-0000-7000-8000-00000000fa04",
    ru: {
      q: "Как работают видеозвонки?",
      a: "Видеозвонок доступен после взаимной симпатии (и одобрения вали, если он подключён). Звонок платный, стоимость видна заранее. Если собеседник не ответил или отклонил звонок, деньги полностью возвращаются.",
    },
    kg: {
      q: "Видеочалуулар кантип иштейт?",
      a: "Видеочалуу өз ара жактыргандан кийин жеткиликтүү (вали кошулган болсо — анын макулдугу менен). Чалуу акылуу, баасы алдын ала көрсөтүлөт. Эгер маектеш жооп бербесе же баш тартса, акча толук кайтарылат.",
    },
  },
  {
    id: "01930000-0000-7000-8000-00000000fa05",
    ru: {
      q: "Что делать, если собеседник ведёт себя неуважительно?",
      a: "Нажмите «Пожаловаться» в чате или во время звонка — звонок сразу завершится. Модератор рассмотрит жалобу, нарушителя могут ограничить или заблокировать. Вы также можете заблокировать пользователя сами.",
    },
    kg: {
      q: "Маектеш урматсыз мамиле кылса эмне кылуу керек?",
      a: "Чатта же чалуу учурунда «Арыз берүү» баскычын басыңыз — чалуу дароо токтойт. Модератор арызды карап чыгат, бузуучуну чектеп же бөгөттөп коюшу мүмкүн. Колдонуучуну өзүңүз да бөгөттөй аласыз.",
    },
  },
  {
    id: "01930000-0000-7000-8000-00000000fa06",
    ru: {
      q: "Как удалить аккаунт?",
      a: "В настройках профиля. Анкета сразу скрывается из поиска, а данные окончательно удаляются через 30 дней — за это время удаление можно отменить.",
    },
    kg: {
      q: "Аккаунтту кантип өчүрөм?",
      a: "Профилдин жөндөөлөрүнөн. Анкета издөөдөн дароо жашырылат, ал эми маалыматтар 30 күндөн кийин биротоло өчүрүлөт — ушул убакыттын ичинде өчүрүүнү жокко чыгарууга болот.",
    },
  },
];

async function seedFaq() {
  await prisma.faqCategory.upsert({
    where: { id: FAQ_CATEGORY_ID },
    update: {},
    create: {
      id: FAQ_CATEGORY_ID,
      sortOrder: 0,
      translations: {
        create: [
          { languageCode: "ru", name: "Общие вопросы" },
          { languageCode: "kg", name: "Жалпы суроолор" },
        ],
      },
    },
  });

  for (const [i, item] of FAQ.entries()) {
    await prisma.faqItem.upsert({
      where: { id: item.id },
      update: {},
      create: {
        id: item.id,
        categoryId: FAQ_CATEGORY_ID,
        sortOrder: i,
        translations: {
          create: [
            { languageCode: "ru", question: item.ru.q, answer: item.ru.a },
            { languageCode: "kg", question: item.kg.q, answer: item.kg.a },
          ],
        },
      },
    });
  }
}

type ReasonEntity = "profile" | "photo" | "verification";
/** Причины отказа модерации (предложение — админ правит справочник). «other» требует комментария. */
const REJECTION_REASONS: { code: string; entities: ReasonEntity[]; ru: string; kg: string }[] = [
  { code: "inappropriate_text", entities: ["profile"], ru: "Неприличный или оскорбительный текст", kg: "Адепсиз же кордогон текст" },
  { code: "contacts_in_text", entities: ["profile"], ru: "Контакты, соцсети или мессенджеры в тексте", kg: "Текстте байланыштар, соцтармактар же мессенджерлер" },
  { code: "false_information", entities: ["profile"], ru: "Недостоверные данные", kg: "Чындыкка дал келбеген маалымат" },
  { code: "not_for_nikah", entities: ["profile"], ru: "Цель знакомства — не никах", kg: "Таанышуунун максаты — нике эмес" },
  { code: "incomplete_profile", entities: ["profile"], ru: "Анкета заполнена не полностью", kg: "Анкета толук толтурулган эмес" },
  { code: "immodest_photo", entities: ["photo"], ru: "Нескромная одежда или поза", kg: "Адепсиз кийим же абал" },
  { code: "face_not_visible", entities: ["photo"], ru: "Лицо не видно чётко", kg: "Жүзү так көрүнбөйт" },
  { code: "other_people", entities: ["photo"], ru: "На фото есть другие люди", kg: "Сүрөттө башка адамдар бар" },
  { code: "filters_or_masks", entities: ["photo"], ru: "Фильтры или маски", kg: "Фильтрлер же маскалар" },
  { code: "not_own_photo", entities: ["photo", "verification"], ru: "Чужое фото", kg: "Башка адамдын сүрөтү" },
  { code: "low_quality", entities: ["photo", "verification"], ru: "Плохое качество изображения", kg: "Сүрөттүн сапаты начар" },
  { code: "gesture_mismatch", entities: ["verification"], ru: "Жест не совпадает с заданным", kg: "Жаңсоо берилгенге дал келбейт" },
  { code: "face_mismatch", entities: ["verification"], ru: "Лицо не совпадает с фото анкеты", kg: "Жүзү анкетадагы сүрөткө дал келбейт" },
  { code: "document_unreadable", entities: ["verification"], ru: "Документ нечитаем", kg: "Документ окулбайт" },
  { code: "other", entities: ["profile", "photo", "verification"], ru: "Другое", kg: "Башка" },
];

/**
 * Правила, политика конфиденциальности, соглашение и оферта (тексты — prisma/content/*.txt; «## » — заголовок
 * раздела). Создаются только если страницы ещё нет: правки админа в разделе «Контент»
 * повторный seed не затирает.
 */
const CONTENT_PAGES = [
  { slug: "rules", title: { ru: "Правила платформы", kg: "Платформанын эрежелери" } },
  { slug: "privacy", title: { ru: "Политика обработки персональных данных", kg: "Жеке маалыматтарды иштетүү саясаты" } },
  { slug: "terms", title: { ru: "Пользовательское соглашение", kg: "Колдонуучу келишими" } },
  { slug: "offer", title: { ru: "Публичная оферта", kg: "Ачык оферта" } },
] as const;

async function seedContentPages() {
  for (const page of CONTENT_PAGES) {
    if (await prisma.contentPage.findUnique({ where: { slug: page.slug }, select: { id: true } })) continue;
    await prisma.contentPage.create({
      data: {
        slug: page.slug,
        pageType: page.slug,
        isPublished: true,
        translations: {
          create: (["ru", "kg"] as const).map((languageCode) => ({
            languageCode,
            title: page.title[languageCode],
            content: readFileSync(join(__dirname, "content", `${page.slug}.${languageCode}.txt`), "utf8").trim(),
          })),
        },
      },
    });
  }
}

async function main() {
  for (const l of LANGUAGES) {
    await prisma.language.upsert({ where: { code: l.code }, update: {}, create: l });
  }

  for (const g of GENDERS) {
    await prisma.gender.upsert({
      where: { id: g.id },
      update: {},
      create: {
        id: g.id,
        code: g.code,
        translations: { create: [{ languageCode: "ru", name: g.ru }, { languageCode: "kg", name: g.kg }] },
      },
    });
  }

  for (const [i, r] of REGIONS.entries()) {
    await prisma.region.upsert({
      where: { code: r.code },
      update: {},
      create: {
        code: r.code,
        sortOrder: i,
        translations: { create: [{ languageCode: "ru", name: r.ru }, { languageCode: "kg", name: r.kg }] },
      },
    });
  }

  for (const [i, n] of NATIONALITIES.entries()) {
    await prisma.nationality.upsert({
      where: { code: n.code },
      update: {},
      create: {
        code: n.code,
        sortOrder: i,
        translations: { create: [{ languageCode: "ru", name: n.ru }, { languageCode: "kg", name: n.kg }] },
      },
    });
  }

  for (const r of ROLES) {
    await prisma.role.upsert({ where: { code: r.code }, update: {}, create: r });
  }

  // update: {} — повторный seed не затирает значения, изменённые админом
  for (const s of SETTINGS) {
    await prisma.systemSetting.upsert({
      where: { settingKey: s.key },
      update: {},
      create: { settingKey: s.key, settingValue: s.value, valueType: s.type, description: s.description },
    });
  }

  for (const f of FEATURE_FLAGS) {
    await prisma.featureFlag.upsert({
      where: { featureKey: f.key },
      update: {},
      create: { featureKey: f.key, name: f.name, isEnabled: false },
    });
  }

  for (const p of RETENTION_POLICIES) {
    await prisma.dataRetentionPolicy.upsert({
      where: { entityType: p.entityType },
      update: {},
      create: { entityType: p.entityType, retentionDays: p.retentionDays, deletionStrategy: p.strategy },
    });
  }

  for (const code of ["users", "matches", "marriages"] as const) {
    await prisma.landingCounterSetting.upsert({
      where: { counterCode: code },
      update: {},
      create: { counterCode: code, minimumThreshold: 100, isEnabled: false },
    });
  }

  for (const [i, r] of REJECTION_REASONS.entries()) {
    const reason = await prisma.rejectionReason.upsert({
      where: { code: r.code },
      update: {},
      create: { code: r.code, entityTypes: r.entities, sortOrder: i + 1 },
    });
    for (const languageCode of ["ru", "kg"] as const) {
      await prisma.rejectionReasonTranslation.upsert({
        where: { reasonId_languageCode: { reasonId: reason.id, languageCode } },
        update: {},
        create: { reasonId: reason.id, languageCode, name: r[languageCode] },
      });
    }
  }

  await seedFaq();
  await seedContentPages();

  console.log("Seed completed");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
