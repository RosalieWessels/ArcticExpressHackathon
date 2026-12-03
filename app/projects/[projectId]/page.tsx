import { Studio } from "@/components/studio/studio";
import { editorMode } from "@/lib/config";
import { uploadLimitBytes } from "@/lib/storage";

export const metadata = { title: "Studio" };

export default async function ProjectPage({ params }: PageProps<"/projects/[projectId]">) {
  return <Studio
    projectId={(await params).projectId}
    singleClipEdits={editorMode() === "boat"}
    maxUploadBytes={uploadLimitBytes()}
  />;
}
