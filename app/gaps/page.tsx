import { ContentGaps } from "@/components/gaps/content-gaps";

export const metadata = { title: "Content gaps" };

export default async function GapsPage({ searchParams }: PageProps<"/gaps">) {
  const { id } = await searchParams;
  return <ContentGaps initialId={typeof id === "string" ? id : undefined} />;
}
