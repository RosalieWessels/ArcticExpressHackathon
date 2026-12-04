import { z } from "zod";
import { creditPackIds } from "@/lib/creem/catalog";
import { jobStatuses, trendIntervals, trendSources } from "@/types";
import { captionColor, captionOptions, graphicLayerKinds, graphicLimits, graphicMotions, maxBrollClips, maxCutaways, maxPictures, maxPunches, maxStyleReferences, openingMotions, pictureShadows } from "@/worker/caption-plan";

export const id = z.string().trim().min(1).max(120);
export const topic = z.string().trim().min(1).max(300);
export const niche = z.string().trim().min(2, "Enter a niche, for example AI or machine learning.")
  .max(200, "Keep the niche under 200 characters.");
export const trendInterval = z.enum(trendIntervals);
export const trendSource = z.enum(trendSources);
export const trendSourceList = z.array(trendSource).min(1, "Choose at least one source.").max(trendSources.length)
  .transform((sources) => [...new Set(sources)]);
export const trendSettingsInput = z.object({ sources: trendSourceList });
export const createTrendWatchInput = z.object({ niche, interval: trendInterval.default("1h"), sources: trendSourceList.optional() });
/** An Instagram handle, "@handle", or profile URL; normalized to the bare handle. */
export const instagramHandle = z.string().trim().min(1, "Enter an Instagram handle.").max(200)
  .transform((value) => value.replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0].toLowerCase())
  .refine((value) => /^[a-z0-9._]{1,30}$/.test(value), "Enter a valid Instagram handle, like @chrispathway.");
export const createGapAnalysisInput = z.object({ handle: instagramHandle });
export const brandLeadStatus = z.enum(["new", "contacted", "replied", "negotiating", "won", "passed"]);
export const brandScanInput = z.object({
  handle: instagramHandle,
  niche: z.string().trim().max(120).optional().describe("Optional niche in a few words, e.g. \"AI coding tutorials\"; refines the search"),
});
export const updateBrandLeadInput = z.object({
  status: brandLeadStatus.optional(),
  notes: z.string().max(2000).optional(),
}).refine((value) => value.status !== undefined || value.notes !== undefined, "Send a status or notes.");
export const updateTrendWatchInput = z.object({ status: z.enum(["active", "paused"]) });
export const footageRole = z.enum(["clip", "broll"]);
export const maxClipsPerImport = 20;
export const clipIds = z.array(id).min(1).max(maxClipsPerImport)
  .describe("Footage asset IDs from the content library (list_content_library)");
export const createProjectInput = z.object({
  title: z.string().trim().min(1).max(120),
  creativeProfileId: id.optional(),
  assetIds: clipIds.optional().describe("Clips from the content library to start the project with"),
});

export const updateProjectInput = z.object({
  title: z.string().trim().min(1).max(120),
});

