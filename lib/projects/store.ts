import { randomUUID } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { dataMode, startingCredits } from "@/lib/config";
import { firestore } from "@/lib/firebase/admin";
import { AppError } from "@/lib/http";
import type {
  BrandLead, BrandScan, CreativeProfile, CreditCheckout, CreditTransaction, CreditTransactionKind, GapAnalysis, JobRecord, JobStatus, MediaAnalysis, Project, TrendItem, TrendSettings, TrendWatch, User, VideoAsset,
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
  /** Creem wallet mode: the balance Creem reports after the change, stored instead of adding `credits`. */
  balanceAfter?: number;
  /** Creem wallet mode: the Creem transaction. A transaction already in the ledger is not recorded twice. */
  creemTransactionId?: string;
}

/**
 * A personal key the creator gives their Claude connector. Only the SHA-256 hash is stored; the user
 * fields are a snapshot from when the key was made, so MCP calls can resolve the user without Firebase.
 */
export interface ConnectorKeyRecord {
  hash: string;
  userId: string;
  displayName: string;
  email?: string;
  /** Last four characters, to recognize the key in the dashboard. */
  last4: string;
  createdAt: string;
}

/** The Creem customer and `production` credit account linked to an app user (Creem wallet mode). */
export interface CreemWallet {
  customerId: string;
  accountId: string;
}

/**
 * Every account's activity, across all users, for the admin analytics page (lib/admin). Only the fields
 * the numbers need: no media, plans, callback secrets or license keys.
 */
