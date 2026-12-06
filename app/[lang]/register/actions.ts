"use server";

import { runRegistration, type RegisterState } from "@/lib/auth/registration";

export async function registerAction(lang: string, prev: RegisterState, formData: FormData): Promise<RegisterState> {
  return runRegistration(lang, prev, formData);
}
