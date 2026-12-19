/**
 * Поиск контактов в тексте (ТЗ 3.4, 3.11): телефон, e-mail, ссылки, ники, мессенджеры.
 * Общий для анкеты и чата, без обращений к базе — можно звать и на клиенте.
 *
 * Ловит и обходы: номер через точки и слэши, цифрами-эмодзи, словами («ноль пять пять пять…»
 * по-русски и по-кыргызски), буквой «О» вместо нуля, мессенджер буквами через пробел
 * («w a t s a p p»), ник после слова «инст», «тг», «ник».
 */

// ---------------------------------------------------------------------------
// Числа словами
// ---------------------------------------------------------------------------

const NUMBER_WORDS: Record<string, number> = {
  // русский
  ноль: 0, нуль: 0, один: 1, одна: 1, одно: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9,
  десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19,
  двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90,
  сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900,
  // кыргызский
  нөл: 0, нол: 0, бир: 1, эки: 2, үч: 3, уч: 3, төрт: 4, торт: 4, беш: 5, алты: 6, жети: 7, сегиз: 8, тогуз: 9,
  он: 10, жыйырма: 20, отуз: 30, кырк: 40, элүү: 50, элуу: 50, алтымыш: 60, жетимиш: 70, сексен: 80, токсон: 90, жүз: 100, жуз: 100,
};

const WORD_ALT = Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join("|");
const NUM_TOKEN = `(?:\\d+|(?<![\\p{L}\\d])(?:${WORD_ALT})(?![\\p{L}\\d]))`;
const NUM_SEP = `[\\s,.;\\-–—/\\\\()*_|•·]+`;
/** Подряд идущие числа (цифрами и словами) с любыми разделителями, можно с «+» в начале */
const NUMBER_RUN = new RegExp(`\\+?${NUM_TOKEN}(?:${NUM_SEP}${NUM_TOKEN})*`, "giu");
const NUMBER_TOKEN = new RegExp(NUM_TOKEN, "giu");
/** Настоящая дата (день.месяц.год, год 19xx/20xx) — не телефон; «0555.12.34.56» датой не считается */
const DATE = /(?<!\d)(?:0?[1-9]|[12]\d|3[01])[./](?:0?[1-9]|1[0-2])[./](?:19|20)\d{2}(?!\d)/g;

/** «пятьсот пятьдесят пять» → 555; сотни поглощают десятки и единицы, десятки — единицы. */
function canAbsorb(group: number, value: number) {
  const rest = group % 100;
  if (group >= 100 && rest === 0) return value < 100;
  if (rest >= 20 && rest % 10 === 0) return value < 10;
  return false;
}

/** Цифры, которые записаны в отрезке: «0555 двенадцать» → «055512». */
function runDigits(run: string): { digits: string; words: boolean } {
  let digits = "";
  let words = false;
  let group: number | null = null;
  const flush = () => {
    if (group !== null) digits += String(group);
    group = null;
  };
  for (const [token] of run.replace(DATE, " ").matchAll(NUMBER_TOKEN)) {
    if (/^\d+$/.test(token)) {
      flush();
      digits += token;
      continue;
    }
    words = true;
    const value = NUMBER_WORDS[token.toLowerCase()];
    if (group !== null && canAbsorb(group, value)) group += value;
    else {
      flush();
      group = value;
    }
  }
  flush();
  return { digits, words };
}

/** Похоже на номер телефона: Кыргызстан, Казахстан/Россия, международный формат. */
const phoneShape = (digits: string) => /^(?:996\d{9}|0\d{9}|[1-9]\d{8}|[78]\d{10}|\d{11,13})$/.test(digits);

/** Отрезок с числами — телефон? */
function isPhoneRun(run: string) {
  const { digits, words } = runDigits(run);
  if (digits.length < 9) return false;
  // Как раньше: цифры через пробелы, скобки и дефисы — от 9 цифр
  if (!words && /^\+?[\d\s()-]+$/.test(run)) return true;
  return phoneShape(digits) || (words && digits.length <= 13);
}

/** Цифры-эмодзи (0️⃣), полноширинные (０) → обычные; «О» рядом с цифрами → 0. */
function normalize(text: string) {
  return text
    .replace(/(\d)️?⃣/g, "$1")
    .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xff10 + 48))
    .replace(/(?<=\d)[OoОо]|[OoОо](?=\d)/g, "0");
}

// ---------------------------------------------------------------------------
// Ссылки, ники, мессенджеры
// ---------------------------------------------------------------------------

