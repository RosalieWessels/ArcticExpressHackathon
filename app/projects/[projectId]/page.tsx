import { Studio } from "@/components/studio/studio";
import { autoEditUploads } from "@/lib/config";
import { estimateCost } from "@/lib/creem/credits";
import { uploadLimitBytes } from "@/lib/storage";

export const metadata = { title: "Studio" };

export default async function ProjectPage({ params }: PageProps<"/projects/[projectId]">) {
  return <Studio
    projectId={(await params).projectId}
    autoEditCredits={autoEditUploads() ? estimateCost().credits : undefined}
    maxUploadBytes={uploadLimitBytes()}
  />;
}
