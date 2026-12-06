/** Телефон и e-mail в том виде, в котором они хранятся в users (E.164 и lower-case). */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+[1-9][0-9]{7,14}$/;

export function parseEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return EMAIL_RE.test(email) && email.length <= 255 ? email : null;
}

/** +996 700 123 456, 0700123456, 996700123456 → +996700123456 */
export function parsePhone(raw: string): string | null {
  let digits = raw.trim().replace(/[^\d+]/g, "");
  if (/^0\d{9}$/.test(digits)) digits = `+996${digits.slice(1)}`;
  else if (/^996\d{9}$/.test(digits)) digits = `+${digits}`;
  return PHONE_RE.test(digits) ? digits : null;
}

/** E-mail или телефон → поле поиска пользователя. */
export function parseIdentifier(raw: string): { email: string } | { phone: string } | null {
  if (raw.includes("@")) {
    const email = parseEmail(raw);
    return email ? { email } : null;
  }
  const phone = parsePhone(raw);
  return phone ? { phone } : null;
}
