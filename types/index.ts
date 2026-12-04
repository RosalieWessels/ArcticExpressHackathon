import type { CaptionPlan } from "../worker/caption-plan";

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
  /** Set when the project was started from a trend radar headline. */
  trend?: { itemId: string; researchContext: ResearchContext; starterPrompt: string };
}

export interface VideoAsset {
  id: string;
  projectId: string;
  kind: "footage" | "reference" | "image" | "output";
  filename: string;
  contentType: string;
  objectKey: string;
  ready: boolean;
  durationSeconds?: number;
  /** For style references added from a link (Instagram, TikTok, YouTube): the page it came from. */
  sourceUrl?: string;
  /** Set when importing from `sourceUrl` failed. */
  error?: string;
  referenceWork?: ReferenceWork;
  referenceStyle?: ReferenceStyle;
  createdAt?: string;
  /** Footage only: a main take or a B-roll cutaway. Unset means a main clip. */
  role?: FootageRole;
  /**
   * Set when the clip was added from the content library: the original upload it reuses.
   * The copy shares the original's `objectKey`, so no bytes are duplicated.
   */
  sourceAssetId?: string;
}

export type FootageRole = "clip" | "broll";

export interface ReferenceWork {
  attempt: string;
  sheetKey: string;
  startedAt: string;
  status: "working" | "failed";
  executionId?: string;
  error?: string;
}

export interface ReferenceStyle {
  version: number;
  durationSeconds: number;
  cutsPerMinute: number;
  shotStarts: number[];
  frameTimes: number[];
  captionStyle: string;
  motion: string;
  overlays: string;
  framing: string;
  sheetKey: string;
}

export interface ReferenceStyleEvidence {
  notes: Omit<ReferenceStyle, "sheetKey" | "version" | "frameTimes">[];
  examples: { url: string; durationSeconds: number; frameTimes: number[] }[];
}

/** One uploaded clip in the creator's content library, with the projects it is used in. */
export interface ContentLibraryItem {
  /** The original upload (never a library copy). */
  asset: VideoAsset;
  /** Short-lived signed URL for previewing the clip. */
  url: string;
  /** The project the clip was first uploaded to, then every project it was added to. */
  projects: { id: string; title: string }[];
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
  /** Measured style, when the profile was learned from reference videos. */
  style?: StyleFingerprint;
}

/**
 * A creator's style as numbers measured from their reference videos plus a description written by
 * Claude. Stored on `CreativeProfile.style`.
 */
export interface StyleFingerprint {
  /** Reference assets the style was learned from. */
  sourceAssetIds: string[];
  avgShotSeconds: number;
  cutsPerMinute: number;
  /** How long the opening hook lasts before the first beat changes. */
  hookSeconds: number;
  typicalLengthSeconds: number;
  aspect: "9:16" | "1:1" | "16:9";
  captionStyle: string;
  textDensity: "none" | "light" | "heavy";
  musicEnergy: "calm" | "medium" | "high";
  /** Dominant colours as hex values. */
  palette: string[];
  /** Tone, structure and signature moves, in words. */
  notes: string;
}

/** What the worker measures about one video. Claude reads it to learn a style or plan a cut. */
export interface MediaAnalysis {
  assetId: string;
  projectId: string;
  status: "pending" | "ready" | "failed";
  /**
   * "mock" when the numbers are made up by the demo worker; "worker" when the Boat worker measured the edit;
   * "server" when the app measured the file itself with FFmpeg (lib/suggestions/measure.ts).
   */
  source: "mock" | "worker" | "server";
  durationSeconds?: number;
  width?: number;
  height?: number;
  /** Detected shots, in seconds from the start. */
  shots?: { start: number; end: number }[];
  avgShotSeconds?: number;
  cutsPerMinute?: number;
  /** Speech with timestamps, from Faster-Whisper. */
  transcript?: { start: number; end: number; text: string }[];
  loudnessLufs?: number;
  /** Whether the file has an audio track. Undefined when it was not checked. */
  hasAudio?: boolean;
  /** Stretches quieter than the speech floor (FFmpeg silencedetect), in seconds. Undefined when not measured. */
  silences?: { start: number; end: number }[];
  /** Object key or public path of a tiled image of keyframes. */
  contactSheet?: string;
  createdAt: string;
  updatedAt: string;
}

