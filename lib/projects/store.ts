import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { dataMode, startingCredits } from "@/lib/config";
import { firestore } from "@/lib/firebase/admin";
import { AppError } from "@/lib/http";
import type {
  CreativeProfile, CreditCheckout, CreditTransaction, CreditTransactionKind, JobRecord, Project, User, VideoAsset,
} from "@/types";

export const sampleVideo = "/demo/sample.mp4";
/** Object key of the shared sample footage in the Storage bucket (uploaded by `npm run firebase:setup`). */
export const sampleObjectKey = "demo/sample.mp4";

export interface StoredJob {
  record: JobRecord;
  ownerId: string;
  callbackHash: string;
  outputObjectKey: string;
}

export interface CreditChange {
  userId: string;
  kind: CreditTransactionKind;
  /** Signed: positive adds credits, negative spends or removes them. */
  credits: number;
  description: string;
  reference?: string;
  /** Refuse the change (HTTP 402) if it would leave a negative balance. Used for spending. */
  requireFunds?: boolean;
}

/**
 * Persistence boundary. The memory store backs the no-credentials demo; the
 * Firestore store backs real users. Both behave the same to callers.
 *
 * Firestore layout:
 *   users/{uid}           displayName, email, credits, createdAt
 *   projects/{id}         Project
 *   profiles/{id}         CreativeProfile
 *   assets/{id}           VideoAsset (+ ownerId). objectKey points into
 *                         users/{uid}/raw|references|outputs/ in Storage
 *   users/{uid}/ledger/{id} CreditTransaction history (welcome, purchase, edit, restore, refund)
 *   jobs/{id}             JobRecord (+ ownerId, callbackHash, outputObjectKey)
 *   checkouts/{requestId} CreditCheckout (Creem credit-pack purchases)
 *   creemEvents/{id}      Creem webhook/refund IDs already handled
 */
export interface Store {
  ensureUser(user: User): Promise<void>;
  getProject(id: string): Promise<Project | undefined>;
  listProjects(ownerId: string): Promise<Project[]>;
  saveProject(project: Project): Promise<void>;
  getProfile(id: string): Promise<CreativeProfile | undefined>;
  listProfiles(ownerId: string): Promise<CreativeProfile[]>;
  saveProfile(profile: CreativeProfile): Promise<void>;
  getAsset(id: string): Promise<VideoAsset | undefined>;
  listAssets(projectId: string): Promise<VideoAsset[]>;
  saveAsset(asset: VideoAsset, ownerId: string): Promise<void>;
  deleteAsset(id: string): Promise<void>;
  getJob(id: string): Promise<StoredJob | undefined>;
  listJobs(projectId: string): Promise<JobRecord[]>;
  saveJob(job: StoredJob): Promise<void>;
  /** Atomically replace a job's record. `change` returns undefined to leave it untouched. */
  updateJob(id: string, change: (job: StoredJob) => JobRecord | undefined): Promise<{ before: StoredJob; after?: JobRecord }>;
  getBalance(userId: string): Promise<number>;
  /** Atomically applies a credit change and appends it to the ledger. Returns the new balance. */
  recordCredits(change: CreditChange): Promise<number>;
  /** Newest first. */
  listCreditTransactions(userId: string, limit: number): Promise<CreditTransaction[]>;
  getCheckout(requestId: string): Promise<CreditCheckout | undefined>;
  findCheckout(match: { checkoutId?: string; orderId?: string }): Promise<CreditCheckout | undefined>;
  saveCheckout(checkout: CreditCheckout): Promise<void>;
  deleteCheckout(requestId: string): Promise<void>;
  /** Atomically replace a checkout. `change` returns undefined to leave it untouched. */
  updateCheckout(requestId: string, change: (checkout: CreditCheckout) => CreditCheckout | undefined): Promise<CreditCheckout | undefined>;
  /** Records a Creem event ID. Returns false if it was already handled. */
  claimEvent(id: string): Promise<boolean>;
}

function insufficient(needed: number, balance: number) {
  return new AppError(402, `Insufficient production credits: this edit needs ${needed} and the balance is ${balance}. Buy a credit pack to continue.`);
}

