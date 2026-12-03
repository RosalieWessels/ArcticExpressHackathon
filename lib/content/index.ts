import { store } from "@/lib/projects/store";
import { confirmUploaded, signedMediaUrl } from "@/lib/storage";
import type { ContentLibraryItem, User, VideoAsset } from "@/types";

/**
 * A creator's content library: every clip and B-roll they have uploaded, across all their projects.
 * Adding a clip to another project makes a new asset record that shares the original's `objectKey`
 * (see `addClipsToProject`), so the library groups records by `objectKey` and shows each upload once.
 * Style references and finished edits are not part of it.
 */
export async function listContentLibrary(user: User): Promise<ContentLibraryItem[]> {
  const projects = await store().listProjects(user.id);
  const perProject = await Promise.all(projects.map(async (project) => ({
    project,
    assets: (await store().listAssets(project.id)).filter((asset) => asset.kind === "footage"),
  })));

  type Group = { records: VideoAsset[]; projects: Map<string, string> };
  const groups = new Map<string, Group>();
  for (const { project, assets } of perProject) {
    for (const asset of assets) {
      const group: Group = groups.get(asset.objectKey) ?? { records: [], projects: new Map() };
      group.records.push(asset);
      group.projects.set(project.id, project.title);
      groups.set(asset.objectKey, group);
    }
  }

  const items = await Promise.all([...groups.values()].map(async ({ records, projects: usedIn }) => {
    // The original upload is the record no other record was copied from; fall back to the oldest.
    const original = records.find((record) => !record.sourceAssetId) ??
      [...records].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""))[0];
    const asset = await confirmUploaded(original, user.id);
    if (!asset.ready) return undefined;
    const first = usedIn.get(asset.projectId);
    const projectList = [
      ...(first ? [{ id: asset.projectId, title: first }] : []),
      ...[...usedIn].filter(([id]) => id !== asset.projectId).map(([id, title]) => ({ id, title })),
    ];
    // The library shows the original's role; each project's copy keeps its own, set in the studio.
    return { asset, url: await signedMediaUrl(asset, "GET"), projects: projectList };
  }));

  return items.filter((item): item is ContentLibraryItem => item !== undefined)
    .sort((a, b) => (b.asset.createdAt ?? "").localeCompare(a.asset.createdAt ?? ""));
}
