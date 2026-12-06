import { ContentPage, contentPageMetadata } from "@/components/content-page";

export async function generateMetadata({ params }: PageProps<"/[lang]/rules">) {
  return contentPageMetadata("rules", (await params).lang);
}

export default async function Page({ params }: PageProps<"/[lang]/rules">) {
  return <ContentPage slug="rules" langParam={(await params).lang} />;
}