export const addClipsInput = z.object({ assetIds: clipIds });
export const clipRoleInput = z.object({ role: footageRole });
export const createProfileInput = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(400),
  traits: z.array(z.string().trim().min(1).max(80)).max(12),
});
export const researchContext = z.object({
  topic,
  summary: z.string().max(4000),
  sources: z.array(z.object({
    title: z.string().max(300),
    url: z.url({ protocol: /^https?$/ }),
    excerpt: z.string().max(1200).optional(),
  })).max(10),
  provider: z.enum(["mock", "keenable"]),
});
const videoContentTypes = ["video/mp4", "video/webm", "video/quicktime"] as const;
const imageContentTypes = ["image/jpeg", "image/png", "image/webp"] as const;
const uploadFields = {
  projectId: id,
  filename: z.string().trim().min(1).max(200),
};
export const uploadInput = z.object({
  ...uploadFields,
  contentType: z.enum([...videoContentTypes, ...imageContentTypes]),
  kind: z.enum(["footage", "reference", "image"]),
  /** Footage only. */
  role: footageRole.optional(),
}).refine(({ kind, contentType }) => (kind === "image") === contentType.startsWith("image/"), "The file type must match the media category.");
export const referenceLinkHosts = ["instagram.com", "tiktok.com", "youtube.com", "youtu.be"] as const;
export const referenceLinkInput = z.object({
  projectId: id,
  url: z.url({ protocol: /^https$/ }).max(500).refine((value) => {
    const host = new URL(value).hostname.replace(/^(www|m|vm)\./, "");
    return referenceLinkHosts.some((allowed) => host === allowed);
  }, "Paste an Instagram, TikTok or YouTube link."),
});
export const libraryLinkInput = referenceLinkInput.omit({ projectId: true });
export const libraryUploadInput = z.object({ filename: uploadFields.filename, contentType: z.enum(videoContentTypes) });
export const editInput = z.object({
  projectId: id,
  instructions: z.string().trim().min(1).max(4000),
  script: z.string().trim().max(10000).optional(),
  researchContext: researchContext.optional(),
  maxCredits: z.number().int().positive().optional(),
  revisionOf: id.optional(),
  sourceAssetId: id.optional(),
  /** Ready footage on the Studio timeline, in playback order. */
  timeline: z.object({
    clipAssetIds: z.array(id).min(1).max(50),
    brollAssetIds: z.array(id).max(maxBrollClips),
  }).refine(({ clipAssetIds, brollAssetIds }) => (
    new Set([...clipAssetIds, ...brollAssetIds]).size === clipAssetIds.length + brollAssetIds.length
  ), "Each video can appear only once in the input timeline.").optional(),
  /** Clips the studio shows as B-roll. Joined with the clips whose saved role is B-roll. */
  brollAssetIds: z.array(id).max(50).optional(),
  /** Add the creator's saved style references to this edit. Defaults to true. */
  useStyleLibrary: z.boolean().optional(),
});
const seconds = z.number().min(0).max(3600);
const aspect = z.enum(["9:16", "1:1", "16:9"]);
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour such as #1a2b3c.");

/** The timeline contract between Claude and the renderer. See `EditPlan` in types. */
export const editPlan = z.object({
  version: z.literal(1),
  aspect,
  targetSeconds: z.number().positive().max(600).optional(),
  clips: z.array(z.object({
    assetId: id,
    in: seconds.describe("Start in the source video, in seconds"),
    out: seconds.describe("End in the source video, in seconds"),
    speed: z.number().min(0.5).max(2).optional(),
    reframe: z.enum(["center", "face"]).optional(),
  })).min(1).max(60).describe("Clips in timeline order"),
  captions: z.object({
    style: z.enum(["word-pop", "line", "none"]),
    position: z.enum(["top", "center", "lower"]),
    font: z.string().trim().max(60).optional(),
    color: hexColor.optional(),
  }).optional(),
  overlays: z.array(z.object({
    text: z.string().trim().min(1).max(120),
    start: seconds.describe("Start on the output timeline, in seconds"),
    end: seconds.describe("End on the output timeline, in seconds"),
    style: z.enum(["hook", "label", "cta"]),
  })).max(20).optional(),
  transitions: z.array(z.object({
    afterClip: z.number().int().min(0).describe("Index of the clip the transition follows"),
    type: z.enum(["cut", "crossfade", "zoom", "whip"]),
    seconds: z.number().min(0).max(2),
  })).max(59).optional(),
  audio: z.object({
    musicAssetId: id.optional(),
    musicGainDb: z.number().min(-40).max(6).optional(),
    duckUnderSpeech: z.boolean().optional(),
    loudnessLufs: z.number().min(-30).max(-6).optional(),
  }).optional(),
  look: z.object({ preset: z.string().trim().min(1).max(40) }).optional(),
}).superRefine((plan, context) => {
  plan.clips.forEach((clip, index) => {
    if (clip.out <= clip.in) context.addIssue({ code: "custom", path: ["clips", index, "out"], message: "A clip must end after it starts." });
  });
  plan.overlays?.forEach((overlay, index) => {
    if (overlay.end <= overlay.start) context.addIssue({ code: "custom", path: ["overlays", index, "end"], message: "An overlay must end after it starts." });
  });
  plan.transitions?.forEach((transition, index) => {
    if (transition.afterClip >= plan.clips.length - 1) {
      context.addIssue({ code: "custom", path: ["transitions", index, "afterClip"], message: "A transition must sit between two clips." });
    }
  });
});