const welcome = (user: User): CreditChange =>
  ({ userId: user.id, kind: "welcome", credits: startingCredits, description: "Welcome credits" });

const newestFirst = <T extends { createdAt: string }>(items: T[]) =>
  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

function sampleData(user: User) {
  const isDemo = user.id === "demo-creator";
  const project: Project = {
    id: isDemo ? "arctic-field-notes" : `${user.id}-arctic-field-notes`,
    ownerId: user.id,
    title: "Arctic field notes",
    createdAt: new Date(0).toISOString(),
    creativeProfileId: isDemo ? "field-journal" : `${user.id}-field-journal`,
  };
  const profile: CreativeProfile = {
    id: project.creativeProfileId!,
    ownerId: user.id,
    name: "Field journal",
    description: "Observational documentary style with room for the scene to breathe.",
    traits: ["Patient pacing", "Natural sound", "Minimal titles"],
  };
  const asset: VideoAsset = {
    id: isDemo ? "demo-footage" : `${user.id}-sample-footage`,
    projectId: project.id,
    kind: "footage",
    filename: "Sample footage.mp4",
    contentType: "video/mp4",
    objectKey: sampleObjectKey,
    ready: true,
    durationSeconds: 4,
  };
  return { project, profile, asset };
}

// ---------------------------------------------------------------- memory

interface MemoryState {
  users: Set<string>;
  projects: Map<string, Project>;
  profiles: Map<string, CreativeProfile>;
  assets: Map<string, VideoAsset>;
  jobs: Map<string, StoredJob>;
  balances: Map<string, number>;
  ledger: CreditTransaction[];
  media: Map<string, Uint8Array<ArrayBuffer>>;
  checkouts: Map<string, CreditCheckout>;
  creemEvents: Set<string>;
}

const processScope = globalThis as typeof globalThis & { creatorStudioV0?: MemoryState };

function memory(): MemoryState {
  const state = processScope.creatorStudioV0 ??= {
    users: new Set(), projects: new Map(), profiles: new Map(), assets: new Map(),
    jobs: new Map(), balances: new Map(), ledger: [], media: new Map(), checkouts: new Map(), creemEvents: new Set(),
  };
  // Hot reload keeps state created by older code; add fields introduced since then.
  state.users ??= new Set();
  state.ledger ??= [];
  state.creemEvents ??= new Set();
  return state;
}

/** Uploaded bytes for the memory demo. Only used when DATA_MODE=memory. */
export const memoryMedia = () => memory().media;

