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
}

export interface CreativeProfile {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  traits: string[];
  /** Display name of the creator who owns the style. */
  authorName?: string;
  /** Present when the style is sold in the marketplace. */
  listing?: StyleListing;
}

/** Where a style author's share of each license sale is paid by a Creem split. */
export interface StylePayout {
  type: "store" | "email";
  /** A Creem store ID (sto_…) or an email invite address. */
  reference: string;
}

export interface StyleListing {
  /** One-time license price in minor units (cents). */
  price: number;
  currency: string;
  /** Percentage of each sale paid to the author by the Creem split (1–100). */
  sharePercent: number;
  payout: StylePayout | null;
  creemProductId?: string;
  splitId?: string;
  /** False while the split waits for an email invite, or when no payout is configured. */
  splitEnabled?: boolean;
  publishedAt: string;
}

export interface StyleLicense {
  id: string;
  userId: string;
  profileId: string;
  /** Request ID of the Creem checkout that bought the license. */
  checkoutRequestId: string;
  orderId?: string;
  /** License key issued by Creem's licenseKey product feature. */
  licenseKey?: string;
  amountPaid?: number;
  currency?: string;
  /** Estimated author share in minor units: amount paid minus tax and Creem's platform fee, minus the 2% split fee, times sharePercent. */
  authorShare?: number;
  createdAt: string;
  /** Tax included in amountPaid, in minor units. */
  taxAmount?: number;
  /** Author share percentage at the time of sale. */
  sharePercent?: number;
  /** Set when the order was refunded; a revoked license no longer unlocks the style. */
  revokedAt?: string;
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
  /** Creem customer-credits transaction (cct_…) when the Creem wallet holds the balance. */
  creemTransactionId?: string;
  createdAt: string;
}

export type CheckoutSource = "dashboard" | "agent";

export interface CreditCheckout {
  requestId: string;
  userId: string;
  /** What the checkout buys: a credit pack or a style license. */
  kind: "credits" | "style";
  /** Credit pack ID when kind is "credits". */
  packId?: string;
  /** Creative profile ID when kind is "style". */
  styleId?: string;
  productId: string;
  /** Credits granted on payment; 0 for a style license. */
  credits: number;
  source: CheckoutSource;
  status: "pending" | "paid" | "refunded";
  checkoutId?: string;
  checkoutUrl?: string;
  orderId?: string;
  amountPaid?: number;
  currency?: string;
  taxAmount?: number;
  licenseKey?: string;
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
  /** Creem customer-credits transaction that paid for the job, reversed if the job fails. */
  creditTransactionId?: string;
  createdAt: string;
  updatedAt: string;
  revisionOf?: string;
}
