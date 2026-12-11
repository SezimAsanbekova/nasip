import { notFound } from "next/navigation";
import { AppWelcome } from "@/components/landing/app-welcome";
import { Header } from "@/components/landing/header";
import { Hero } from "@/components/landing/hero";
import { RevealObserver } from "@/components/landing/reveal";
import { PaletteChoice } from "@/components/landing/palette-choice";
import {
  Counters,
  Faq,
  Family,
  FinalCta,
  Footer,
  HowItWorks,
  Safety,
  Stories,
  Values,
} from "@/components/landing/sections";
import { hasLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getCounters, getFaq, getStories } from "@/lib/landing/data";

export default async function LandingPage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();

  const [dict, faq, counters, stories] = await Promise.all([
    getDictionary(lang),
    getFaq(lang),
    getCounters(),
    getStories(lang),
  ]);

  // overflow-x-clip: декоративные круги фона не растягивают страницу вбок на телефоне (sticky-шапка при этом работает)
  return (
    <>
    {/* Установленное приложение (PWA) — компактный стартовый экран вместо длинной страницы */}
    <AppWelcome lang={lang} dict={dict} />
    <div className="landing min-h-screen overflow-x-clip standalone:hidden">
      <Header lang={lang} dict={dict.nav} />
      <main>
        <Hero lang={lang} dict={dict.hero} />
        <Counters lang={lang} dict={dict.counters} counters={counters} />
        <HowItWorks dict={dict.how} />
        <Values dict={dict.values} />
        <Family dict={dict.family} />
        <Safety dict={dict.safety} />
        <Stories dict={dict.stories} stories={stories} />
        <Faq dict={dict.faq} items={faq} />
        <FinalCta lang={lang} dict={dict.finalCta} />
      </main>
      <Footer lang={lang} dict={dict.footer} />
      <RevealObserver />
    </div>
    <PaletteChoice t={dict.palette} />
    </>
  );
}
