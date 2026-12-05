"use server";

import { runLogin, type LoginState } from "@/lib/auth/staff-login";

/** Общий вход сайта: здесь входят модераторы (пароль + код из Telegram). */
export async function siteLoginAction(lang: string, prev: LoginState, formData: FormData): Promise<LoginState> {
  return runLogin("site", lang, prev, formData);
}
