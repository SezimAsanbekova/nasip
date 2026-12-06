import { ContentPage, contentPageMetadata } from "@/components/content-page";

export async function generateMetadata({ params }: PageProps<"/[lang]/terms">) {
  return contentPageMetadata("terms", (await params).lang);
}

export default async function Page({ params }: PageProps<"/[lang]/terms">) {
  return <ContentPage slug="terms" langParam={(await params).lang} />;
}
