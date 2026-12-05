/**
 * Права сотрудников в админ-панели (ТЗ 2.2, матрица прав).
 * Модуль без зависимостей от сервера — используется и в меню на клиенте.
 */
export type StaffRole = "admin" | "moderator";

export type AdminSection = "dashboard" | "moderation" | "users" | "reports" | "content" | "finance" | "settings" | "audit";

const MODERATOR_SECTIONS: AdminSection[] = ["dashboard", "moderation", "users", "reports"];

export const canAccessSection = (role: StaffRole, section: AdminSection) =>
  role === "admin" || MODERATOR_SECTIONS.includes(section);

/** Действия внутри разделов, которые модератору недоступны. */
export type AdminCapability = "users.changeRole" | "users.manageStaff" | "users.revokeSessions";

export const can = (role: StaffRole, capability: AdminCapability) => role === "admin" && Boolean(capability);

export const isStaffRole = (role: string): role is StaffRole => role === "admin" || role === "moderator";

/** Адрес панели: администратор — /admin, модератор — /moderator (те же страницы). */
export const panelBase = (lang: string, role: StaffRole) => `/${lang}/${role === "admin" ? "admin" : "moderator"}`;
