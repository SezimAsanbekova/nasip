"use server";

import { runPasswordReset, type ResetState } from "@/lib/auth/password-reset";

export async function passwordResetAction(lang: string, prev: ResetState, formData: FormData): Promise<ResetState> {
  return runPasswordReset(lang, prev, formData);
}
