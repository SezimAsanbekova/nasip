import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { requireUser } from "@/lib/auth/user";
import { hasLocale, htmlLang } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { callEventText } from "@/lib/calls/format";
import { prisma } from "@/lib/prisma";
import { logAccess, waliAccess } from "@/lib/wali/wali";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Переписка подопечного для вали — только чтение (ТЗ 2.1). Каждый просмотр — в журнал для подопечного. */
export default function WaliChatPage({ params }: PageProps<"/[lang]/cabinet/guardian/chat/[chatId]">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <WaliChat params={params} />
    </Suspense>
  );
}

async function WaliChat({ params }: { params: Promise<{ lang: string; chatId: string }> }) {
  const { lang, chatId } = await params;
  if (!hasLocale(lang) || !UUID_RE.test(chatId)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.wali.guardian;
  const user = await requireUser(lang);

  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { id: true, match: { select: { userOneId: true, userTwoId: true } } } });
  if (!chat) notFound();
  // Вали — одного из участников, с правом читать переписку
  let wardId: string | null = null;
  let relationshipId: string | null = null;
  for (const candidate of [chat.match.userOneId, chat.match.userTwoId]) {
    const access = await waliAccess(user.id, candidate);
    if (access?.can("view_chat")) {
      wardId = candidate;
      relationshipId = access.relationshipId;
      break;
    }
  }
  if (!wardId || !relationshipId) notFound();
  await logAccess(relationshipId, "view_chat", "chat", chatId);

  const [people, messages] = await Promise.all([
    prisma.profile.findMany({ where: { userId: { in: [chat.match.userOneId, chat.match.userTwoId] } }, select: { userId: true, firstName: true } }),
    prisma.message.findMany({
      where: { chatId, deletedAt: null, moderationStatus: "approved", OR: [{ type: "text" }, { type: "system", body: { startsWith: "call:" } }] },
      orderBy: { sequenceNumber: "asc" },
      take: 300,
      select: { id: true, senderUserId: true, body: true, createdAt: true },
    }),
  ]);
  const name = (id: string | null) => people.find((p) => p.userId === id)?.firstName ?? "";
  const time = new Intl.DateTimeFormat(htmlLang[lang], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bishkek" });

  return (
    <div className="space-y-3">
      <Link href={`/${lang}/cabinet/guardian/${wardId}`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">
        ← {name(wardId)}
      </Link>
      <section className="overflow-hidden rounded-[1.75rem] bg-[linear-gradient(180deg,var(--color-cream),var(--color-blush))] ring-1 ring-line">
        <header className="border-b border-line bg-white/90 px-5 py-3">
          <p className="font-display text-lg font-bold text-navy">
            {name(chat.match.userOneId)} · {name(chat.match.userTwoId)}
          </p>
          <p className="text-xs text-muted">{t.readonly}</p>
        </header>
        <div className="max-h-[70vh] space-y-1.5 overflow-y-auto px-4 py-4 sm:px-5">
          {messages.length === 0 ? <p className="py-10 text-center text-sm text-muted">—</p> : null}
          {messages.map((m) => {
            const call = callEventText(m.body, dict.calls.chatEvent);
            if (call) {
              return (
                <p key={m.id} className="my-2 text-center">
                  <span className="inline-flex rounded-full bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-navy/75 ring-1 ring-line">
                    📹 {call} · {time.format(m.createdAt)}
                  </span>
                </p>
              );
            }
            const ward = m.senderUserId === wardId;
            return (
              <div key={m.id} className={`flex ${ward ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[80%] rounded-3xl px-4 py-2.5 text-[0.95rem] leading-snug [overflow-wrap:anywhere] whitespace-pre-wrap shadow-sm ${ward ? "rounded-br-lg bg-rose-btn text-white" : "rounded-bl-lg bg-white text-navy ring-1 ring-line"}`}>
                  <span className={`mb-0.5 block text-[0.65rem] font-bold ${ward ? "text-white/80" : "text-muted"}`}>{name(m.senderUserId)}</span>
                  {m.body}
                  <span className={`mt-1 block text-right text-[0.65rem] ${ward ? "text-white/75" : "text-muted"}`}>{time.format(m.createdAt)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
