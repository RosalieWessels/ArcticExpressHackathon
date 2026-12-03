import { ProjectEditor } from "@/components/editor/project-editor";
import { autoEditUploads } from "@/lib/config";
import { estimateCost } from "@/lib/creem/credits";
import { uploadLimitBytes } from "@/lib/storage";

export default async function ProjectPage({ params }: PageProps<"/projects/[projectId]">) {
  return <ProjectEditor
    projectId={(await params).projectId}
    autoEditCredits={autoEditUploads() ? estimateCost().credits : undefined}
    maxUploadBytes={uploadLimitBytes()}
  />;
}
