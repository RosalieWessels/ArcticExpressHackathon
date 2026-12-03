import { mockMode } from "@/lib/config";
import { demoUser } from "@/lib/firebase";
import { AppError } from "@/lib/http";
import type { CreativeProfile, JobRecord, Project, VideoAsset } from "@/types";

export const sampleVideo = "/demo/sample.mp4";

interface MockState {
  projects: Map<string, Project>;
  profiles: Map<string, CreativeProfile>;
  assets: Map<string, VideoAsset>;
  jobs: Map<string, { record: JobRecord; callbackHash: string; outputObjectKey: string }>;
  balances: Map<string, number>;
  media: Map<string, Uint8Array<ArrayBuffer>>;
  checkouts: Map<string, { userId: string; productId: string; credited: boolean }>;
}

function seed(): MockState {
  const project: Project = {
    id: "arctic-field-notes",
    ownerId: demoUser.id,
    title: "Arctic field notes",
    createdAt: new Date().toISOString(),
    creativeProfileId: "field-journal",
  };
  const profile: CreativeProfile = {
    id: "field-journal",
    ownerId: demoUser.id,
    name: "Field journal",
    description: "Observational documentary style with room for the scene to breathe.",
    traits: ["Patient pacing", "Natural sound", "Minimal titles"],
  };
  const asset: VideoAsset = {
    id: "demo-footage",
    projectId: project.id,
    kind: "footage",
    filename: "Sample footage.mp4",
    contentType: "video/mp4",
    objectKey: "demo/footage.mp4",
    ready: true,
    durationSeconds: 4,
  };
  return {
    projects: new Map([[project.id, project]]),
    profiles: new Map([[profile.id, profile]]),
    assets: new Map([[asset.id, asset]]),
    jobs: new Map(),
    balances: new Map([[demoUser.id, 40]]),
    media: new Map(),
    checkouts: new Map(),
  };
}

const processScope = globalThis as typeof globalThis & { creatorStudioV0?: MockState };

export function store() {
  if (!mockMode()) throw new AppError(501, "Firestore persistence is not wired in V0.");
  return processScope.creatorStudioV0 ??= seed();
}
