import { z } from "zod";
import { creditPackIds } from "@/lib/creem/catalog";
import { jobStatuses } from "@/types";

export const id = z.string().trim().min(1).max(120);
export const topic = z.string().trim().min(1).max(300);
export const createProjectInput = z.object({
  title: z.string().trim().min(1).max(120),
  creativeProfileId: id.optional(),
});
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
export const uploadInput = z.object({
  projectId: id,
  filename: z.string().trim().min(1).max(200),
  contentType: z.enum(["video/mp4", "video/webm", "video/quicktime"]),
  kind: z.enum(["footage", "reference"]),
});
export const editInput = z.object({
  projectId: id,
  instructions: z.string().trim().min(1).max(4000),
  script: z.string().trim().max(10000).optional(),
  researchContext: researchContext.optional(),
  maxCredits: z.number().int().positive().optional(),
  revisionOf: id.optional(),
});
export const jobEventInput = z.object({
  jobId: id,
  status: z.enum(jobStatuses),
  progress: z.number().int().min(0).max(100),
  message: z.string().max(500).optional(),
  result: z.object({
    jobId: id,
    outputObjectKey: z.string().min(1).max(500),
    durationSeconds: z.number().positive(),
    creativeProfile: createProfileInput.extend({ id, ownerId: id }).optional(),
  }).optional(),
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
export const publishStyleInput = z.object({
  price: z.number().int().min(100).max(100000),
  sharePercent: z.number().int().min(1).max(100),
  payoutStoreId: optionalText(z.string().trim().regex(/^sto_[A-Za-z0-9]+$/, "Creem store IDs look like sto_…")),
  payoutEmail: optionalText(z.email("Enter a valid payout email.")),
}).refine((input) => !(input.payoutStoreId && input.payoutEmail), { message: "Choose a payout store ID or an email, not both." });