/** What a worker measured on a finished video: the numbers suggestions or a style read need, without the bookkeeping. */
export type MeasuredVideo = Pick<MediaAnalysis,
  "durationSeconds" | "width" | "height" | "shots" | "avgShotSeconds" | "cutsPerMinute" | "transcript" | "loudnessLufs">;

/** What a suggestion is about. */
export const suggestionTargets = ["hook", "pacing", "captions", "audio", "framing", "story", "length", "visuals"] as const;
export type SuggestionTarget = typeof suggestionTargets[number];
export const suggestionSeverities = ["high", "medium", "low"] as const;
export type SuggestionSeverity = typeof suggestionSeverities[number];

/**
 * What a revision can change in a finished version. The Boat renderer keeps the source's timeline, so it can
 * restyle captions and add a hook title, motion, graphics, photos and B-roll, but it cannot trim, reorder,
 * reframe or remix the audio. Suggestions that need those are manual.
 */
export const editorCapabilities = ["captions", "hook-title", "opening-motion", "punch-ins", "graphics", "photos", "broll"] as const;
export type EditorCapability = typeof editorCapabilities[number];

/** How to act on a suggestion. */
export type SuggestionFix =
  /** A revision can make this change: `instruction` goes to the editor as part of the revision brief. */
  | { mode: "apply"; capability: EditorCapability; instruction: string }
  /** The creator does this outside Atelier (trim, reshoot, re-export): `instruction` says exactly what to do. */
  | { mode: "manual"; instruction: string };

/** One measured problem with a video, where it happens, and how to fix it. */
export interface Suggestion {
  /** Stable within one review, e.g. "hook.first-change". */
  id: string;
  /** The check that found it, or "claude" for an idea Claude added from the transcript and frames. */
  check: string;
  target: SuggestionTarget;
  severity: SuggestionSeverity;
  /** Seconds into the video the suggestion is about, or null for the whole video. */
  at: number | null;
  /** End of the moment, when it is a stretch. */
  end: number | null;
  title: string;
  detail: string;
  /** The measurement it rests on and the target, e.g. "First change at 3.4 s; target 2 s or sooner". */
  evidence: string;
  fix: SuggestionFix;
}

/** What a review measured and what it could not check, so its silence about an area is never mistaken for a pass. */
export interface SuggestionCoverage {
  measuredBy: MediaAnalysis["source"];
  transcript: boolean;
  editPlan: boolean;
  /** Areas left unchecked, with the reason. */
  skipped: { target: SuggestionTarget; reason: string }[];
}

/**
 * Suggestions for a video, built from its measurements. Every suggestion names its evidence, its moment
 * and a fix; `fixInstructions` is every apply-able fix joined into one revision brief, and `voiceover` is the
 * review as a script for text-to-speech. It reviews the edit, never the person.
 */
export interface SuggestionReport {
  assetId: string;
  /** "claude" when Claude ranked and wrote up the findings; "rules" when they come straight from the checks. */
  source: "claude" | "rules";
  /** Where the measurements came from; "mock" means demo numbers. */
  analysisSource: MediaAnalysis["source"];
  headline: string;
  /** 1 (start over) to 10 (post it now), from the findings' severities. */
  score: number;
  /** Most important first. */
  suggestions: Suggestion[];
  /** Measured things that already work, so the creator knows what to keep. */
  strengths: string[];
  fixInstructions: string;
  voiceover: string;
  coverage: SuggestionCoverage;
  /** Credits these suggestions cost, not counting an analysis they had to start. */
  credits: number;
  createdAt: string;
}

export type EditMode = "autonomous" | "render";

/**
 * A timeline Claude writes and the worker renders without a language model. Times are in seconds.
 * Both the creator's own Claude (connector mode) and the agent in the worker (autonomous mode)
 * produce this.
 */