export const styleFingerprint = z.object({
  sourceAssetIds: z.array(id).max(20),
  avgShotSeconds: z.number().positive().max(120),
  cutsPerMinute: z.number().min(0).max(300),
  hookSeconds: z.number().min(0).max(30),
  typicalLengthSeconds: z.number().positive().max(600),
  aspect,
  captionStyle: z.string().trim().min(1).max(120),
  textDensity: z.enum(["none", "light", "heavy"]),
  musicEnergy: z.enum(["calm", "medium", "high"]),
  palette: z.array(hexColor).max(8),
  notes: z.string().trim().min(1).max(2000),
});

export const saveStyleInput = createProfileInput.extend({
  style: styleFingerprint,
  projectId: id.optional().describe("Also use this style for the project"),
});

export const analyzeInput = z.object({
  projectId: id.optional().describe("The project whose videos to analyze. Omit to analyze only style library videos"),
  assetIds: z.array(id).min(1).max(10)
    .describe("Ready footage or reference assets from get_project, and saved style references from list_style_library"),
});

export const suggestionsInput = z.object({
  assetId: id.describe("The video to get suggestions for: a completed job ID (a version's video has its job's ID), or a footage, "
    + "reference or style library asset ID"),
});

const graphicWord = z.number().int().min(0).max(graphicLimits.word);
const percent = z.number().min(0).max(100);
const displacement = z.number().min(-100).max(100);
const graphicLayer = z.object({
  kind: z.enum(graphicLayerKinds),
  value: z.string().max(graphicLimits.label),
  x: percent, y: percent, width: percent, height: percent, radius: percent,
  color: z.string().regex(captionColor),
  revealWord: graphicWord,
  poses: z.array(z.object({
    word: graphicWord, x: displacement, y: displacement,
    scale: z.number().min(0.1).max(2), opacity: z.number().min(0).max(1),
  })).max(graphicLimits.poses),
});
const graphicCue = z.object({
  startWord: graphicWord,
  endWord: graphicWord,
  items: z.array(z.object({
    logo: z.string().max(graphicLimits.logo),
    label: z.string().min(1).max(graphicLimits.label),
    badge: z.string().max(graphicLimits.badge),
  })).max(graphicLimits.items),
  stepCount: z.number().int().min(0).max(graphicLimits.steps),
  stepWords: z.array(graphicWord).max(graphicLimits.steps - 1),
  background: z.string().regex(captionColor),
  color: z.string().regex(captionColor),
  accent: z.string().regex(captionColor),
  motion: z.enum(graphicMotions),
  layers: z.array(graphicLayer).max(graphicLimits.layers).optional(),
});