export interface AdminSnapshot {
  users: { id: string; displayName: string; email?: string; createdAt?: string; credits: number }[];
  projects: Pick<Project, "id" | "ownerId" | "title" | "createdAt">[];
  jobs: (Pick<JobRecord, "id" | "projectId" | "credits" | "createdAt" | "updatedAt" | "revisionOf" | "mode"> & { ownerId: string; status: JobStatus })[];
  checkouts: Pick<CreditCheckout, "requestId" | "userId" | "kind" | "packId" | "credits" | "source" | "status" | "amountPaid" | "currency" | "taxAmount" | "creditsRefunded" | "createdAt" | "updatedAt">[];
  ledger: Pick<CreditTransaction, "userId" | "kind" | "credits" | "createdAt">[];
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
 *   users/{uid}/ledger/{id} CreditTransaction history (welcome, purchase, edit, restore, refund).
 *                         Entries mirrored from the Creem wallet use the Creem transaction ID as doc ID.
 *   users/{uid}.creemWallet Creem customer and credit account (Creem wallet mode)
 *   analyses/{assetId}    MediaAnalysis (shots, pacing, transcript, contact sheet) for one asset
 *   connectorKeys/{hash}  ConnectorKeyRecord; users/{uid}.connectorKeyHash points at the user's one key
 *   jobs/{id}             JobRecord (+ ownerId, callbackHash, outputObjectKey)
 *   checkouts/{requestId} CreditCheckout (Creem credit-pack purchases)
 *   creemEvents/{id}      Creem webhook/refund IDs already handled
 *   trendWatches/{id}     TrendWatch (+ webhookSecret, never returned by the store's readers)
 *   trendItems/{id}       TrendItem (headlines from instant search and Keenable monitors)
 *   users/{uid}.trendSettings TrendSettings (which sources the trend radar searches)
 *   gapAnalyses/{id}      GapAnalysis (content gaps of one Instagram creator: topics, peers, ideas)
 *   brandLeads/{id}       BrandLead (brands sponsoring creators in the creator's niche, with outreach status)
 *   brandScans/{id}       BrandScan (one run of the brand finder)
 */
export interface Store {
  ensureUser(user: User): Promise<void>;
  getProject(id: string): Promise<Project | undefined>;
  listProjects(ownerId: string): Promise<Project[]>;
  saveProject(project: Project): Promise<void>;
  /** Deletes the project with its asset records, their media analyses and its jobs. Stored media bytes stay. */
  deleteProject(id: string): Promise<void>;
  getProfile(id: string): Promise<CreativeProfile | undefined>;
  listProfiles(ownerId: string): Promise<CreativeProfile[]>;
  saveProfile(profile: CreativeProfile): Promise<void>;
  getAsset(id: string): Promise<VideoAsset | undefined>;
  listAssets(projectId: string): Promise<VideoAsset[]>;
  saveAsset(asset: VideoAsset, ownerId: string): Promise<void>;
  updateAsset(id: string, change: (asset: VideoAsset) => VideoAsset | undefined): Promise<VideoAsset | undefined>;
  deleteAsset(id: string): Promise<void>;
  getJob(id: string): Promise<StoredJob | undefined>;
  listJobs(projectId: string): Promise<JobRecord[]>;
  saveJob(job: StoredJob): Promise<void>;
  /** Claims a job ID once. Returns false when another caller already claimed it. */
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
  /** Caches the balance read from the Creem wallet, without a ledger entry. */
  setBalance(userId: string, credits: number): Promise<void>;
  getWallet(userId: string): Promise<CreemWallet | undefined>;
  saveWallet(userId: string, wallet: CreemWallet): Promise<void>;
  getAnalysis(assetId: string): Promise<MediaAnalysis | undefined>;
  saveAnalysis(analysis: MediaAnalysis): Promise<void>;
  /** Stores the user's connector key, replacing (and invalidating) any key they had. */
  saveConnectorKey(record: ConnectorKeyRecord): Promise<void>;
  getConnectorKey(hash: string): Promise<ConnectorKeyRecord | undefined>;
  getUserConnectorKey(userId: string): Promise<ConnectorKeyRecord | undefined>;
  deleteUserConnectorKey(userId: string): Promise<void>;
  saveTrendWatch(watch: TrendWatch, webhookSecret?: string): Promise<void>;
  getTrendWatch(id: string): Promise<TrendWatch | undefined>;
  /** The Keenable monitor's webhook signing secret. Server-side only. */
  getTrendWatchSecret(id: string): Promise<string | undefined>;
  /** Oldest first. */
  listTrendWatches(ownerId: string): Promise<TrendWatch[]>;
  /** Deletes the watch and its stored items. */
  deleteTrendWatch(id: string): Promise<void>;
  /** Upserts by item ID. */
  saveTrendItems(items: TrendItem[]): Promise<void>;
  getTrendItem(id: string): Promise<TrendItem | undefined>;
  /** Newest first by `foundAt`. */
  listTrendItems(ownerId: string, options: { watchId?: string; limit: number }): Promise<TrendItem[]>;
  /** The creator's trend radar settings, or undefined before they change them. */
  getTrendSettings(userId: string): Promise<TrendSettings | undefined>;
  saveTrendSettings(userId: string, settings: TrendSettings): Promise<void>;
  /** Upserts by analysis ID. */
  saveGapAnalysis(analysis: GapAnalysis): Promise<void>;
  getGapAnalysis(id: string): Promise<GapAnalysis | undefined>;
  /** Newest first by `createdAt`. */
  listGapAnalyses(ownerId: string, limit: number): Promise<GapAnalysis[]>;
  /** Upserts by lead ID. */
  saveBrandLeads(leads: BrandLead[]): Promise<void>;
  getBrandLead(id: string): Promise<BrandLead | undefined>;
  /** Best first by score. */
  listBrandLeads(ownerId: string): Promise<BrandLead[]>;
  deleteBrandLead(id: string): Promise<void>;
  saveBrandScan(scan: BrandScan): Promise<void>;
  /** Newest first by `createdAt`. */
  listBrandScans(ownerId: string, limit: number): Promise<BrandScan[]>;
  /** Reads every account's users, projects, jobs, checkouts and ledger. Admin analytics only. */
  adminSnapshot(): Promise<AdminSnapshot>;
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
  /** Name, email and sign-up time of each user, for admin analytics. */
  people: Map<string, { displayName: string; email?: string; createdAt: string }>;
  projects: Map<string, Project>;
  profiles: Map<string, CreativeProfile>;
  assets: Map<string, VideoAsset>;
  jobs: Map<string, StoredJob>;
  balances: Map<string, number>;
  ledger: CreditTransaction[];
  media: Map<string, Uint8Array<ArrayBuffer>>;
  checkouts: Map<string, CreditCheckout>;
  creemEvents: Set<string>;
  wallets: Map<string, CreemWallet>;
  analyses: Map<string, MediaAnalysis>;
  connectorKeys: Map<string, ConnectorKeyRecord>;
  trendWatches: Map<string, { watch: TrendWatch; webhookSecret?: string }>;
  trendItems: Map<string, TrendItem>;
  trendSettings: Map<string, TrendSettings>;
  gapAnalyses: Map<string, GapAnalysis>;
  brandLeads: Map<string, BrandLead>;
  brandScans: Map<string, BrandScan>;
}

const processScope = globalThis as typeof globalThis & { creatorStudioV0?: MemoryState };

function memory(): MemoryState {
  const state = processScope.creatorStudioV0 ??= {
    users: new Set(), people: new Map(), projects: new Map(), profiles: new Map(), assets: new Map(),
    jobs: new Map(), balances: new Map(), ledger: [], media: new Map(), checkouts: new Map(), creemEvents: new Set(),
    wallets: new Map(), analyses: new Map(), connectorKeys: new Map(),
    trendWatches: new Map(), trendItems: new Map(), trendSettings: new Map(), gapAnalyses: new Map(), brandLeads: new Map(), brandScans: new Map(),
  };
  // Hot reload keeps state created by older code; add fields introduced since then.
  state.users ??= new Set();
  state.people ??= new Map();
  state.ledger ??= [];
  state.creemEvents ??= new Set();
  state.wallets ??= new Map();
  state.analyses ??= new Map();
  state.connectorKeys ??= new Map();
  state.trendWatches ??= new Map();
  state.trendItems ??= new Map();
  state.trendSettings ??= new Map();
  state.gapAnalyses ??= new Map();
  state.brandLeads ??= new Map();
  state.brandScans ??= new Map();
  return state;
}

/** Uploaded bytes for the memory demo. Only used when DATA_MODE=memory. */
export const memoryMedia = () => memory().media;

const memoryStore: Store = {
  async ensureUser(user) {
    const state = memory();
    if (state.users.has(user.id)) return;
    state.users.add(user.id);
    state.people.set(user.id, { displayName: user.displayName, email: user.email, createdAt: new Date().toISOString() });
    const { project, profile, asset } = sampleData(user);
    state.projects.set(project.id, project);
    state.profiles.set(profile.id, profile);
    state.assets.set(asset.id, asset);
    await memoryStore.recordCredits(welcome(user));
  },
  async getProject(id) { return memory().projects.get(id); },
  async listProjects(ownerId) { return newestFirst([...memory().projects.values()].filter((p) => p.ownerId === ownerId)); },
  async saveProject(project) { memory().projects.set(project.id, project); },
  async deleteProject(id) {
    const { projects, assets, analyses, jobs } = memory();
    projects.delete(id);
    for (const [assetId, asset] of assets) if (asset.projectId === id) { assets.delete(assetId); analyses.delete(assetId); }
    for (const [jobId, job] of jobs) if (job.record.projectId === id) jobs.delete(jobId);
  },
  async getProfile(id) { return memory().profiles.get(id); },
  async listProfiles(ownerId) { return [...memory().profiles.values()].filter((p) => p.ownerId === ownerId); },
  async saveProfile(profile) { memory().profiles.set(profile.id, profile); },
  async getAsset(id) { return memory().assets.get(id); },
  async listAssets(projectId) { return [...memory().assets.values()].filter((a) => a.projectId === projectId); },
  async saveAsset(asset) { memory().assets.set(asset.id, { ...asset }); },
  async updateAsset(id, change) {
    const current = memory().assets.get(id);
    if (!current) return;
    const next = change(structuredClone(current));
    if (next) memory().assets.set(id, next);
    return next;
  },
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
  async recordCredits({ requireFunds, balanceAfter: reported, ...change }) {
    const { balances, ledger } = memory();
    const balance = balances.get(change.userId) ?? 0;
    if (change.creemTransactionId && ledger.some((entry) => entry.creemTransactionId === change.creemTransactionId)) {
      if (reported !== undefined) balances.set(change.userId, reported);
      return reported ?? balance;
    }
    const balanceAfter = reported ?? balance + change.credits;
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
  async setBalance(userId, credits) { memory().balances.set(userId, credits); },
  async getWallet(userId) { return memory().wallets.get(userId); },
  async saveWallet(userId, wallet) { memory().wallets.set(userId, wallet); },
  async getAnalysis(assetId) {
    const analysis = memory().analyses.get(assetId);
    return analysis && structuredClone(analysis);
  },
  async saveAnalysis(analysis) { memory().analyses.set(analysis.assetId, structuredClone(analysis)); },
  async saveConnectorKey(record) {
    await memoryStore.deleteUserConnectorKey(record.userId);
    memory().connectorKeys.set(record.hash, { ...record });
  },
  async getConnectorKey(hash) {
    const record = memory().connectorKeys.get(hash);
    return record && { ...record };
  },
  async getUserConnectorKey(userId) {
    const record = [...memory().connectorKeys.values()].find((candidate) => candidate.userId === userId);
    return record && { ...record };
  },
  async deleteUserConnectorKey(userId) {
    const { connectorKeys } = memory();
    for (const [hash, record] of connectorKeys) if (record.userId === userId) connectorKeys.delete(hash);
  },
  async saveTrendWatch(watch, webhookSecret) {
    const previous = memory().trendWatches.get(watch.id);
    memory().trendWatches.set(watch.id, { watch: { ...watch }, webhookSecret: webhookSecret ?? previous?.webhookSecret });
  },
  async getTrendWatch(id) {
    const entry = memory().trendWatches.get(id);
    return entry && { ...entry.watch };
  },
  async getTrendWatchSecret(id) { return memory().trendWatches.get(id)?.webhookSecret; },
  async listTrendWatches(ownerId) {
    return [...memory().trendWatches.values()].map(({ watch }) => ({ ...watch }))
      .filter((watch) => watch.ownerId === ownerId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async deleteTrendWatch(id) {
    const { trendWatches, trendItems } = memory();
    trendWatches.delete(id);
    for (const [itemId, item] of trendItems) if (item.watchId === id) trendItems.delete(itemId);
  },
  async saveTrendItems(items) { for (const item of items) memory().trendItems.set(item.id, { ...item }); },
  async getTrendItem(id) {
    const item = memory().trendItems.get(id);
    return item && { ...item };
  },
  async listTrendItems(ownerId, { watchId, limit }) {
    return [...memory().trendItems.values()]
      .filter((item) => item.ownerId === ownerId && (watchId === undefined || item.watchId === watchId))
      .sort((a, b) => b.foundAt.localeCompare(a.foundAt)).slice(0, limit).map((item) => ({ ...item }));
  },
  async getTrendSettings(userId) {
    const settings = memory().trendSettings.get(userId);
    return settings && { sources: [...settings.sources] };
  },
  async saveTrendSettings(userId, settings) { memory().trendSettings.set(userId, { sources: [...settings.sources] }); },
  async saveGapAnalysis(analysis) { memory().gapAnalyses.set(analysis.id, structuredClone(analysis)); },
  async getGapAnalysis(id) {
    const analysis = memory().gapAnalyses.get(id);
    return analysis && structuredClone(analysis);
  },
  async listGapAnalyses(ownerId, limit) {
    return [...memory().gapAnalyses.values()].filter((analysis) => analysis.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map((analysis) => structuredClone(analysis));
  },
  async saveBrandLeads(leads) { for (const lead of leads) memory().brandLeads.set(lead.id, structuredClone(lead)); },
  async getBrandLead(id) {
    const lead = memory().brandLeads.get(id);
    return lead && structuredClone(lead);
  },
  async listBrandLeads(ownerId) {
    return [...memory().brandLeads.values()].filter((lead) => lead.ownerId === ownerId)
      .sort((a, b) => b.score - a.score).map((lead) => structuredClone(lead));
  },
  async deleteBrandLead(id) { memory().brandLeads.delete(id); },
  async saveBrandScan(scan) { memory().brandScans.set(scan.id, structuredClone(scan)); },
  async listBrandScans(ownerId, limit) {
    return [...memory().brandScans.values()].filter((scan) => scan.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map((scan) => structuredClone(scan));
  },
  async adminSnapshot() {
    const state = memory();
    return {
      users: [...state.users].map((id) => {
        const person = state.people.get(id);
        return { id, displayName: person?.displayName ?? id, email: person?.email, createdAt: person?.createdAt, credits: state.balances.get(id) ?? 0 };
      }),
      projects: [...state.projects.values()].map(({ id, ownerId, title, createdAt }) => ({ id, ownerId, title, createdAt })),
      jobs: [...state.jobs.values()].map(({ record, ownerId }) => ({
        id: record.id, projectId: record.projectId, credits: record.credits, createdAt: record.createdAt, updatedAt: record.updatedAt,
        revisionOf: record.revisionOf, mode: record.mode, ownerId, status: record.event.status,
      })),
      checkouts: [...state.checkouts.values()].map(adminCheckout),
      ledger: state.ledger.map(({ userId, kind, credits, createdAt }) => ({ userId, kind, credits, createdAt })),
    };
  },
};

const adminCheckout = (checkout: CreditCheckout): AdminSnapshot["checkouts"][number] => ({
  requestId: checkout.requestId, userId: checkout.userId, kind: checkout.kind, packId: checkout.packId,
  credits: checkout.credits, source: checkout.source, status: checkout.status, amountPaid: checkout.amountPaid, currency: checkout.currency,
  taxAmount: checkout.taxAmount, creditsRefunded: checkout.creditsRefunded, createdAt: checkout.createdAt, updatedAt: checkout.updatedAt,
});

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
  async deleteProject(id) {
    const [assets, jobs] = await Promise.all([
      db().collection("assets").where("projectId", "==", id).get(),
      db().collection("jobs").where("projectId", "==", id).get(),
    ]);
    const refs = [
      ...assets.docs.flatMap((doc) => [doc.ref, db().collection("analyses").doc(doc.id)]),
      ...jobs.docs.map((doc) => doc.ref),
    ];
    // Children first, the project last, so a failure part way leaves the project listed and the delete can be retried.
    for (let start = 0; start < refs.length; start += 450) {
      const batch = db().batch();
      refs.slice(start, start + 450).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    await db().collection("projects").doc(id).delete();
  },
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
  async updateAsset(id, change) {
    const ref = db().collection("assets").doc(id);
    return db().runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const asset = snapshot.data() as (VideoAsset & { ownerId: string }) | undefined;
      if (!asset) return;
      const next = change(stripOwner(asset));
      if (next) tx.set(ref, { ...next, ownerId: asset.ownerId });
      return next;
    });
  },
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
  async recordCredits({ requireFunds, balanceAfter: reported, ...change }) {
    const user = db().collection("users").doc(change.userId);
    const ledger = user.collection("ledger");
    const entry = change.creemTransactionId ? ledger.doc(change.creemTransactionId) : ledger.doc();
    return db().runTransaction(async (tx) => {
      const balance = ((await tx.get(user)).data()?.credits as number | undefined) ?? 0;
      if (change.creemTransactionId && (await tx.get(entry)).exists) {
        if (reported !== undefined) tx.set(user, { credits: reported }, { merge: true });
        return reported ?? balance;
      }
      const balanceAfter = reported ?? balance + change.credits;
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
  async setBalance(userId, credits) { await db().collection("users").doc(userId).set({ credits }, { merge: true }); },
  async getWallet(userId) { return (await read<{ creemWallet?: CreemWallet }>("users", userId))?.creemWallet; },
  async saveWallet(userId, wallet) { await db().collection("users").doc(userId).set({ creemWallet: wallet }, { merge: true }); },
  getAnalysis: (assetId) => read<MediaAnalysis>("analyses", assetId),
  async saveAnalysis(analysis) { await db().collection("analyses").doc(analysis.assetId).set(analysis); },
  async saveConnectorKey(record) {
    const user = db().collection("users").doc(record.userId);
    await db().runTransaction(async (tx) => {
      const previous = (await tx.get(user)).data()?.connectorKeyHash as string | undefined;
      if (previous) tx.delete(db().collection("connectorKeys").doc(previous));
      tx.set(db().collection("connectorKeys").doc(record.hash), record);
      tx.set(user, { connectorKeyHash: record.hash }, { merge: true });
    });
  },
  getConnectorKey: (hash) => read<ConnectorKeyRecord>("connectorKeys", hash),
  async getUserConnectorKey(userId) {
    const hash = (await read<{ connectorKeyHash?: string }>("users", userId))?.connectorKeyHash;
    return hash ? read<ConnectorKeyRecord>("connectorKeys", hash) : undefined;
  },
  async deleteUserConnectorKey(userId) {
    const user = db().collection("users").doc(userId);
    await db().runTransaction(async (tx) => {
      const hash = (await tx.get(user)).data()?.connectorKeyHash as string | undefined;
      if (hash) tx.delete(db().collection("connectorKeys").doc(hash));
      tx.set(user, { connectorKeyHash: FieldValue.delete() }, { merge: true });
    });
  },
  async saveTrendWatch(watch, webhookSecret) {
    await db().collection("trendWatches").doc(watch.id).set(webhookSecret ? { ...watch, webhookSecret } : watch, { merge: true });
  },
  async getTrendWatch(id) {
    const doc = await read<TrendWatch & { webhookSecret?: string }>("trendWatches", id);
    return doc && withoutSecret(doc);
  },
  async getTrendWatchSecret(id) { return (await read<{ webhookSecret?: string }>("trendWatches", id))?.webhookSecret; },
  async listTrendWatches(ownerId) {
    return (await query<TrendWatch & { webhookSecret?: string }>("trendWatches", "ownerId", ownerId))
      .map(withoutSecret).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async deleteTrendWatch(id) {
    const items = await db().collection("trendItems").where("watchId", "==", id).get();
    const batch = db().batch();
    items.docs.forEach((doc) => batch.delete(doc.ref));
    batch.delete(db().collection("trendWatches").doc(id));
    await batch.commit();
  },
  async saveTrendItems(items) {
    if (!items.length) return;
    const batch = db().batch();
    for (const item of items) batch.set(db().collection("trendItems").doc(item.id), item);
    await batch.commit();
  },
  getTrendItem: (id) => read<TrendItem>("trendItems", id),
  async listTrendItems(ownerId, { watchId, limit }) {
    // Filter and sort in memory so no composite index is needed.
    return (await query<TrendItem>("trendItems", "ownerId", ownerId))
      .filter((item) => watchId === undefined || item.watchId === watchId)
      .sort((a, b) => b.foundAt.localeCompare(a.foundAt)).slice(0, limit);
  },
  async getTrendSettings(userId) { return (await read<{ trendSettings?: TrendSettings }>("users", userId))?.trendSettings; },
  async saveTrendSettings(userId, settings) {
    await db().collection("users").doc(userId).set({ trendSettings: settings }, { merge: true });
  },
  async saveGapAnalysis(analysis) { await db().collection("gapAnalyses").doc(analysis.id).set(analysis); },
  getGapAnalysis: (id) => read<GapAnalysis>("gapAnalyses", id),
  async listGapAnalyses(ownerId, limit) {
    // Filter and sort in memory so no composite index is needed.
    return (await query<GapAnalysis>("gapAnalyses", "ownerId", ownerId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  },
  async saveBrandLeads(leads) {
    if (!leads.length) return;
    const batch = db().batch();
    for (const lead of leads) batch.set(db().collection("brandLeads").doc(lead.id), lead);
    await batch.commit();
  },
  getBrandLead: (id) => read<BrandLead>("brandLeads", id),
  async listBrandLeads(ownerId) {
    return (await query<BrandLead>("brandLeads", "ownerId", ownerId)).sort((a, b) => b.score - a.score);
  },
  async deleteBrandLead(id) { await db().collection("brandLeads").doc(id).delete(); },
  async saveBrandScan(scan) { await db().collection("brandScans").doc(scan.id).set(scan); },
  async listBrandScans(ownerId, limit) {
    // Filter and sort in memory so no composite index is needed.
    return (await query<BrandScan>("brandScans", "ownerId", ownerId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  },
  async adminSnapshot() {
    // Full collection reads with field masks: fine at hackathon scale. Past a few thousand jobs this wants
    // counters or a scheduled rollup instead (see docs/2026-12-04-admin-analytics.md).
    const [users, projects, jobs, checkouts, ledger] = await Promise.all([
      db().collection("users").select("displayName", "email", "createdAt", "credits").get(),
      db().collection("projects").select("ownerId", "title", "createdAt").get(),
      db().collection("jobs").select("projectId", "credits", "createdAt", "updatedAt", "revisionOf", "mode", "ownerId", "event.status").get(),
      db().collection("checkouts").get(),
      db().collectionGroup("ledger").select("userId", "kind", "credits", "createdAt").get(),
    ]);
    return {
      users: users.docs.map((doc) => {
        const data = doc.data() as { displayName?: string; email?: string; createdAt?: string; credits?: number };
        return { id: doc.id, displayName: data.displayName || data.email || doc.id, email: data.email, createdAt: data.createdAt, credits: data.credits ?? 0 };
      }),
      projects: projects.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Omit<AdminSnapshot["projects"][number], "id">) })),
      jobs: jobs.docs.map((doc) => {
        const { event, ...data } = doc.data() as Omit<AdminSnapshot["jobs"][number], "id" | "status"> & { event?: { status?: JobStatus } };
        return { ...data, id: doc.id, status: event?.status ?? "queued" };
      }),
      checkouts: checkouts.docs.map((doc) => adminCheckout(doc.data() as CreditCheckout)),
      ledger: ledger.docs.map((doc) => doc.data() as AdminSnapshot["ledger"][number]),
    };
  },
};

const withoutSecret = ({ webhookSecret: _s, ...watch }: TrendWatch & { webhookSecret?: string }) => watch as TrendWatch;

export function store(): Store {
  return dataMode() === "firebase" ? firestoreStore : memoryStore;
}