export interface EditPlan {
  version: 1;
  aspect: "9:16" | "1:1" | "16:9";
  targetSeconds?: number;
  /** In timeline order. */
  clips: {
    assetId: string;
    /** Start and end in the source video. */
    in: number;
    out: number;
    speed?: number;
    reframe?: "center" | "face";
  }[];
  captions?: { style: "word-pop" | "line" | "none"; position: "top" | "center" | "lower"; font?: string; color?: string };
  /** Times on the output timeline. */
  overlays?: { text: string; start: number; end: number; style: "hook" | "label" | "cta" }[];
  transitions?: { afterClip: number; type: "cut" | "crossfade" | "zoom" | "whip"; seconds: number }[];
  audio?: { musicAssetId?: string; musicGainDb?: number; duckUnderSpeech?: boolean; loudnessLufs?: number };
  look?: { preset: string };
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
  /** The seller's own video buyers can watch before paying: a finished edit or an uploaded style library reel. */
  sampleAssetId?: string;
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
  /** "render": render `plan` as written. "autonomous": the worker's agent writes the plan itself. */
  mode: EditMode;
  plan?: EditPlan;
  /** Render mode: a signed download URL for every asset the plan references, keyed by asset ID. */
  mediaUrls?: Record<string, string>;
  footageUrls: string[];
  referenceVideoUrls: string[];
  projectStyle?: ReferenceStyleEvidence;
  libraryStyle?: ReferenceStyleEvidence;
  /** The project's B-roll: signed download URLs and file names, which the plan uses to name a clip. */
  brollUrls?: { name: string; url: string }[];
  imageUrls?: { id: string; name: string; url: string }[];
  /** The version being revised: its caption plan, or its video (and, for a creative edit, its composition). */
  captionRevision?: { plan: CaptionPlan } | { videoUrl: string; composition?: string };
  instructions: string;
  script?: string;
  creativeProfile?: CreativeProfile;
  researchContext?: ResearchContext;
  maxCredits?: number;
  outputObjectKey: string;
  outputUploadUrl: string;
  previewUploadUrls?: Record<EditPreview, string>;
  callbackUrl: string;
  callbackToken: string;
}

export interface RenderedCutaway {
  clip: string;
  start: number;
  end: number;
}

export interface EditResult {
  jobId: string;
  outputObjectKey: string;
  durationSeconds: number;
  creativeProfile?: CreativeProfile;
  captions?: {
    plan: CaptionPlan;
    referencesAnalyzed: number;
    referencesRequested: number;
    /** B-roll clips sent with the edit, and cutaways rendered from them. */
    broll?: { sent: number; used: number; cutaways?: RenderedCutaway[] };
  };
  /** The Boat worker's measurements of the finished edit. Saved as the version's analysis, so it can get suggestions. */
  analysis?: MeasuredVideo;
  /** A creative edit's HyperFrames composition, written by Claude Code. A revision of it starts from this. */
  composition?: string;
}

export const jobStatuses = [
  "queued", "initializing", "analyzing", "transcribing", "editing",
  "rendering", "uploading", "completed", "failed",
] as const;

