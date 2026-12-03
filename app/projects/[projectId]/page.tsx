import { ProjectEditor } from "@/components/editor/project-editor";

export default async function ProjectPage({ params }: PageProps<"/projects/[projectId]">) {
  return <div className="shell"><ProjectEditor projectId={(await params).projectId} /></div>;
}
