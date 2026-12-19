import { ContentPage, contentPageMetadata } from "@/components/content-page";

export async function generateMetadata({ params }: PageProps<"/[lang]/offer">) {
  return contentPageMetadata("offer", (await params).lang);
}

export default async function Page({ params }: PageProps<"/[lang]/offer">) {
  return <ContentPage slug="offer" langParam={(await params).lang} />;
}
