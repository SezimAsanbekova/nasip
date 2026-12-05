"use server";

import { runLogin, runLogout, type LoginState } from "@/lib/auth/staff-login";

export type { LoginState as AdminLoginState } from "@/lib/auth/staff-login";

/** Вход в админку — только администратор. */
export async function adminLoginAction(lang: string, prev: LoginState, formData: FormData): Promise<LoginState> {
  return runLogin("admin", lang, prev, formData);
}

export async function adminLogoutAction(lang: string) {
  await runLogout(lang);
}
