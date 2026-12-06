import { ContentPage, contentPageMetadata } from "@/components/content-page";

export async function generateMetadata({ params }: PageProps<"/[lang]/privacy">) {
  return contentPageMetadata("privacy", (await params).lang);
}

export default async function Page({ params }: PageProps<"/[lang]/privacy">) {
  return <ContentPage slug="privacy" langParam={(await params).lang} />;
}
