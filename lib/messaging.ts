import "server-only";

import { randomUUID } from "node:crypto";
import { connect, type TLSSocket } from "node:tls";
import { LOGO_CID, LOGO_PNG_BASE64, renderEmail, type EmailContent } from "@/lib/email/template";

/**
 * Доставка кодов и уведомлений пользователям. Решение заказчика: регистрация и коды
 * только по e-mail. Письма уходят напрямую через почтовый сервер (SMTP по TLS, порт 465),
 * по умолчанию Gmail: SMTP_USER — адрес, SMTP_PASS — пароль приложения Google.
 * Без сторонних сервисов и библиотек. SMS-провайдер не подключён.
 *
 * Без настроек в разработке письмо печатается в консоль dev-сервера, чтобы можно было
 * пройти регистрацию; в production без настроек доставка честно не удаётся (форма покажет ошибку).
 */

export type DeliveryChannel = "sms" | "email";

export type OutgoingMessage = {
  channel: DeliveryChannel;
  to: string;
  subject: string;
  /** Простой текст: SMS и запасной вариант письма для почтовиков без HTML */
  text: string;
  /** Оформленное письмо (lib/email/template.ts) */
  email?: EmailContent;
};

const isDev = process.env.NODE_ENV !== "production";

type SmtpConfig = { host: string; port: number; user: string; pass: string; fromName: string };

function smtpConfig(): SmtpConfig | null {
  const user = process.env.SMTP_USER?.trim();
  // Google показывает пароль приложения группами через пробел — пробелы не нужны
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, "");
  if (!user || !pass) return null;
  return {
    host: process.env.SMTP_HOST?.trim() || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT) || 465,
    user,
    pass,
    fromName: process.env.MAIL_FROM_NAME?.trim() || "Nasip",
  };
}

const b64 = (value: string) => Buffer.from(value, "utf8").toString("base64");
/** Заголовок с кириллицей (RFC 2047) */
const encodeHeader = (value: string) => `=?UTF-8?B?${b64(value)}?=`;
/** Адрес без переводов строк и угловых скобок — защита от подмены заголовков */
const cleanAddress = (value: string) => value.replace(/[\r\n<>]/g, "");

/** base64 с переносом строк по 76 символов (RFC 2045) */
const wrap = (base64: string) => base64.replace(/.{1,76}/g, "$&\r\n");

/**
 * Тело письма. С оформлением — multipart/related: внутри alternative (текст + HTML)
 * и вложенный логотип, на который HTML ссылается через cid:.
 */
function buildBody(text: string, email: EmailContent | undefined): string[] {
  if (!email) return ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", wrap(b64(text))];
  const related = `rel-${randomUUID()}`;
  const alternative = `alt-${randomUUID()}`;
  return [
    `Content-Type: multipart/related; boundary="${related}"`,
    "",
    `--${related}`,
    `Content-Type: multipart/alternative; boundary="${alternative}"`,
    "",
    `--${alternative}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap(b64(text)),
    `--${alternative}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap(b64(renderEmail(email))),
    `--${alternative}--`,
    `--${related}`,
    "Content-Type: image/png",
    "Content-Transfer-Encoding: base64",
    `Content-ID: <${LOGO_CID}>`,
    'Content-Disposition: inline; filename="nasip.png"',
    "",
    wrap(LOGO_PNG_BASE64),
    `--${related}--`,
  ];
}

function buildMessage(config: SmtpConfig, to: string, subject: string, text: string, email?: EmailContent) {
  return [
    `From: ${encodeHeader(config.fromName)} <${cleanAddress(config.user)}>`,
    `To: <${cleanAddress(to)}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomUUID()}@${config.user.split("@")[1] ?? "nasip"}>`,
    "MIME-Version: 1.0",
    ...buildBody(text, email),
  ].join("\r\n");
}

/** Минимальный SMTP-клиент: ответы сервера читаются построчно, каждая команда ждёт свой код. */
async function sendSmtp(config: SmtpConfig, { to, subject, text, email }: OutgoingMessage) {
  const socket: TLSSocket = connect({ host: config.host, port: config.port, servername: config.host });
  socket.setEncoding("utf8");
  socket.setTimeout(15_000, () => socket.destroy(new Error("SMTP timeout")));

  let buffer = "";
  const waiting: { resolve: (reply: string) => void; reject: (error: Error) => void }[] = [];
  let failure: Error | null = null;
  socket.on("data", (chunk: string) => {
    buffer += chunk;
    // Ответ закончен, когда строка вида «250 текст» (после кода — пробел, а не дефис)
    let match: RegExpMatchArray | null;
    while ((match = buffer.match(/^(?:\d{3}-[^\n]*\n)*\d{3}(?: [^\n]*)?\r?\n/))) {
      buffer = buffer.slice(match[0].length);
      waiting.shift()?.resolve(match[0]);
    }
  });
  socket.on("error", (error) => {
    failure = error;
    for (const w of waiting.splice(0)) w.reject(error);
  });

  const reply = () =>
    new Promise<string>((resolve, reject) => (failure ? reject(failure) : waiting.push({ resolve, reject })));
  const expect = async (code: string, command?: string) => {
    const pending = reply();
    if (command !== undefined) socket.write(`${command}\r\n`);
    const answer = await pending;
    if (!answer.startsWith(code)) throw new Error(`SMTP ${answer.trim().split("\n").pop()?.slice(0, 120)}`);
  };

  try {
    await expect("220");
    await expect("250", "EHLO nasip");
    await expect("235", `AUTH PLAIN ${b64(`\0${config.user}\0${config.pass}`)}`);
    await expect("250", `MAIL FROM:<${cleanAddress(config.user)}>`);
    await expect("250", `RCPT TO:<${cleanAddress(to)}>`);
    await expect("354", "DATA");
    // Строка из одной точки завершает письмо — в теле такие строки удваиваются
    await expect("250", `${buildMessage(config, to, subject, text, email).replace(/^\./gm, "..")}\r\n.`);
    socket.write("QUIT\r\n");
  } finally {
    socket.end();
  }
}

export async function deliverMessage(message: OutgoingMessage): Promise<boolean> {
  const config = message.channel === "email" ? smtpConfig() : null;
  if (config) {
    try {
      await sendSmtp(config, message);
      return true;
    } catch (error) {
      // Без адреса получателя и текста письма (в нём код)
      console.error("[messaging] email not sent:", error instanceof Error ? error.message : error);
      return false;
    }
  }

  if (isDev) {
    console.info(`\n[messaging:${message.channel}] → ${message.to}\n${message.subject}\n${message.text}\n`);
    return true;
  }
  console.error(`[messaging] ${message.channel} provider is not configured — message to user not sent`);
  return false;
}

/** +996700123456 → +996 *** ** 56; name@mail.kg → n***@mail.kg */
export function maskDestination(channel: DeliveryChannel, to: string) {
  if (channel === "sms") return `${to.slice(0, 4)} *** ** ${to.slice(-2)}`;
  const [local, domain] = to.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}