export type JobStatus = typeof jobStatuses[number];
export type EditPreview = "source" | "styled";
export type JobEvent = {
  jobId: string;
  progress: number;
  message?: string;
} & (
  | { status: Exclude<JobStatus, "completed" | "failed">; preview?: EditPreview }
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

export interface EditTimeline {
  clipAssetIds: string[];
  brollAssetIds: string[];
}

export interface JobRecord {
  id: string;
  projectId: string;
  sourceAssetId?: string;
  timeline?: EditTimeline;
  executionId?: string;
  event: JobEvent;
  credits: number;
  /** Creem customer-credits transaction that paid for the job, reversed if the job fails. */
  creditTransactionId?: string;
  createdAt: string;
  updatedAt: string;
  revisionOf?: string;
  /** Missing on jobs created before render mode existed; treat as "autonomous". */
  mode?: EditMode;
  /** The plan rendered, in render mode. */
  plan?: EditPlan;
}

/** Where trend radar stories come from: web news, research papers and releases, or one social platform. */
export const trendSources = ["news", "research", "instagram", "tiktok", "x", "youtube"] as const;
export type TrendSource = (typeof trendSources)[number];

/** A creator's trend radar settings. */
export interface TrendSettings {
  /** At least one. Used by instant search and by new watches. */
  sources: TrendSource[];
}

/** How often a trend watch's Keenable monitor runs. */
export const trendIntervals = ["30m", "1h", "6h", "1d"] as const;
export type TrendInterval = (typeof trendIntervals)[number];

/**
 * A creator's standing watch over a niche, backed by one Keenable search monitor.
 * The monitor's webhook secret is stored next to it server-side and never leaves the server.
 */
export interface TrendWatch {
  id: string;
  ownerId: string;
  /** What the creator typed, e.g. "AI, machine learning". */
  niche: string;
  /** What we send Keenable, e.g. "breaking news in AI, machine learning". */
  query: string;
  interval: TrendInterval;
  /** Sources this watch covers, from the creator's settings when it was created. Missing on older watches: all web. */
  sources?: TrendSource[];
  keenableMonitorId: string;
  status: "active" | "paused" | "disabled";
  disabledReason?: string;
  /** "mock" when no KEENABLE_API_KEY is set and the watch is a local demo stand-in. */
  provider: "mock" | "keenable";
  createdAt: string;
  nextRunAt?: string;
}

/** One headline in the trend radar: from instant search or from a watch's monitor. */
export interface TrendItem {
  /** Keenable result ID, or a hash of the URL for search results. */
  id: string;
  ownerId: string;
  /** Missing for instant-search items. */
  watchId?: string;
  niche: string;
  title: string;
  url: string;
  /** One line on what the page reports. */
  summary?: string;
  /** Hostname of the source. */
  source: string;
  image?: string;
  publishedAt?: string;
  /** 1 to 5 for the niche, from Keenable monitors. */
  importance?: number;
  /** How many more outlets reported the same story. */
  sameStory?: number;
  /** Seeded from instant search when the watch was created (no importance score yet). */
  fromSearch?: boolean;
  /** Where the story came from. Missing on monitor results from an unrestricted watch. */
  sourceType?: TrendSource;
  /** For social posts: the account that posted, e.g. "Ajay Yadav (@thevibefounder)". */
  author?: string;
  /** Page text excerpt, used as research when a project starts from the item. */
  excerpt?: string;
  foundAt: string;
  provider: "mock" | "keenable";
}

// ---------------------------------------------------------------- content gaps

/** One Instagram post (usually a reel) seen while analysing a creator or their peers. */
export interface GapPost {
  url: string;
  /** Handle without "@". */
  author: string;
  caption: string;
  kind?: "reel" | "carousel" | "post";
  publishedAt?: string;
  /** Only when Keenable's snippet carried it; most posts have none. */
  likes?: number;
  comments?: number;
  /** Thumbnail (Instagram CDN URL, expires after some days), filled in after the analysis by addGapImages. */
  image?: string;
}

/** A content topic: one the creator covers, or a gap their peers cover and they don't. */
export interface GapTopic {
  id: string;
  /** 2 to 4 words, e.g. "Quant finance". */
  name: string;
  /** Instagram search query used to find peers' reels on it. */
  query: string;
  /** True when the creator posts about it; false marks a content gap. */
  covered: boolean;
  /** The creator's own posts on it (empty for a gap). */
  posts: GapPost[];
  /** Handles of peers who post about it. */
  peers: string[];
  /** Highest like count seen on any peer post on it, when known. */
  bestLikes?: number;
}

/** A similar creator found through the creator's topics. */
export interface GapPeer {
  /** Handle without "@". */
  handle: string;
  name?: string;
  url: string;
  followers?: number;
  /** Profile photo (Instagram CDN URL, expires after some days). */
  image?: string;
  /** IDs of topics (covered and gaps) they post about. */
  topicIds: string[];
  /** Their posts we found, best first. */
  posts: GapPost[];
}

/** A "post next" suggestion, linked to a topic and backed by real peer posts. */
export interface GapIdea {
  id: string;
  topicId: string;
  /** "gap": peers cover it, the creator doesn't. "double-down": the creator's topic that peers do well with. */
  kind: "gap" | "double-down";
  title: string;
  /** Opening line for the reel. */
  hook: string;
  /** One sentence on why, naming the evidence ("4 similar creators, best reel 9.2k likes"). */
  why: string;
  /** Peer posts that prove it. */
  proof: GapPost[];
  /** 0 to 100, for ranking. */
  score: number;
}

/** A content gaps analysis of one Instagram creator. */
export interface GapAnalysis {
  id: string;
  ownerId: string;
  /** Instagram handle without "@". */
  handle: string;
  profile: { name?: string; bio?: string; followers?: number; postCount?: number; image?: string };
  topics: GapTopic[];
  peers: GapPeer[];
  ideas: GapIdea[];
  createdAt: string;
  provider: "mock" | "keenable";
  /** When photos and reel thumbnails were last looked up (POST /api/gaps/:id/images). Missing ones are retried later. */
  imagesAddedAt?: string;
}

/** Where a brand lead stands in the creator's outreach. */
export type BrandLeadStatus = "new" | "contacted" | "replied" | "negotiating" | "won" | "passed";

/** How a placement shows it was paid: Instagram's "Paid partnership" label, or #ad / "sponsored by" / "brought to you by". */
export type BrandSignal = "paid partnership" | "sponsored";

/** Where a paid placement ran. */
export type BrandChannel = "instagram" | "youtube" | "newsletter";

/** A public paid placement: a creator's post, a YouTube video or a newsletter issue that the brand sponsored. */
export interface BrandEvidence {
  url: string;
  channel: BrandChannel;
  /** Instagram handle without "@", YouTube channel name, or newsletter name. */
  author: string;
  /** The text around the sponsorship. */
  caption: string;
  signal: BrandSignal;
  /** Discount code in the placement, if any. */
  code?: string;
  publishedAt?: string;
  /** Followers or subscribers, when the source shows them. */
  audience?: number;
  /** True when the author is one of the creator's similar creators from a content gaps analysis. */
  peer?: boolean;
}

/** A reel idea that builds the brand into the creator's own content. */
export interface BrandIdea {
  title: string;
  /** The first spoken sentence. */
  hook: string;
  /** How the brand appears in the video, in one sentence. */
  integration: string;
}

/** A brand that repeatedly pays creators in the creator's niche, kept in their lead list. */
export interface BrandLead {
  id: string;
  ownerId: string;
  /** Normalized brand name; one lead per brand and owner. */
  key: string;
  name: string;
  /** Instagram handle without "@", when known. */
  instagram?: string;
  website?: string;
  /** Favicon or logo URL from the brand's site. */
  logo?: string;
  category?: string;
  /** What the brand sells, in one or two sentences. */
  about?: string;
  /** Channels we saw it pay for in the niche. */
  channels: BrandChannel[];
  /** Distinct creators and newsletters in the niche we saw it pay. */
  sponsorCount: number;
  /** Only contact routes found in public sources: a partnerships email or page, or agencies named as running its creator campaigns. */
  contact?: { email?: string; url?: string; agencies?: string[] };
  /** Lines from sponsor databases, e.g. "Bluehost has sponsored 23 YouTube channels in 29 videos (sponsorradar.com)". */
  trackRecord: string[];
  /** Creators and newsletters we saw it sponsor. */
  sponsoredCreators: string[];
  evidence: BrandEvidence[];
  sources: { title: string; url: string }[];
  /** Why this brand fits this creator. */
  fit: string;
  /** 0 to 100, for ranking. */
  score: number;
  ideas: BrandIdea[];
  pitch: { subject: string; body: string };
  status: BrandLeadStatus;
  notes?: string;
  /** The creator handle it was found for. */
  handle: string;
  provider: "mock" | "keenable";
  createdAt: string;
  updatedAt: string;
}

/** One run of the brand finder. */
export interface BrandScan {
  id: string;
  ownerId: string;
  handle: string;
  /** The niche searched, in a few words. */
  niche: string;
  /** Leads found or refreshed by this scan, best first. */
  leadIds: string[];
  stats: { searches: number; sponsoredPosts: number; brands: number };
  provider: "mock" | "keenable";
  createdAt: string;
}
