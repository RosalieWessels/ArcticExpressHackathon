export interface User {
  id: string;
  displayName: string;
  email?: string;
}

export interface Project {
  id: string;
  ownerId: string;
  title: string;
  createdAt: string;
  creativeProfileId?: string;
}

export interface VideoAsset {
  id: string;
  projectId: string;
  kind: "footage" | "reference" | "output";
  filename: string;
  contentType: string;
  objectKey: string;
  ready: boolean;
  durationSeconds?: number;
  /** For style references added from a link (Instagram, TikTok, YouTube): the page it came from. */
  sourceUrl?: string;
  /** Set when importing from `sourceUrl` failed. */
  error?: string;
  createdAt?: string;
}

export interface CreativeProfile {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  traits: string[];
}

export interface ResearchContext {
  topic: string;
  summary: string;
  sources: { title: string; url: string; excerpt?: string }[];
  provider: "mock" | "keenable";
}

export interface ProductionBudget {
  maxCredits: number;
}

export interface EditJob {
  jobId: string;
  projectId: string;
  footageUrls: string[];
  referenceVideoUrls: string[];
  instructions: string;
  script?: string;
  creativeProfile?: CreativeProfile;
  researchContext?: ResearchContext;
  maxCredits?: number;
  outputObjectKey: string;
  outputUploadUrl: string;
  callbackUrl: string;
  callbackToken: string;
}

export interface EditResult {
  jobId: string;
  outputObjectKey: string;
  durationSeconds: number;
  creativeProfile?: CreativeProfile;
}

export const jobStatuses = [
  "queued", "initializing", "analyzing", "transcribing", "editing",
  "rendering", "uploading", "completed", "failed",
] as const;

export type JobStatus = typeof jobStatuses[number];
export type JobEvent = {
  jobId: string;
  progress: number;
  message?: string;
} & (
  | { status: Exclude<JobStatus, "completed" | "failed"> }
  | { status: "completed"; result: EditResult }
  | { status: "failed" }
);

export type CreditTransactionKind = "welcome" | "purchase" | "edit" | "restore" | "refund";

export interface CreditTransaction {
  id: string;
  userId: string;
  kind: CreditTransactionKind;
  /** Signed change: positive adds credits, negative spends or removes them. */
  credits: number;
  balanceAfter: number;
  description: string;
  reference?: string;
  createdAt: string;
}

export type CheckoutSource = "dashboard" | "agent";

export interface CreditCheckout {
  requestId: string;
  userId: string;
  packId: string;
  productId: string;
  credits: number;
  source: CheckoutSource;
  status: "pending" | "paid" | "refunded";
  checkoutId?: string;
  checkoutUrl?: string;
  orderId?: string;
  amountPaid?: number;
  currency?: string;
  creditsRefunded?: number;
  createdAt: string;
  updatedAt: string;
}

export interface JobRecord {
  id: string;
  projectId: string;
  executionId?: string;
  event: JobEvent;
  credits: number;
  createdAt: string;
  updatedAt: string;
  revisionOf?: string;
}