const memoryStore: Store = {
  async ensureUser(user) {
    const state = memory();
    if (state.users.has(user.id)) return;
    state.users.add(user.id);
    const { project, profile, asset } = sampleData(user);
    state.projects.set(project.id, project);
    state.profiles.set(profile.id, profile);
    state.assets.set(asset.id, asset);
    await memoryStore.recordCredits(welcome(user));
  },
  async getProject(id) { return memory().projects.get(id); },
  async listProjects(ownerId) { return newestFirst([...memory().projects.values()].filter((p) => p.ownerId === ownerId)); },
  async saveProject(project) { memory().projects.set(project.id, project); },
  async getProfile(id) { return memory().profiles.get(id); },
  async listProfiles(ownerId) { return [...memory().profiles.values()].filter((p) => p.ownerId === ownerId); },
  async saveProfile(profile) { memory().profiles.set(profile.id, profile); },
  async getAsset(id) { return memory().assets.get(id); },
  async listAssets(projectId) { return [...memory().assets.values()].filter((a) => a.projectId === projectId); },
  async saveAsset(asset) { memory().assets.set(asset.id, { ...asset }); },
  async deleteAsset(id) { memory().assets.delete(id); },
  async getJob(id) {
    const job = memory().jobs.get(id);
    return job && structuredClone(job);
  },
  async listJobs(projectId) {
    return newestFirst([...memory().jobs.values()].map((job) => structuredClone(job.record)).filter((r) => r.projectId === projectId));
  },
  async saveJob(job) { memory().jobs.set(job.record.id, structuredClone(job)); },
  async updateJob(id, change) {
    const job = memory().jobs.get(id);
    if (!job) throw new AppError(404, "Job not found.");
    const before = structuredClone(job);
    const after = change(structuredClone(job));
    if (after) job.record = structuredClone(after);
    return { before, after };
  },
  async getBalance(userId) { return memory().balances.get(userId) ?? 0; },
  async recordCredits({ requireFunds, ...change }) {
    const { balances, ledger } = memory();
    const balance = balances.get(change.userId) ?? 0;
    const balanceAfter = balance + change.credits;
    if (requireFunds && balanceAfter < 0) throw insufficient(-change.credits, balance);
    balances.set(change.userId, balanceAfter);
    ledger.push({ ...change, id: randomUUID(), balanceAfter, createdAt: new Date().toISOString() });
    return balanceAfter;
  },
  async listCreditTransactions(userId, limit) {
    return memory().ledger.filter((entry) => entry.userId === userId).slice(-limit).reverse();
  },
  async getCheckout(requestId) {
    const checkout = memory().checkouts.get(requestId);
    return checkout && { ...checkout };
  },
  async findCheckout({ checkoutId, orderId }) {
    const checkout = [...memory().checkouts.values()].find((candidate) =>
      (checkoutId && candidate.checkoutId === checkoutId) || (orderId && candidate.orderId === orderId));
    return checkout && { ...checkout };
  },
  async saveCheckout(checkout) { memory().checkouts.set(checkout.requestId, { ...checkout }); },
  async deleteCheckout(requestId) { memory().checkouts.delete(requestId); },
  async updateCheckout(requestId, change) {
    const current = memory().checkouts.get(requestId);
    const next = current && change({ ...current });
    if (next) memory().checkouts.set(requestId, { ...next });
    return next;
  },
  async claimEvent(id) {
    const { creemEvents } = memory();
    if (creemEvents.has(id)) return false;
    creemEvents.add(id);
    return true;
  },
};

// ---------------------------------------------------------------- firestore

const db = (): Firestore => {
  const scope = globalThis as typeof globalThis & { creatorStudioFirestore?: Firestore };
  if (!scope.creatorStudioFirestore) {
    const instance = firestore();
    instance.settings({ ignoreUndefinedProperties: true });
    scope.creatorStudioFirestore = instance;
  }
  return scope.creatorStudioFirestore;
};

async function read<T>(collection: string, id: string) {
  const snapshot = await db().collection(collection).doc(id).get();
  return snapshot.exists ? (snapshot.data() as T) : undefined;
}

async function query<T>(collection: string, field: string, value: string) {
  const snapshot = await db().collection(collection).where(field, "==", value).get();
  return snapshot.docs.map((doc) => doc.data() as T);
}

const toRecord = ({ ownerId: _o, callbackHash: _c, outputObjectKey: _k, ...record }: JobRecord & Partial<StoredJob>) =>
  record as JobRecord;
const toStoredJob = (doc: JobRecord & Omit<StoredJob, "record">): StoredJob =>
  ({ record: toRecord(doc), ownerId: doc.ownerId, callbackHash: doc.callbackHash, outputObjectKey: doc.outputObjectKey });
const stripOwner = <T>({ ownerId: _o, ...rest }: T & { ownerId?: string }) => rest as T;

