"use server";

import { completeGoogleRegistration, type RegisterState } from "@/lib/auth/registration";

export async function googleRegisterAction(lang: string, prev: RegisterState, formData: FormData): Promise<RegisterState> {
  return completeGoogleRegistration(lang, prev, formData);
}
