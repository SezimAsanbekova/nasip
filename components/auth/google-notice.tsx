"use client";

import { useSearchParams } from "next/navigation";
import { FormAlert } from "./form-kit";

/** Ответ после возврата с Google (?google=…) — например, «вход отменён». */
export function GoogleNotice({ messages }: { messages: Record<string, string> }) {
  const code = useSearchParams().get("google");
  const text = code ? messages[code] : undefined;
  return text ? (
    <div className="mt-5">
      <FormAlert id="google-error">{text}</FormAlert>
    </div>
  ) : null;
}