const MESSENGERS = [
  "whats\\s?app", "whatsap", "watsapp", "watsap", "wa\\.me", "ватсап", "вотсап", "ватцап", "вацап", "уатсап", "вотс",
  "telegram", "телеграмм?", "телега", "тг", "tg", "t\\.me",
  "instagram", "insta", "inst", "ig", "инстаграмм?", "инста", "инсту", "инст",
  "tiktok", "тикток", "imo", "имо", "viber", "вайбер", "facebook", "фейсбук", "fb", "vk", "вк", "вконтакте",
  "snapchat", "snap", "снэп", "снап", "skype", "скайп",
].join("|");
const B = (s: string) => `(?<![\\p{L}\\d])(?:${s})(?![\\p{L}\\d])`;
/** Мессенджер и ник после него: «инст: aigerim_01», «тг @aigerim» */
const MESSENGER_RE = new RegExp(`${B(MESSENGERS)}(?:\\s*[:\\-–—=]?\\s*@?[A-Za-z0-9_.]{3,})?`, "giu");
/** Слово «ник» само по себе не контакт — только вместе с ником */
const NICK_RE = new RegExp(`${B("ник|nick|логин|login|username|юзернейм|юзер")}\\s*[:\\-–—=]?\\s*@?[A-Za-z0-9_.]{3,}`, "giu");
/** Для букв через пробел: длинные названия — где угодно («в w a t s a p p»), короткие — только целиком */
const LONG_MESSENGERS = MESSENGERS.split("|").filter((m) => m.replace(/\\./g, "").length >= 4).join("|");
const SPACED_HIT = new RegExp(`(?:${LONG_MESSENGERS})|^(?:${MESSENGERS})$`, "iu");
/** Буквы через пробел/точку: «w a t s a p p», «т.е.л.е.г.р.а.м» */
const SPACED = /(?<![\p{L}\d])(?:[\p{L}\d][\s.\-_*•·|]+){3,}[\p{L}\d](?![\p{L}\d])/gu;

const PATTERNS = [
  /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/gi, // e-mail
  /\b(?:https?:\/\/|www\.)\S+/gi, // ссылки
  /\b[\w-]+\.(?:com|ru|kg|kz|uz|org|net|me|io)(?:\/\S*)?\b/gi, // домены без http
  /(?:^|\s)@[\w.]{3,}/g, // @ник
  MESSENGER_RE,
  NICK_RE,
];

/** ТЗ 3.4, 3.11: контакты в тексте запрещены — вырезаем. removed — было что вырезать. */
export function stripContacts(text: string): { text: string; removed: boolean } {
  const source = normalize(text);
  let result = source.replace(SPACED, (m) => (SPACED_HIT.test(m.replace(/[^\p{L}\d]/gu, "")) ? "" : m));
  for (const pattern of PATTERNS) result = result.replace(pattern, (m) => (m.startsWith(" ") ? " " : ""));
  result = result.replace(NUMBER_RUN, (m) => (isPhoneRun(m) ? "" : m));
  result = result.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([.,!?;:])/g, "$1").trim();
  return { text: result, removed: result !== source.trim() };
}

export const hasContacts = (text: string) => stripContacts(text).removed;

// ---------------------------------------------------------------------------
// Номер по частям в нескольких сообщениях
// ---------------------------------------------------------------------------

const LETTERS = /[\p{L}]/gu;

/** Сообщение-«кусочек»: почти одни числа («0555», «дальше 12 34 56»). */
export function isFragment(text: string) {
  const t = normalize(text);
  if (!t.match(NUMBER_TOKEN)) return false;
  return (t.replace(NUMBER_RUN, "").match(LETTERS)?.length ?? 0) <= 15;
}

const allDigits = (text: string) => [...normalize(text).matchAll(NUMBER_RUN)].map(([run]) => runDigits(run)).reduce((acc, r) => ({ digits: acc.digits + r.digits, words: acc.words || r.words }), { digits: "", words: false });

/**
 * Номер, разбитый на несколько сообщений подряд: «0555», потом «123456».
 * previous — последние сообщения того же автора (старые → новые).
 */
export function completesPhone(previous: string[], current: string) {
  if (!isFragment(current)) return false;
  const tail = allDigits(current);
  if (!tail.digits) return false;
  let digits = tail.digits;
  let words = tail.words;
  for (let i = previous.length - 1; i >= 0 && i >= previous.length - 4; i--) {
    if (!isFragment(previous[i])) break;
    const part = allDigits(previous[i]);
    digits = part.digits + digits;
    words ||= part.words;
    if (phoneShape(digits) || (words && digits.length >= 9 && digits.length <= 13)) return true;
  }
  return false;
}

/** Убрать из сообщения все числа (цифрами и словами) — для последнего кусочка номера. */
export function stripNumbers(text: string) {
  const result = normalize(text).replace(NUMBER_RUN, "").replace(/[ \t]{2,}/g, " ").trim();
  return result;
}