const firestoreStore: Store = {
  async ensureUser(user) {
    const ref = db().collection("users").doc(user.id);
    const created = await db().runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return false;
      tx.set(ref, { displayName: user.displayName, email: user.email, credits: 0, createdAt: new Date().toISOString() });
      return true;
    });
    if (!created) return;
    await firestoreStore.recordCredits(welcome(user));
    const { project, profile, asset } = sampleData(user);
    await Promise.all([firestoreStore.saveProject(project), firestoreStore.saveProfile(profile), firestoreStore.saveAsset(asset, user.id)]);
  },
  getProject: (id) => read<Project>("projects", id),
  async listProjects(ownerId) { return newestFirst(await query<Project>("projects", "ownerId", ownerId)); },
  async saveProject(project) { await db().collection("projects").doc(project.id).set(project); },
  getProfile: (id) => read<CreativeProfile>("profiles", id),
  listProfiles: (ownerId) => query<CreativeProfile>("profiles", "ownerId", ownerId),
  async saveProfile(profile) { await db().collection("profiles").doc(profile.id).set(profile); },
  async getAsset(id) {
    const asset = await read<VideoAsset & { ownerId?: string }>("assets", id);
    return asset && stripOwner(asset);
  },
  async listAssets(projectId) {
    return (await query<VideoAsset & { ownerId?: string }>("assets", "projectId", projectId)).map(stripOwner);
  },
  async saveAsset(asset, ownerId) { await db().collection("assets").doc(asset.id).set({ ...asset, ownerId }); },
  async deleteAsset(id) { await db().collection("assets").doc(id).delete(); },
  async getJob(id) {
    const doc = await read<JobRecord & Omit<StoredJob, "record">>("jobs", id);
    return doc && toStoredJob(doc);
  },
  async listJobs(projectId) {
    return newestFirst((await query<JobRecord & Partial<StoredJob>>("jobs", "projectId", projectId)).map(toRecord));
  },
  async saveJob({ record, ...secrets }) { await db().collection("jobs").doc(record.id).set({ ...record, ...secrets }); },
  async updateJob(id, change) {
    const ref = db().collection("jobs").doc(id);
    return db().runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new AppError(404, "Job not found.");
      const before = toStoredJob(snapshot.data() as JobRecord & Omit<StoredJob, "record">);
      const after = change(structuredClone(before));
      // Replace the whole record so fields like `result` are written exactly.
      if (after) tx.set(ref, { ...after, ownerId: before.ownerId, callbackHash: before.callbackHash, outputObjectKey: before.outputObjectKey });
      return { before, after };
    });
  },
  async getBalance(userId) { return (await read<{ credits?: number }>("users", userId))?.credits ?? 0; },
  async recordCredits({ requireFunds, ...change }) {
    const user = db().collection("users").doc(change.userId);
    const entry = user.collection("ledger").doc();
    return db().runTransaction(async (tx) => {
      const balance = ((await tx.get(user)).data()?.credits as number | undefined) ?? 0;
      const balanceAfter = balance + change.credits;
      if (requireFunds && balanceAfter < 0) throw insufficient(-change.credits, balance);
      tx.set(user, { credits: balanceAfter }, { merge: true });
      tx.set(entry, { ...change, id: entry.id, balanceAfter, createdAt: new Date().toISOString() });
      return balanceAfter;
    });
  },
  async listCreditTransactions(userId, limit) {
    const snapshot = await db().collection("users").doc(userId).collection("ledger")
      .orderBy("createdAt", "desc").limit(limit).get();
    return snapshot.docs.map((doc) => doc.data() as CreditTransaction);
  },
  getCheckout: (requestId) => read<CreditCheckout>("checkouts", requestId),
  async findCheckout({ checkoutId, orderId }) {
    for (const [field, value] of [["checkoutId", checkoutId], ["orderId", orderId]] as const) {
      if (!value) continue;
      const [match] = await query<CreditCheckout>("checkouts", field, value);
      if (match) return match;
    }
    return undefined;
  },
  async saveCheckout(checkout) { await db().collection("checkouts").doc(checkout.requestId).set(checkout); },
  async deleteCheckout(requestId) { await db().collection("checkouts").doc(requestId).delete(); },
  async updateCheckout(requestId, change) {
    const ref = db().collection("checkouts").doc(requestId);
    return db().runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const next = snapshot.exists ? change(snapshot.data() as CreditCheckout) : undefined;
      if (next) tx.set(ref, next);
      return next;
    });
  },
  async claimEvent(id) {
    const ref = db().collection("creemEvents").doc(id.replace(/\//g, "_"));
    return db().runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return false;
      tx.set(ref, { handledAt: new Date().toISOString() });
      return true;
    });
  },
};

export function store(): Store {
  return dataMode() === "firebase" ? firestoreStore : memoryStore;
}
