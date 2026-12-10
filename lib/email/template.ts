import "server-only";

import { LOGO_PNG_BASE64 } from "./logo";

/**
 * Письмо в стиле сайта: логотип, заголовок, текст, крупный код. Почтовые программы
 * (Gmail, Outlook, Mail) понимают только таблицы и встроенные стили — поэтому вёрстка
 * «старая», без классов и внешних CSS. Логотип вложен в письмо (cid:), а не по ссылке:
 * его видно сразу, без «показать картинки».
 */

export const LOGO_CID = "logo@nasip";

export { LOGO_PNG_BASE64 };

export type EmailContent = {
  /** Язык письма (атрибут lang) */
  lang: string;
  title: string;
  /** Абзацы перед кодом */
  intro: string[];
  /** Код подтверждения — крупно по центру */
  code?: string;
  /** Мелкий текст после кода: срок действия, «если это были не вы» */
  note?: string;
  /** Кнопка-ссылка (уведомления: «Открыть симпатии» и т.п.) */
  button?: { label: string; href: string };
  footer: { tagline: string; auto: string };
};

/** Текст SMS-варианта без префикса «Nasip: » — в письме бренд уже в шапке */
export const withoutBrand = (text: string) => text.replace(/^Nasip:\s*/, "");

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function renderEmail({ lang, title, intro, code, note, button, footer }: EmailContent) {
  const paragraphs = intro
    .map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#4a4463;">${escape(p)}</p>`)
    .join("");
  const codeBlock = code
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:10px 0 22px;">
        <tr><td align="center" style="background:#fff3f7;border:1px solid #f6d5e3;border-radius:18px;padding:22px 12px;">
          <span style="font-family:'SF Mono',Menlo,Consolas,monospace;font-size:38px;font-weight:700;letter-spacing:10px;color:#d9558b;">${escape(code)}</span>
        </td></tr>
      </table>`
    : "";
  const buttonBlock = button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px;"><tr><td style="background:#ec6a9c;border-radius:999px;">
        <a href="${escape(button.href)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">${escape(button.label)}</a>
      </td></tr></table>`
    : "";
  const noteBlock = note ? `<p style="margin:0;font-size:13px;line-height:1.6;color:#6b6480;">${escape(note)}</p>` : "";

  return `<!doctype html>
<html lang="${escape(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escape(title)}</title>
</head>
<body style="margin:0;padding:0;background:#fdeef4;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fdeef4;font-family:${FONT};">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
      <tr><td align="center" style="padding-bottom:20px;">
        <table role="presentation" cellpadding="0" cellspacing="0"><tr>
          <td style="padding-right:10px;"><img src="cid:${LOGO_CID}" width="40" height="40" alt="" style="display:block;border:0;border-radius:12px;"></td>
          <td style="font-size:26px;font-weight:700;letter-spacing:-0.5px;color:#2d2858;">Nasip</td>
        </tr></table>
      </td></tr>
      <tr><td style="background:#ffffff;border-radius:28px;padding:36px 32px;box-shadow:0 20px 50px -25px rgba(236,106,156,0.45);">
        <div style="height:4px;width:48px;background:#ec6a9c;border-radius:4px;margin-bottom:22px;"></div>
        <h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;font-weight:700;color:#1f1b3d;">${escape(title)}</h1>
        ${paragraphs}
        ${codeBlock}
        ${buttonBlock}
        ${noteBlock}
      </td></tr>
      <tr><td align="center" style="padding:22px 12px 0;">
        <p style="margin:0 0 6px;font-size:13px;font-weight:600;color:#d9558b;">${escape(footer.tagline)}</p>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#8a83a0;">${escape(footer.auto)}</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
