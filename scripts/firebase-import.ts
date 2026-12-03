// Bring videos that were uploaded straight to Firebase Storage (via the console)
// into Creator Studio, so they show up in a creator's project.
//
//   npm run firebase:import                       list videos not yet in the app
//   npm run firebase:import -- <file> --email you@example.com [--kind footage|reference] [--project <projectId>]
//
// The file is copied into users/{uid}/raw/ (or references/) and gets an asset
// record. The original stays where it was. Without --project it goes into the
// creator's "Imported videos" project.
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { adminAuth, bucket } from "../lib/firebase/admin";
import { store } from "../lib/projects/store";
import { objectKeyFor } from "../lib/storage";
import type { Project, VideoAsset } from "../types";

const videoTypes = ["video/mp4", "video/webm", "video/quicktime"];
const importedTitle = "Imported videos";

async function listLoose() {
  const [files] = await bucket().getFiles();
  const loose = files.filter((file) => !file.name.startsWith("users/") && !file.name.startsWith("demo/") && !file.name.endsWith("/"));
  if (!loose.length) return console.log("No videos waiting to be imported.");
  console.log("Videos in Storage that are not in Creator Studio yet:");
  for (const file of loose) console.log(`  ${file.name}  (${Math.round(Number(file.metadata.size) / 1024)} KB, ${file.metadata.contentType})`);
  console.log("\nImport one with: npm run firebase:import -- <file> --email <creator email> [--kind reference]");
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { email: { type: "string" }, kind: { type: "string", default: "footage" }, project: { type: "string" } },
  });
  const [path] = positionals;
  if (!path) return listLoose();
  if (!values.email) throw new Error("Add --email with the creator's sign-in email.");
  if (values.kind !== "footage" && values.kind !== "reference") throw new Error("--kind must be footage or reference.");
  const kind = values.kind;

  const source = bucket().file(path);
  const [exists] = await source.exists();
  if (!exists) throw new Error(`No file named "${path}" in Storage. Run without arguments to list them.`);
  const [metadata] = await source.getMetadata();
  const contentType = metadata.contentType ?? "";
  if (!videoTypes.includes(contentType)) throw new Error(`"${path}" is ${contentType || "an unknown type"}; expected MP4, WebM or MOV.`);

  const account = await adminAuth().getUserByEmail(values.email).catch(() => {
    throw new Error(`No account for ${values.email}. Create it on the sign-in page first.`);
  });
  const user = { id: account.uid, displayName: account.displayName || account.email || "Creator", email: account.email };
  const db = store();
  await db.ensureUser(user);

  let project: Project | undefined;
  if (values.project) {
    project = await db.getProject(values.project);
    if (!project || project.ownerId !== user.id) throw new Error(`Project ${values.project} does not belong to ${values.email}.`);
  } else {
    project = (await db.listProjects(user.id)).find((candidate) => candidate.title === importedTitle);
    if (!project) {
      project = { id: randomUUID(), ownerId: user.id, title: importedTitle, createdAt: new Date().toISOString() };
      await db.saveProject(project);
    }
  }

  const id = randomUUID();
  const asset: VideoAsset = {
    id, projectId: project.id, kind, filename: basename(path), contentType,
    objectKey: objectKeyFor(user.id, kind, id, contentType), ready: true,
  };
  await source.copy(bucket().file(asset.objectKey));
  await db.saveAsset(asset, user.id);
  console.log(`Imported ${path} as ${kind} into "${project.title}" (${project.id}) for ${values.email}.`);
  console.log(`Stored at ${asset.objectKey}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