export const jobEventInput = z.object({
  jobId: id,
  status: z.enum(jobStatuses),
  progress: z.number().int().min(0).max(100),
  message: z.string().max(500).optional(),
  preview: z.enum(["source", "styled"]).optional(),
  result: z.object({
    jobId: id,
    outputObjectKey: z.string().min(1).max(500),
    durationSeconds: z.number().positive(),
    creativeProfile: createProfileInput.extend({ id, ownerId: id }).optional(),
    captions: z.object({
      plan: z.object({
        captions: z.enum(captionOptions.captions),
        treatment: z.enum(captionOptions.treatment),
        letterCase: z.enum(captionOptions.letterCase),
        motion: z.enum(captionOptions.motion),
        layout: z.enum(captionOptions.layout),
        scale: z.enum(captionOptions.scale),
        weight: z.enum(captionOptions.weight),
        color: z.string().regex(captionColor),
        background: z.string().regex(captionColor),
        accent: z.string().regex(captionColor),
        wordsPerLine: z.number().int().min(1).max(3),
        openingLabel: z.string().max(36),
        openingMotion: z.enum(openingMotions).optional(),
        pictures: z.array(z.object({
          word: z.string().max(60), query: z.string().max(100), assetId: id.optional(), at: seconds.optional(),
        })).max(maxPictures),
        graphics: z.array(graphicCue).max(graphicLimits.cues).optional(),
        punches: z.array(graphicWord).max(maxPunches).optional(),
        cutaways: z.array(z.object({
          clip: z.string().min(1).max(200), startWord: graphicWord, endWord: graphicWord, from: z.number().min(0).max(3600),
        })).max(maxCutaways).optional(),
        pictureStyle: z.object({
          border: z.number().min(0).max(40), borderColor: z.string().regex(captionColor), radius: z.number().min(0).max(120),
          shadow: z.enum(pictureShadows), tilt: z.number().min(0).max(15),
        }).optional(),
      }),
      referencesAnalyzed: z.number().int().min(0).max(maxStyleReferences),
      referencesRequested: z.number().int().min(0).max(maxStyleReferences),
      broll: z.object({
        sent: z.number().int().min(0).max(maxBrollClips),
        used: z.number().int().min(0).max(maxCutaways),
        cutaways: z.array(z.object({
          clip: z.string().min(1).max(200),
          start: seconds,
          end: seconds,
        }).refine(({ start, end }) => end > start)).max(maxCutaways).optional(),
      }).optional(),
    }).refine(({ referencesAnalyzed, referencesRequested }) => referencesAnalyzed <= referencesRequested).optional(),
    // Checked on its own with measuredVideoInput, so a bad measurement is dropped instead of rejecting the completed edit.
    analysis: z.unknown().optional(),
    // A creative edit's composition (worker/creative-edit.ts), kept so a revision can start from it. Bounded to fit a Firestore document.
    composition: z.string().max(600_000).optional(),
  }).optional(),
});
const measuredSeconds = z.number().min(0).max(3600);
/** The Boat worker's measurements of a finished edit (worker/measure.ts). Bounds sit above the worker's own caps. */
export const measuredVideoInput = z.object({
  durationSeconds: z.number().positive().max(3600),
  width: z.number().int().positive().max(10000).optional(),
  height: z.number().int().positive().max(10000).optional(),
  shots: z.array(z.object({ start: measuredSeconds, end: measuredSeconds })).min(1).max(500),
  avgShotSeconds: z.number().positive().max(3600),
  cutsPerMinute: z.number().min(0).max(10000),
  transcript: z.array(z.object({ start: measuredSeconds, end: measuredSeconds, text: z.string().max(400) })).max(300),
  loudnessLufs: z.number().min(-100).max(10).optional(),
});
export const checkoutInput = z.object({
  packId: z.enum(creditPackIds),
  discountCode: z.preprocess(
    (value) => typeof value === "string" && !value.trim() ? undefined : value,
    z.string().trim().regex(/^[A-Za-z0-9_-]{2,40}$/, "Discount codes use letters, numbers, dashes or underscores.").optional(),
  ),
});
const optionalText = (schema: z.ZodType<string>) =>
  z.preprocess((value) => typeof value === "string" && !value.trim() ? undefined : value, schema.optional());
/** Atelier sets the author share (70%), so a seller only picks the price, a sample reel and where to be paid. */
export const publishStyleInput = z.object({
  price: z.number().int().min(100).max(100000),
  sampleAssetId: z.string({ error: "Pick a sample reel from your own videos." }).trim().min(1, "Pick a sample reel from your own videos.").max(120),
  payoutStoreId: optionalText(z.string().trim().regex(/^sto_[A-Za-z0-9]+$/, "Creem store IDs look like sto_…")),
  payoutEmail: optionalText(z.email("Enter a valid payout email.")),
})
  .refine((input) => !(input.payoutStoreId && input.payoutEmail), { message: "Choose a payout store ID or an email, not both." })
  .refine((input) => input.payoutStoreId || input.payoutEmail, { message: "Add a payout email so Creem can pay your share." });
