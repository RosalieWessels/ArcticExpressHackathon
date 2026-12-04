import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import {
  Keenable, KeenableAPIError, KeenableAuthError, KeenableConnectionError, KeenableInsufficientCreditsError, KeenableRateLimitError,
  type SearchResult,
} from "keenable";
import { z } from "zod";
import { AppError } from "@/lib/http";
import { createProject } from "@/lib/projects";
import { store } from "@/lib/projects/store";
import type {
  BrandChannel, BrandEvidence, BrandIdea, BrandLead, BrandLeadStatus, BrandScan, BrandSignal, GapAnalysis, Project, ResearchContext, User,
} from "@/types";
import { anthropicClient, hasAnthropicKey } from "@/lib/anthropic/keys";

/**
 * Brand deals: finds brands that repeatedly pay for sponsorships in a creator's niche, and keeps them as leads.
 *
 * 1. **The creator.** Niche, topics and similar creators come from their latest content gaps analysis when there is
 *    one; otherwise Keenable reads their Instagram profile and Claude names the niche.
 * 2. **Paid placements.** Keenable searches three channels for each topic: Instagram posts with a "Paid partnership"
 *    label, #ad or "sponsored by"; YouTube videos that say "this video is sponsored by"; and beehiiv and Substack
 *    newsletter issues "brought to you by" a sponsor. Similar creators' Instagram posts are searched too. Only
 *    placements that show they were paid count: discount codes, affiliate links and gifts alone don't.
 * 3. **Brands.** Claude names the brand that paid for each placement. A brand qualifies when it paid at least two
 *    different creators or newsletters in the niche, or one here and a sponsor database records it paying three or more.
 * 4. **Track record and contact.** Keenable web searches find sponsor-database lines (SponsorRadar, sponsrs.link,
 *    CollabFeed, SponsorGap and others) and how to reach the brand's partnerships team or the agencies that run its
 *    creator campaigns. Ambassador, campus, student, affiliate and referral programmes are dropped. Claude writes
 *    what the brand sells, why it fits, two reel ideas and a pitch for a paid integration. Emails, links and agency
 *    names are kept only when they appear in a source Keenable returned.
 *
 * Leads are merged into the creator's lead list by brand, keeping their status and notes.
 */

/** Reading placements needs judgement; writing one lead is quick work. */
const model = "claude-opus-5-5";
const writerModel = "claude-sonnet-5-5";
const maxLeads = 8;
const candidatesToCheck = 12;
const maxPosts = 80;
const peersToSearch = 6;
const topicsToSearch = 4;
const totalBudgetMs = 105_000;

function client() {
  const apiKey = process.env.KEENABLE_API_KEY;
  return apiKey ? new Keenable({ apiKey, timeoutMs: 20_000, maxRetries: 1, clientSource: "Atelier brand deals" }) : undefined;
}

const claudeReady = hasAnthropicKey;

function keenableError(error: unknown): never {
  if (error instanceof AppError) throw error;
  if (error instanceof KeenableRateLimitError) {
    throw new AppError(429, `Keenable is rate limiting requests. Try again${error.retryAfterSeconds ? ` in ${error.retryAfterSeconds}s` : " shortly"}.`);
  }
  if (error instanceof KeenableInsufficientCreditsError) throw new AppError(402, "The team's Keenable account is out of credits.");
  if (error instanceof KeenableAuthError) throw new AppError(502, "Keenable refused the API key. Check KEENABLE_API_KEY.");
  if (error instanceof KeenableAPIError && error.statusCode === 400) throw new AppError(400, error.message);
  if (error instanceof KeenableConnectionError) throw new AppError(504, "Keenable did not answer in time. Try again.");
  throw new AppError(502, "Keenable is unavailable.");
}

/** Like `Promise.allSettled`, but anything still running after `ms` counts as rejected. */
async function settle<T>(tasks: Promise<T>[], ms: number): Promise<PromiseSettledResult<T>[]> {
  const late = Symbol("late");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<typeof late>((resolve) => { timer = setTimeout(() => resolve(late), Math.max(ms, 0)); });
  const results = await Promise.all(tasks.map((task) => Promise.race([task, deadline]).then(
    (value): PromiseSettledResult<T> => value === late ? { status: "rejected", reason: new Error("timed out") } : { status: "fulfilled", value: value as T },
    (reason): PromiseSettledResult<T> => ({ status: "rejected", reason }),
  )));
  clearTimeout(timer);
  return results;
}

const debug = (...args: unknown[]) => { if (process.env.BRANDS_DEBUG === "1") console.log("[brands]", ...args); };

// ---------------------------------------------------------------- text helpers

const profileUrl = (handle: string) => `https://www.instagram.com/${handle}/`;
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const clean = (text: string) => text.replace(/\s+/g, " ").trim();

/** "335,345", "1.2K", "3M" -> number. */
function count(value: string | undefined) {
  if (!value) return undefined;
  const match = value.trim().match(/^([\d.,]+)\s*([KkMm])?$/);
  if (!match) return undefined;
  const scale = match[2] ? (match[2].toLowerCase() === "k" ? 1_000 : 1_000_000) : 1;
  const number = match[2] ? Number.parseFloat(match[1].replace(/,/g, "")) : Number.parseInt(match[1].replace(/[,.]/g, ""), 10);
  return Number.isFinite(number) ? Math.round(number * scale) : undefined;
}

function isoDate(value: string | undefined) {
  if (!value) return undefined;
  const time = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : `${value} 12:00:00 UTC`);
  return Number.isFinite(time) && time <= Date.now() + 86_400_000 ? new Date(time).toISOString() : undefined;
}

/** One lead per brand: "Brilliant.org", "brilliant" and "Brilliant Inc." share a key. */
export function brandKey(name: string) {
  return name.toLowerCase().replace(/\.(com|org|io|ai|app|co|dev)\b/g, "").replace(/\b(inc|llc|ltd|gmbh|official|app|hq)\b/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Lowercase letters and digits of a name, for matching it in a domain ("Brilliant.org" -> "brilliant"). */
const slugOf = (name: string) => brandKey(name).replace(/[^a-z0-9]/g, "");

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };

/** Programmes that aren't paid sponsorships. Sources and links that match are dropped everywhere. */
const unpaidProgramme = /ambassador|campus|student|affiliate|referral|reseller|partner[-_ ]?program|agency[-_ ]?partner|become[-_ ]?a[-_ ]?partner|developer[-_ ]?program/i;

/** Sponsor databases: their search snippets carry counts like "sponsored 23 YouTube channels". */
const sponsorDatabase = /sponsorradar|getsponsored|sponsrs|collabfeed|whosponsorsit|whosponsorsstuff|sponsorgap|adalmanac|sponsorread|commonshake|discoversponsors|passionfroot|paved\.com|creatorsjet|podscan|magellan/;

/** True when `host` is plausibly the brand's own domain: "deepgram.com", "helloambi.com", "bluedotsapp.com", but not "ambirobotics.com". */
function ownsHost(name: string, host: string) {
  const slug = slugOf(name);
  if (slug.length < 3 || notOwnSite.test(host)) return false;
  const labels = host.split(".");
  const label = (labels.length > 2 && /^(co|com)$/.test(labels.at(-2)!) ? labels.at(-3) : labels.at(-2))?.replace(/[^a-z0-9]/g, "") ?? "";
  if (label === slug) return true;
  const affixes = /^(get|try|use|join|go|hello|hey|my|the|app|apps|hq|ai|io|labs|inc|official|s|sapp)$/;
  if (label.startsWith(slug)) return affixes.test(label.slice(slug.length)) || (slug.length >= 6 && label.length - slug.length <= 4);
  if (label.endsWith(slug)) return affixes.test(label.slice(0, label.length - slug.length));
  return false;
}

/** Sites that are never a brand's own website. */
const notOwnSite = new RegExp(`${sponsorDatabase.source}|reddit|quora|medium\\.com|youtube|instagram|tiktok|linkedin|wikipedia|trustpilot|glassdoor|crunchbase|substack|beehiiv|x\\.com|twitter|facebook`);

// ---------------------------------------------------------------- paid placements

/** Wording that marks a paid placement, and the sentence we quote around it. */
const paidWords = /paid partnership|#paidpartnership|#ad\b|#ads\b|#sponsored|sponsored by|is (?:kindly )?sponsored|(?:kindly )?sponsoring (?:this|today)|for sponsoring|brought to you by|today[’']s sponsor|thanks to our sponsors?|presented (?:to you )?by|in partnership with|together with|#werbung|#anzeige|utm_medium=newsletter[-_]?sponsor/i;

function signalOf(text: string, channel: BrandChannel): BrandSignal | undefined {
  if (channel === "instagram" && /paid partnership|#paidpartnership/i.test(text)) return "paid partnership";
  if (channel === "instagram" && /in partnership with|together with/i.test(text) && !/#ad\b|#sponsored|sponsored by/i.test(text)) return undefined;
  return paidWords.test(text) ? "sponsored" : undefined;
}

/** The text around the sponsorship, so the brand's name is in what we quote. */
function around(text: string, max = 420) {
  const at = text.search(paidWords);
  if (at < 0 || text.length <= max) return clip(text, max);
  const start = Math.max(0, at - 120);
  return clip(`${start > 0 ? "…" : ""}${text.slice(start)}`, max);
}

const notCodes = new Set(["for", "at", "to", "in", "below", "and", "the", "link", "bio", "is", "on", "with", "when", "off", "here"]);

function codeOf(caption: string) {
  const match = caption.match(/\b(?:code|coupon)\s*[:：]?\s*["“'`]?([A-Za-z0-9][A-Za-z0-9_-]{2,19})\b/i);
  return match && !notCodes.has(match[1].toLowerCase()) ? match[1] : undefined;
}

interface Post {
  url: string;
  channel: BrandChannel;
  author: string;
  /** Who ran the placement, for counting distinct sponsors: handle, channel or video, newsletter host. */
  sponsorId: string;
  caption: string;
  signal: BrandSignal;
  code?: string;
  publishedAt?: string;
  audience?: number;
  peer: boolean;
}

const notCreators = new Set(["instagram", "explore", "popular", "reel", "reels", "p", "stories", "accounts", "about", "legal", "tv", "direct", "web"]);
const igPrefix = /^(?:…\s*)?(?:([\d.,]+[KkMm]?)\s+likes?,\s*)?(?:([\d.,]+[KkMm]?)\s+comments?\s*-\s*)?(?:([\w.]+)\s+)?on\s+([A-Z][a-z]+ \d{1,2}, \d{4})\s*:\s*["“]?/;

const published = (result: SearchResult, fallback?: string) =>
  (result.publishedAt && Date.parse(result.publishedAt) <= Date.now() ? result.publishedAt : undefined) ?? isoDate(fallback);

function instagramPost(result: SearchResult, url: URL, peers: Set<string>): Post | undefined {
  const parts = url.pathname.split("/").filter(Boolean);
  const isPost = ["reel", "reels", "p", "tv"].includes(parts[0]) && Boolean(parts[1]);
  if (!isPost) return undefined;
  const snippet = result.snippet ?? "";
  const head = snippet.match(igPrefix);
  const author = (result.title?.match(/\(@([\w.]+)\)/)?.[1] ?? head?.[3])?.toLowerCase();
  if (!author || notCreators.has(author)) return undefined;
  const caption = clean(snippet.slice(head?.[0].length ?? 0).replace(/["”]\s*$/, "").replace(/^…\s*/, ""));
  const signal = signalOf(caption, "instagram");
  if (!signal || caption.length < 20) return undefined;
  return {
    url: `https://www.instagram.com/${parts[0] === "reels" ? "reel" : parts[0]}/${parts[1]}/`, channel: "instagram",
    author, sponsorId: `instagram:${author}`, caption: around(caption), signal, code: codeOf(caption), publishedAt: published(result, head?.[4]), peer: peers.has(author),
  };
}

/** A sponsored YouTube video. Keenable's snippet sometimes names the channel; otherwise the video's title stands in. */
function youtubeVideo(result: SearchResult, url: URL): Post | undefined {
  if (!/^\/(watch|shorts\/)/.test(url.pathname)) return undefined;
  const snippet = clean(result.snippet ?? "");
  const signal = signalOf(snippet, "youtube");
  if (!signal) return undefined;
  const by = snippet.match(/Video by (.+?) \(([\d.,]+[KkMm]?) subscribers\)(?:\s*·\s*(\d{4}-\d{2}-\d{2}))?/);
  const video = url.searchParams.get("v") ?? url.pathname.split("/").at(-1) ?? result.url;
  const title = clean(result.title ?? "").replace(/\s*-\s*YouTube$/, "");
  const channel = by?.[1]?.trim();
  return {
    url: `https://www.youtube.com/watch?v=${video}`, channel: "youtube", author: clip(channel ?? `“${title || "YouTube video"}”`, 70),
    sponsorId: channel ? `youtube:${channel.toLowerCase()}` : `youtube-video:${video}`,
    caption: around(snippet), signal, code: codeOf(snippet), publishedAt: published(result, by?.[3]), audience: count(by?.[2]), peer: false,
  };
}

/** "ai-spotlight.beehiiv.com" -> "AI Spotlight"; "newsletter.mkt1.co" -> "Mkt1". */
function newsletterName(host: string) {
  const parts = host.split(".");
  const platform = /beehiiv|substack|ghost|buttondown|kit|convertkit/.test(parts.at(-2) ?? "");
  const word = platform ? parts[0] : parts.filter((part) => !/^(www|newsletter|news|mail|blog|read)$/.test(part)).at(-2) ?? parts[0];
  return word.split(/[-_]+/).map((piece) => (/^(ai|ml|ux|ui|seo|vc)$/i.test(piece) ? piece.toUpperCase() : piece.charAt(0).toUpperCase() + piece.slice(1))).join(" ");
}

function newsletterIssue(result: SearchResult, url: URL): Post | undefined {
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "substack.com" || host === "beehiiv.com" || notOwnSite.test(host.replace(/substack|beehiiv/g, ""))) return undefined;
  if (url.pathname === "/" || url.pathname === "") return undefined;
  const snippet = clean(result.snippet ?? "");
  const signal = signalOf(snippet, "newsletter");
  if (!signal) return undefined;
  return {
    url: result.url, channel: "newsletter", author: newsletterName(host), sponsorId: `newsletter:${host}`, caption: around(snippet), signal, code: codeOf(snippet),
    publishedAt: published(result), peer: false,
  };
}

function paidPost(result: SearchResult, channel: BrandChannel, peers: Set<string>): Post | undefined {
  let url: URL;
  try { url = new URL(result.url); } catch { return undefined; }
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (channel === "instagram") return /(^|\.)instagram\.com$/.test(host) ? instagramPost(result, url, peers) : undefined;
  if (channel === "youtube") return /(^|\.)youtube\.com$/.test(host) ? youtubeVideo(result, url) : undefined;
  return newsletterIssue(result, url);
}

interface Search { channel: BrandChannel; peer?: string; run: Promise<SearchResult[]> }

async function search(keenable: Keenable, query: string, options: { site?: string; objective: string; maxResults: number }) {
  return (await keenable.search(query, { ...options, snippetMaxLength: 500 })).results;
}

function placementSearches(keenable: Keenable, creator: Creator): Search[] {
  const topics = creator.topics.slice(0, topicsToSearch);
  const searches: Search[] = [];
  for (const topic of topics) {
    searches.push({
      channel: "instagram",
      run: search(keenable, `${topic} "paid partnership" OR "sponsored by" OR #ad OR #sponsored`, {
        site: "instagram.com", maxResults: 20,
        objective: `Instagram reels by creators about ${topic} that a brand paid for: a "Paid partnership" label, #ad or "sponsored by" naming the brand.`,
      }),
    });
  }
  for (const topic of topics.slice(0, 3)) {
    searches.push({
      channel: "youtube",
      run: search(keenable, `${topic} "this video is sponsored by" OR "thanks to" "for sponsoring"`, {
        site: "youtube.com", maxResults: 15,
        objective: `YouTube videos by creators about ${topic} whose description says which brand sponsored the video.`,
      }),
    });
    for (const site of ["beehiiv.com", "substack.com"]) {
      searches.push({
        channel: "newsletter",
        run: search(keenable, `${topic} newsletter "brought to you by" OR "sponsored by" OR "today's sponsor" OR "together with"`, {
          site, maxResults: 15,
          objective: `Newsletter issues about ${topic} that name the brand paying to sponsor that issue.`,
        }),
      });
    }
  }
  for (const peer of [...creator.peers].slice(0, peersToSearch)) {
    searches.push({
      channel: "instagram", peer,
      run: search(keenable, `${peer} "paid partnership" OR "sponsored by" OR #ad`, {
        site: "instagram.com", maxResults: 10,
        objective: `Instagram posts by the creator @${peer} that a brand paid for: a "Paid partnership" label, #ad or "sponsored by".`,
      }),
    });
  }
  return searches;
}

// ---------------------------------------------------------------- the creator

interface Creator {
  handle: string;
  name?: string;
  bio?: string;
  followers?: number;
  niche: string;
  topics: string[];
  peers: Set<string>;
  recent: string[];
}

const nicheSchema = z.object({
  name: z.string().nullable(),
  niche: z.string().describe("The creator's niche in 2 to 5 words"),
  topics: z.array(z.string()).describe("3 to 5 specific content topics, 1 to 4 words each, that sponsors would search for"),
});

async function claudeJson<T extends z.ZodType>(schema: T, system: string, text: string, effort: "low" | "medium", timeoutMs = 45_000, useModel = model): Promise<z.infer<T>> {
  if (timeoutMs < 8_000) throw new Error("No time left for Claude");
  const anthropic = anthropicClient({ timeout: timeoutMs, maxRetries: 0 });
  const response = await anthropic.beta.messages.parse({
    model: useModel,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort, format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: "user", content: text }],
  });
  if (!response.parsed_output) throw new Error(`Claude returned no output (${response.stop_reason})`);
  return response.parsed_output as z.infer<T>;
}

function fromAnalysis(analysis: GapAnalysis, niche: string | undefined): Creator {
  const covered = analysis.topics.filter((topic) => topic.covered).map((topic) => topic.name);
  return {
    handle: analysis.handle,
    name: analysis.profile.name,
    bio: analysis.profile.bio,
    followers: analysis.profile.followers,
    niche: niche || covered.slice(0, 2).join(" and ") || analysis.handle,
    topics: [...new Set([...(niche ? [niche] : []), ...covered])].slice(0, topicsToSearch),
    peers: new Set(analysis.peers.map((peer) => peer.handle.toLowerCase())),
    recent: analysis.topics.flatMap((topic) => topic.posts.map((post) => post.caption)).filter(Boolean).slice(0, 8),
  };
}

/** Without Claude: Instagram's category line, then the creator's most used hashtags. */
function guessTopics(profile: string) {
  const category = profile.match(/^\s*Category\s*:\s*(.+)$/m)?.[1]?.trim();
  const tags = new Map<string, number>();
  for (const match of profile.matchAll(/#([\p{L}][\p{L}\p{N}_]{2,30})/gu)) {
    const tag = match[1].toLowerCase();
    if (!/^(fyp|foryou|viral|reels?|explore|instagood|trending|love|ad|sponsored|gifted)$/.test(tag)) tags.set(tag, (tags.get(tag) ?? 0) + 1);
  }
  const top = [...tags].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([tag]) => tag.replace(/_/g, " "));
  return [...new Set([...(category ? [category] : []), ...top])];
}

async function readCreator(keenable: Keenable, user: User, handle: string, niche: string | undefined): Promise<Creator> {
  const analyses = await store().listGapAnalyses(user.id, 20);
  const analysis = analyses.find((entry) => entry.handle === handle && entry.provider === "keenable");
  if (analysis) return fromAnalysis(analysis, niche);

  const [page] = (await keenable.fetch([profileUrl(handle)], { maxChars: 12_000, maxAgeHours: 72 })).results;
  const text = page && !page.error ? page.content ?? "" : "";
  const counts = text.match(/([\d.,]+[KkMm]?)\s+posts?\s*·\s*([\d.,]+[KkMm]?)\s+followers/i);
  const base = { handle, followers: count(counts?.[2]), peers: new Set<string>(), bio: undefined as string | undefined };
  if (!text && !niche) throw new AppError(404, `We couldn't read @${handle} on Instagram. Add your niche in a few words and try again.`);
  const recent = [...text.matchAll(/^\s*[-*]\s*(?:Reel|Carousel|Post|Photo|Video)s?\s*·[^:]*:\s*(.+)$/gm)].map((match) => clip(match[1], 300)).slice(0, 8);
  if (text && claudeReady()) {
    try {
      const read = await claudeJson(nicheSchema,
        "You read a creator's public Instagram profile and describe their content niche precisely, for finding brands that pay to sponsor similar creators.",
        `${niche ? `The creator describes their niche as: ${niche}\n\n` : ""}Profile page:\n${clip(text, 10_000)}`, "low");
      return {
        ...base, name: read.name ?? undefined, niche: niche || read.niche, recent,
        topics: [...new Set([...(niche ? [niche] : []), ...read.topics])].slice(0, topicsToSearch),
      };
    } catch (error) {
      debug("niche read failed", error);
    }
  }
  const guessed = niche ? [niche] : guessTopics(text);
  if (!guessed.length) throw new AppError(422, "Add your niche in a few words so we know which brands to look for.");
  return { ...base, niche: niche || guessed.slice(0, 2).join(" and "), topics: guessed.slice(0, topicsToSearch), recent };
}

// ---------------------------------------------------------------- brands from placements

const extraction = z.object({
  brands: z.array(z.object({
    name: z.string().describe("The brand's usual name, e.g. \"Brilliant\" or \"Bluehost\""),
    instagram: z.string().nullable().describe("The brand's Instagram handle without @, only when a placement tags it"),
    product: z.string().describe("What is promoted, in a few words"),
    category: z.string().describe("1 to 3 words, e.g. \"Learning app\", \"Web hosting\""),
    placements: z.array(z.number().int()).describe("Numbers of the placements this brand paid for"),
  })),
});

const extractionSystem = "You read paid placements (Instagram posts, YouTube video descriptions and newsletter issues) and name the brand "
  + "that paid for each one. A brand counts only when the text shows it paid: a paid partnership label, #ad, \"sponsored by\", \"brought to "
  + "you by\", \"today's sponsor\" or similar. Brands are companies, apps, products or services. Never list: the creator or newsletter "
  + "itself or its own products, courses or coaching; social platforms unless they sponsored the placement; ambassador, campus, student, "
  + "affiliate or referral programmes; or brands only mentioned in passing. Merge spellings of the same brand. Cite each placement by number.";

interface FoundBrand {
  key: string;
  name: string;
  instagram?: string;
  product?: string;
  category?: string;
  posts: Post[];
}

const sponsorsOf = (posts: Post[]) => new Set(posts.map((post) => post.sponsorId)).size;

/** One placement per sponsor first, then the rest, so the proof shows different creators. */
function distinctFirst(posts: Post[]) {
  const seen = new Set<string>();
  const first: Post[] = [];
  const rest: Post[] = [];
  for (const post of posts) (seen.has(post.sponsorId) ? rest : first).push(post), seen.add(post.sponsorId);
  return [...first, ...rest];
}

async function extractBrands(posts: Post[], creator: Creator, timeoutMs: number): Promise<FoundBrand[]> {
  let raw: z.infer<typeof extraction>["brands"] = [];
  if (claudeReady()) {
    try {
      const lines = posts.map((post, index) => {
        const where = post.channel === "instagram" ? `instagram @${post.author}` : `${post.channel} "${post.author}"`;
        return `[${index}] ${where}: ${post.caption}`;
      }).join("\n");
      raw = (await claudeJson(extraction, extractionSystem, `Placements:\n${lines}`, "low", timeoutMs)).brands;
    } catch (error) {
      debug("extraction failed, using patterns", error);
    }
  }
  if (!raw.length) raw = patternBrands(posts);
  const own = new Set([creator.handle, ...posts.map((post) => post.author)].map(brandKey));
  const brands = new Map<string, FoundBrand>();
  for (const entry of raw) {
    const key = brandKey(entry.name);
    if (key.length < 2 || own.has(key) || unpaidProgramme.test(entry.name)) continue;
    if (["instagram", "tiktok", "youtube", "facebook", "linktree", "gmail", "outlook", "yahoo", "icloud", "substack", "beehiiv"].includes(key)) continue;
    const cited = entry.placements.map((index) => posts[index]).filter((post): post is Post => Boolean(post));
    if (!cited.length) continue;
    const existing = brands.get(key);
    if (existing) {
      for (const post of cited) if (!existing.posts.includes(post)) existing.posts.push(post);
      continue;
    }
    brands.set(key, {
      key, name: clean(entry.name).slice(0, 60), instagram: entry.instagram?.replace(/^@/, "").toLowerCase() || undefined,
      product: entry.product || undefined, category: entry.category || undefined, posts: cited,
    });
  }
  return [...brands.values()];
}

/** Without Claude: names right after "sponsored by", "brought to you by" and similar, and brands tagged in paid Instagram posts. */
function patternBrands(posts: Post[]) {
  const found = new Map<string, z.infer<typeof extraction>["brands"][number]>();
  const after = /(?:sponsored by|brought to you by|today[’']s sponsor,?|presented by|paid partnership with|in partnership with|together with|thanks to)\s+(?:our friends at\s+)?\**\[?(@[\w.]+|[A-Z][\w&'-]*(?:\.(?:com|org|io|ai|app|dev|co))?(?:\s+[A-Z][\w&'-]*){0,2})/g;
  const filler = /^(this|the|my|our|you|your|them|it|a|an|all|everyone|me|today|us)$/i;
  const add = (raw: string, index: number) => {
    const tagged = raw.startsWith("@");
    const handle = tagged ? raw.slice(1).replace(/\.+$/, "").toLowerCase() : undefined;
    const words = handle?.split(/[._]+/).filter(Boolean) ?? [];
    const core = words.length > 1 ? words.filter((word) => !/^(dev|ai|app|hq|official|io|co|com|inc|global|team)$/.test(word)) : words;
    const name = tagged ? core.join(" ").replace(/\b\w/g, (letter) => letter.toUpperCase()) : raw.replace(/[.'-]+$/, "");
    const key = brandKey(name);
    if (!key || filler.test(name)) return;
    const entry = found.get(key) ?? { name, instagram: handle ?? null, product: "", category: "", placements: [] };
    if (!entry.placements.includes(index)) entry.placements.push(index);
    found.set(key, entry);
  };
  posts.forEach((post, index) => {
    for (const match of post.caption.matchAll(after)) add(match[1], index);
    if (post.channel === "instagram") {
      for (const match of post.caption.matchAll(/(?<![\w.])@([\w.]{3,30})/g)) {
        const tag = match[1].replace(/\.+$/, "").toLowerCase();
        if (tag !== post.author && !/\.(com|net|org|de|co|io)$/.test(tag) && /paid partnership with @/i.test(post.caption)) add(`@${tag}`, index);
      }
    }
  });
  return [...found.values()];
}

function scoreOf(posts: Post[], databaseCount: number | undefined) {
  const sponsors = sponsorsOf(posts);
  const channels = new Set(posts.map((post) => post.channel)).size;
  const peers = new Set(posts.filter((post) => post.peer).map((post) => post.author)).size;
  const newest = posts.map((post) => post.publishedAt ?? "").sort().at(-1);
  const days = newest ? (Date.now() - Date.parse(newest)) / 86_400_000 : undefined;
  const recency = days === undefined ? 4 : days <= 30 ? 12 : days <= 90 ? 8 : days <= 365 ? 5 : 1;
  const record = databaseCount ? Math.min(Math.log10(databaseCount + 1) / 2, 1) * 13 : 0;
  return Math.max(0, Math.min(100, Math.round(
    Math.min(sponsors, 6) / 6 * 45 + (channels - 1) * 7.5 + Math.min(peers, 2) / 2 * 15 + recency + record,
  )));
}

// ---------------------------------------------------------------- track record, contact, ideas and pitch

interface Source { title: string; url: string; text: string }

const countPattern = /(\d[\d,]*)\+?\s+(?:YouTube\s+|tracked\s+)?(creators|channels|youtubers|newsletters|podcasts)/i;

/** Sentences from sponsor-database sources that name this brand and give a count ("Bluehost has sponsored 23 YouTube channels"). */
function recordSentences(brand: FoundBrand, sources: Source[]) {
  const names = [brand.name.toLowerCase(), slugOf(brand.name)].filter((name) => name.length >= 3);
  const lines: { text: string; host: string; value: number }[] = [];
  for (const source of sources) {
    const host = hostOf(source.url);
    if (!sponsorDatabase.test(host)) continue;
    for (const sentence of `${source.title}. ${source.text}`.replace(/[*#|]/g, " ").split(/(?<=[.!?])\s+/)) {
      const lower = sentence.toLowerCase();
      const match = sentence.match(countPattern);
      if (!match || !names.some((name) => lower.includes(name))) continue;
      // The count must be about this brand, not a creator it lists: the brand's name comes before the number.
      if (!names.some((name) => lower.indexOf(name) >= 0 && lower.indexOf(name) < (match.index ?? 0))) continue;
      const value = Number.parseInt(match[1].replace(/,/g, ""), 10);
      if (Number.isFinite(value) && value < 10_000) lines.push({ text: clip(clean(sentence).replace(/\s+([.,;])/g, "$1").replace(/[.\s]+$/, ""), 170), host, value });
    }
  }
  return lines.sort((a, b) => b.value - a.value);
}

interface Details { sources: Source[]; logo?: string; website?: string; databaseCount?: number; trackRecord: string[] }

async function details(keenable: Keenable, brand: FoundBrand, ms: number): Promise<Details> {
  const started = Date.now();
  const [contactSearch, recordSearch] = await settle([
    keenable.search(`${brand.name} influencer marketing creator partnerships sponsorship inquiries contact`, {
      maxResults: 8, snippetMaxLength: 600, excludeDomains: ["linkedin.com"],
      objective: `How a creator can pitch ${brand.name}${brand.product ? ` (${brand.product})` : ""} for a paid sponsorship: its partnerships or influencer marketing team, a sponsorship inquiries email or "work with us" page, or the influencer marketing agency that runs its creator campaigns. Not ambassador, campus, student, affiliate or referral programmes.`,
    }),
    keenable.search(`${brand.name} sponsorships YouTube creators newsletters sponsored`, {
      maxResults: 8, snippetMaxLength: 400,
      objective: `How many YouTube channels, creators, newsletters or podcasts ${brand.name} has paid to sponsor, from sponsor databases such as SponsorRadar, sponsrs.link, CollabFeed or SponsorGap.`,
    }),
  ], ms);
  const results = [contactSearch, recordSearch].flatMap((run) => run.status === "fulfilled" ? run.value.results : []);
  const sources: Source[] = [];
  for (const result of results) {
    if (!/^https?:\/\//i.test(result.url) || sources.some((source) => source.url === result.url)) continue;
    const title = clean(result.title ?? hostOf(result.url));
    if (unpaidProgramme.test(result.url) || unpaidProgramme.test(title)) continue;
    sources.push({ title: title.slice(0, 160), url: result.url, text: clip(clean(result.snippet ?? ""), 700) });
  }
  const ownSite = (url: string) => ownsHost(brand.name, hostOf(url));
  const own = sources.filter((source) => ownSite(source.url));
  const contactPage = own.find((source) => /influencer|creator|partnership|sponsor|work-with-us|advertis|press|media|contact|collab/i.test(source.url)) ?? own[0];
  let logo: string | undefined;
  const left = ms - (Date.now() - started);
  if (contactPage && left > 3_000) {
    const [read] = await settle([keenable.fetch([contactPage.url], { maxChars: 5_000, maxAgeHours: 168 })], left);
    const page = read?.status === "fulfilled" ? read.value.results[0] : undefined;
    if (page && !page.error && page.content) contactPage.text = clip(clean(page.content), 2_800);
    if (page?.favicon && /^https:\/\//.test(page.favicon)) logo = page.favicon;
  }
  const record = recordSentences(brand, sources);
  return {
    sources: sources.slice(0, 9), logo,
    website: own[0] ? `https://${hostOf(own[0].url)}` : undefined,
    databaseCount: record[0]?.value,
    trackRecord: [...new Set(record.map((line) => `${line.text} (${line.host})`))].slice(0, 3),
  };
}

const writtenLead = z.object({
  website: z.string().nullable().describe("The brand's own website, only if it appears in the sources"),
  about: z.string().describe("What the brand sells, one or two plain sentences"),
  category: z.string(),
  contactEmail: z.string().nullable().describe("A partnerships, influencer, sponsorship, marketing or press email copied exactly from a source; null if none"),
  contactUrl: z.string().nullable().describe("The brand's page for partnership or sponsorship inquiries, copied exactly from a source; null if none"),
  agencies: z.array(z.string()).describe("Influencer marketing agencies the sources name as running this brand's creator campaigns; empty if none"),
  fit: z.string().describe("One sentence on why this brand fits this creator, naming the evidence"),
  ideas: z.array(z.object({ title: z.string(), hook: z.string(), integration: z.string() })).describe("Exactly two reel ideas"),
  pitchSubject: z.string(),
  pitchBody: z.string(),
});

const writerSystem = "You help a content creator land paid brand sponsorships. You get one brand, the paid placements we found where it "
  + "sponsored creators or newsletters in the creator's niche, and web search results about it. Write plainly and specifically, never hype. Rules: "
  + "(1) Emails, URLs and agency names must be copied exactly from the sources; if none fits, use null or an empty list. Never guess. "
  + "(2) Never suggest ambassador, campus, student, affiliate or referral programmes: this is about paid sponsorships only. "
  + "(3) No numbers, results or experiences that the input doesn't state. Use the creator's follower count only as given. "
  + "(4) Each idea is a reel in the creator's own niche with a paid integration of the brand: the title is under 70 characters, the hook is "
  + "the first spoken sentence, and the integration says in one sentence how the brand shows up and that it's labelled as a paid partnership. "
  + "(5) The pitch is an email from the creator to the brand's partnerships or influencer marketing team: first person, under 130 words, plain "
  + "text, short paragraphs. Open with who they are and what they make; say the brand already sponsors creators or newsletters in this niche "
  + "(name at most two from the placements); propose the first idea as a paid integration in one sentence; offer to send their media kit and "
  + "rates and ask about upcoming creator campaigns. Sign with the creator's name or handle. The subject is under 70 characters.";

interface Written {
  website?: string;
  about?: string;
  category?: string;
  contact?: BrandLead["contact"];
  fit: string;
  ideas: BrandIdea[];
  pitch: BrandLead["pitch"];
}

const channelWords: Record<BrandChannel, string> = { instagram: "Instagram creators", youtube: "YouTube channels", newsletter: "newsletters" };
const sponsorLabel = (post: Post) => (post.channel === "instagram" ? `@${post.author}` : post.author);

/** Partnerships page and email straight from the sources, used without Claude and as a backstop. */
function sourceFacts(brand: FoundBrand, sources: Source[]): Pick<Written, "contact" | "website"> {
  const ownSite = (url: string) => ownsHost(brand.name, hostOf(url));
  const own = sources.filter((source) => ownSite(source.url));
  const page = own.find((source) => /influencer|creator|partnership|sponsor|work-with-us|advertis|press|media-kit|collab/i.test(source.url));
  const emails = [...sources.map((source) => source.text).join(" ").matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)]
    .map((match) => match[0].toLowerCase().replace(/\.$/, ""))
    .filter((email) => /partner|creator|influenc|press|collab|sponsor|marketing|brand|social|media|^pr@/.test(email.split("@")[0])
      && !/affiliate|ambassador|campus|student|referral/.test(email) && ownSite(`https://${email.split("@")[1]}`));
  return {
    website: own[0] ? `https://${hostOf(own[0].url)}` : undefined,
    contact: emails[0] || page ? { email: emails[0], url: page?.url } : undefined,
  };
}

function templateWritten(brand: FoundBrand, creator: Creator, sources: Source[] = []): Written {
  const sponsors = [...new Set(brand.posts.map(sponsorLabel))];
  const channels = [...new Set(brand.posts.map((post) => channelWords[post.channel]))];
  const topic = creator.topics[0] ?? creator.niche;
  const lower = (text: string) => text.replace(/\b([A-Z])([a-z]+)\b/g, (word) => word.toLowerCase());
  const named = sponsors.slice(0, 2).join(" and ");
  const who = creator.name ?? `@${creator.handle}`;
  return {
    ...sourceFacts(brand, sources),
    about: brand.product ? `${brand.name}: ${brand.product}.` : undefined,
    category: brand.category,
    fit: `${brand.name} paid ${sponsors.length} ${channels.join(" and ")} in your niche, including ${named}.`,
    ideas: [
      { title: `How I use ${brand.name} for ${lower(topic)}`, hook: `This is the one tool I'd keep for ${lower(topic)}.`, integration: `Show ${brand.name} in a real task on screen, labelled as a paid partnership.` },
      { title: `${topic}: 3 mistakes and the fix`, hook: `I made all three of these mistakes so you don't have to.`, integration: `${brand.name} is the fix for the last mistake, in a labelled paid segment.` },
    ],
    pitch: {
      subject: `${who} x ${brand.name}: sponsoring my ${lower(creator.niche)} audience`,
      body: `Hi ${brand.name} partnerships team,\n\nI'm ${who}, and I make short videos about ${lower(creator.niche)}${creator.followers ? ` for ${creator.followers.toLocaleString("en-US")} followers` : ""} on Instagram. I've seen you sponsor ${named} in my niche.\n\nI'd love to do a paid integration: a reel on how I use ${brand.name} for ${lower(topic)}, labelled as a paid partnership.\n\nHappy to send my media kit and rates. Are you planning creator campaigns this quarter?\n\nThanks,\n${who}`,
    },
  };
}

/** Keeps an email, link or agency only when it appears in the sources Keenable returned. */
function verified(entry: z.infer<typeof writtenLead>, sources: Source[], brand: FoundBrand): Partial<Written> {
  const haystack = sources.map((source) => `${source.url} ${source.title} ${source.text}`).join(" ").toLowerCase();
  const hosts = new Set(sources.map((source) => hostOf(source.url)));
  const okUrl = (url: string | null | undefined) => {
    if (!url || !/^https?:\/\//i.test(url) || unpaidProgramme.test(url)) return undefined;
    return hosts.has(hostOf(url)) || haystack.includes(url.toLowerCase().replace(/\/$/, "")) ? url : undefined;
  };
  const email = entry.contactEmail?.trim().toLowerCase();
  const okEmail = email && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email) && !/affiliate|ambassador|campus|student|referral/.test(email) && haystack.includes(email) ? email : undefined;
  const website = okUrl(entry.website);
  const agencies = entry.agencies.map((name) => clean(name)).filter((name) => name.length >= 3 && haystack.includes(name.toLowerCase())).slice(0, 4);
  const contactUrl = okUrl(entry.contactUrl);
  return {
    website: website && ownsHost(brand.name, hostOf(website)) ? website : undefined,
    contact: okEmail || contactUrl || agencies.length ? { email: okEmail, url: contactUrl, agencies: agencies.length ? agencies : undefined } : undefined,
  };
}

async function writeLeads(brands: (FoundBrand & { sources: Source[] })[], creator: Creator, timeoutMs: number): Promise<Map<string, Written>> {
  const out = new Map(brands.map((brand) => [brand.key, templateWritten(brand, creator, brand.sources)]));
  if (!claudeReady() || !brands.length || timeoutMs < 8_000) return out;
  const creatorInput = {
    handle: creator.handle, name: creator.name, bio: creator.bio, followers: creator.followers,
    niche: creator.niche, topics: creator.topics, recentCaptions: creator.recent.map((caption) => clip(caption, 220)),
  };
  const runs = await settle(brands.map((brand) => claudeJson(writtenLead, writerSystem, `Write the lead for this brand.\n${JSON.stringify({
    creator: creatorInput,
    brand: {
      name: brand.name, instagram: brand.instagram, product: brand.product, category: brand.category,
      placements: brand.posts.slice(0, 6).map((post) => ({ channel: post.channel, sponsored: sponsorLabel(post), text: clip(post.caption, 300) })),
      sources: brand.sources.map((source) => ({ title: source.title, url: source.url, text: source.text })),
    },
  })}`, "low", timeoutMs, writerModel)), timeoutMs + 1_000);
  runs.forEach((run, index) => {
    const brand = brands[index];
    if (run.status !== "fulfilled") {
      debug("writing failed for", brand.name, run.reason instanceof Error ? run.reason.message : run.reason);
      return;
    }
    const entry = run.value;
    const fallback = out.get(brand.key)!;
    const ideas = entry.ideas.filter((idea) => idea.title && idea.hook).slice(0, 2)
      .map((idea) => ({ title: clip(idea.title, 90), hook: clip(idea.hook, 160), integration: clip(idea.integration, 220) }));
    const checked = verified(entry, brand.sources, brand);
    out.set(brand.key, {
      website: checked.website ?? fallback.website,
      contact: checked.contact || fallback.contact
        ? {
          email: checked.contact?.email ?? fallback.contact?.email,
          url: checked.contact?.url ?? fallback.contact?.url,
          agencies: checked.contact?.agencies,
        }
        : undefined,
      about: entry.about ? clip(entry.about, 320) : fallback.about,
      category: entry.category ? clip(entry.category, 40) : fallback.category,
      fit: entry.fit ? clip(entry.fit, 260) : fallback.fit,
      ideas: ideas.length === 2 ? ideas : fallback.ideas,
      pitch: entry.pitchBody ? { subject: clip(entry.pitchSubject, 90), body: entry.pitchBody.trim().slice(0, 1600) } : fallback.pitch,
    });
  });
  return out;
}

// ---------------------------------------------------------------- pipeline

async function runPipeline(keenable: Keenable, user: User, handle: string, niche: string | undefined) {
  const started = Date.now();
  const left = () => totalBudgetMs - (Date.now() - started);
  const creator = await readCreator(keenable, user, handle, niche);
  debug("creator", Date.now() - started, "ms", creator.niche, creator.topics, creator.peers.size, "peers");

  // Stage 2: paid placements on Instagram, YouTube and newsletters.
  const searches = placementSearches(keenable, creator);
  const runs = await settle(searches.map((entry) => entry.run), Math.min(25_000, left()));
  if (runs.every((run) => run.status === "rejected")) keenableError((runs[0] as PromiseRejectedResult).reason);
  const posts = new Map<string, Post>();
  runs.forEach((run, index) => {
    if (run.status !== "fulfilled") return;
    const { channel, peer } = searches[index];
    for (const result of run.value) {
      const post = paidPost(result, channel, creator.peers);
      if (!post || post.author.toLowerCase() === creator.handle || (peer && post.author !== peer)) continue;
      posts.set(post.url, post);
    }
  });
  const ranked = [...posts.values()].sort((a, b) => Number(b.peer) - Number(a.peer) || (b.audience ?? 0) - (a.audience ?? 0)
    || (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "")).slice(0, maxPosts);
  const byChannel = (channel: BrandChannel) => ranked.filter((post) => post.channel === channel).length;
  debug("posts", Date.now() - started, "ms", ranked.length, "paid:", byChannel("instagram"), "ig", byChannel("youtube"), "yt", byChannel("newsletter"), "nl");
  if (!ranked.length) throw new AppError(404, `We found no paid sponsorships for ${creator.niche}. Try describing your niche differently.`);

  // Stage 3: brands, repeat sponsors first.
  const found = (await extractBrands(ranked, creator, Math.min(30_000, left() - 50_000)))
    .sort((a, b) => Number(sponsorsOf(b.posts) >= 2) - Number(sponsorsOf(a.posts) >= 2) || scoreOf(b.posts, undefined) - scoreOf(a.posts, undefined))
    .slice(0, candidatesToCheck);
  debug("brands", Date.now() - started, "ms", found.map((brand) => `${brand.name}:${sponsorsOf(brand.posts)}`).join(" "));
  if (!found.length) throw new AppError(404, "We found paid placements but couldn't tell which brands were behind them. Try again.");

  // Stage 4: track record and contact; keep repeat sponsors only.
  const budget = Math.min(22_000, left() - 45_000);
  const checked = await settle(found.map((brand) => details(keenable, brand, budget)), budget + 2_000);
  const qualified = found.map((brand, index) => {
    const detail: Details = checked[index].status === "fulfilled" ? checked[index].value : { sources: [], trackRecord: [] };
    return { ...brand, ...detail, score: scoreOf(brand.posts, detail.databaseCount) };
  }).filter((brand) => sponsorsOf(brand.posts) >= 2 || (brand.databaseCount ?? 0) >= 3)
    .sort((a, b) => b.score - a.score).slice(0, maxLeads);
  debug("qualified", Date.now() - started, "ms", qualified.map((brand) => `${brand.name}:${sponsorsOf(brand.posts)}/${brand.databaseCount ?? "-"}`).join(" "));
  if (!qualified.length) {
    throw new AppError(404, `We found paid placements in ${creator.niche}, but no brand that sponsors creators there repeatedly. Try a broader niche.`);
  }
  const texts = await writeLeads(qualified, creator, Math.min(55_000, left() - 3_000));
  debug("written", Date.now() - started, "ms");

  return {
    creator,
    searches: searches.length + found.length * 2,
    sponsoredPosts: ranked.length,
    leads: qualified.map((brand) => {
      const text = texts.get(brand.key)!;
      return {
        key: brand.key, name: brand.name, instagram: brand.instagram, logo: brand.logo,
        website: text.website ?? brand.website, category: text.category, about: text.about, contact: text.contact,
        channels: [...new Set(brand.posts.map((post) => post.channel))],
        sponsorCount: sponsorsOf(brand.posts),
        trackRecord: brand.trackRecord,
        sponsoredCreators: [...new Set(brand.posts.map(sponsorLabel))],
        evidence: distinctFirst(brand.posts).slice(0, 8).map(toEvidence),
        sources: brand.sources.map(({ title, url }) => ({ title, url })),
        fit: text.fit, score: brand.score, ideas: text.ideas, pitch: text.pitch,
      };
    }),
  };
}

const toEvidence = (post: Post): BrandEvidence => ({
  url: post.url, channel: post.channel, author: post.author, caption: post.caption, signal: post.signal, code: post.code,
  publishedAt: post.publishedAt, audience: post.audience, peer: post.peer || undefined,
});

type Found = Awaited<ReturnType<typeof runPipeline>>["leads"][number];

/** Merges new findings into the creator's lead list: one lead per brand, keeping status, notes and a sent pitch. */
async function saveLeads(user: User, handle: string, found: Found[], provider: BrandLead["provider"]) {
  const existing = new Map((await store().listBrandLeads(user.id)).map((lead) => [lead.key, lead]));
  const now = new Date().toISOString();
  const leads = found.map((entry): BrandLead => {
    const old = existing.get(entry.key);
    if (!old) return { ...entry, id: randomUUID(), ownerId: user.id, status: "new", handle, provider, createdAt: now, updatedAt: now };
    const evidence = [...entry.evidence, ...(old.evidence ?? []).filter((post) => post.channel && !entry.evidence.some((other) => other.url === post.url))].slice(0, 10);
    const keepPitch = old.status !== "new";
    return {
      ...old,
      ...entry,
      id: old.id,
      logo: entry.logo ?? old.logo,
      website: entry.website ?? old.website,
      contact: entry.contact ?? old.contact,
      trackRecord: entry.trackRecord.length ? entry.trackRecord : old.trackRecord ?? [],
      evidence,
      channels: [...new Set([...entry.channels, ...evidence.map((post) => post.channel)])],
      sponsorCount: Math.max(entry.sponsorCount, new Set(evidence.map((post) => `${post.channel}:${post.author.toLowerCase()}`)).size),
      sponsoredCreators: [...new Set([...entry.sponsoredCreators, ...(old.sponsoredCreators ?? [])])],
      sources: [...entry.sources, ...old.sources.filter((source) => !entry.sources.some((other) => other.url === source.url))].slice(0, 10),
      score: Math.max(entry.score, old.score),
      ideas: keepPitch ? old.ideas : entry.ideas,
      pitch: keepPitch ? old.pitch : entry.pitch,
      status: old.status,
      notes: old.notes,
      handle,
      provider,
      createdAt: old.createdAt,
      updatedAt: now,
    };
  });
  await store().saveBrandLeads(leads);
  return leads;
}

// ---------------------------------------------------------------- public API

/** Finds brands that repeatedly sponsor the creator's niche and merges them into their lead list. Demo data without `KEENABLE_API_KEY`. */
export async function findBrandDeals(user: User, handle: string, niche?: string): Promise<{ scan: BrandScan; leads: BrandLead[] }> {
  const keenable = client();
  let result: Awaited<ReturnType<typeof runPipeline>>;
  if (!keenable) result = mockFindings(handle, niche);
  else {
    try {
      result = await runPipeline(keenable, user, handle, niche);
    } catch (error) {
      keenableError(error);
    }
  }
  const provider = keenable ? "keenable" : "mock";
  const leads = (await saveLeads(user, handle, result.leads, provider)).sort((a, b) => b.score - a.score);
  const scan: BrandScan = {
    id: randomUUID(), ownerId: user.id, handle, niche: result.creator.niche, leadIds: leads.map((lead) => lead.id),
    stats: { searches: result.searches, sponsoredPosts: result.sponsoredPosts, brands: leads.length }, provider, createdAt: new Date().toISOString(),
  };
  await store().saveBrandScan(scan);
  return { scan, leads };
}

/** Leads saved before channels existed lack the new fields; fill them so every reader sees one shape. */
function normalize(lead: BrandLead): BrandLead {
  const evidence = (lead.evidence ?? []).map((post) => ({ ...post, channel: post.channel ?? "instagram" }));
  return {
    ...lead,
    evidence,
    channels: lead.channels ?? [...new Set(evidence.map((post) => post.channel))],
    sponsorCount: lead.sponsorCount ?? new Set(evidence.map((post) => `${post.channel}:${post.author}`)).size,
    trackRecord: lead.trackRecord ?? [],
  };
}

export async function listBrandDeals(user: User): Promise<{ leads: BrandLead[]; scans: BrandScan[] }> {
  const [leads, scans] = await Promise.all([store().listBrandLeads(user.id), store().listBrandScans(user.id, 10)]);
  return { leads: leads.map(normalize), scans };
}

export async function getBrandLead(user: User, leadId: string): Promise<BrandLead> {
  const lead = await store().getBrandLead(leadId);
  if (!lead || lead.ownerId !== user.id) throw new AppError(404, "Lead not found.");
  return normalize(lead);
}

export async function updateBrandLead(user: User, leadId: string, patch: { status?: BrandLeadStatus; notes?: string }): Promise<BrandLead> {
  const lead = await getBrandLead(user, leadId);
  const updated: BrandLead = {
    ...lead,
    status: patch.status ?? lead.status,
    notes: patch.notes !== undefined ? patch.notes.trim() || undefined : lead.notes,
    updatedAt: new Date().toISOString(),
  };
  await store().saveBrandLeads([updated]);
  return updated;
}

export async function deleteBrandLead(user: User, leadId: string): Promise<void> {
  await getBrandLead(user, leadId);
  await store().deleteBrandLead(leadId);
}

export function brandStarterPrompt(lead: BrandLead, idea: BrandIdea) {
  return `Make a 30 to 45 second vertical reel on "${idea.title}". Open with this hook in the first two seconds: "${idea.hook}" `
    + `Build in ${lead.name} as a paid integration: ${idea.integration} Show "Paid partnership" on screen at the start. `
    + "Keep it in my own voice and style; the attached placements from other creators only show how the brand is usually promoted, so don't copy them.";
}

/** Starts a studio project from one of a lead's reel ideas, with the brand's paid placements as research. */
export async function startProjectFromBrandIdea(user: User, leadId: string, ideaIndex: number): Promise<{ project: Project; researchContext: ResearchContext; starterPrompt: string }> {
  const lead = await getBrandLead(user, leadId);
  const idea = lead.ideas[ideaIndex];
  if (!idea) throw new AppError(404, "Idea not found.");
  const researchContext: ResearchContext = {
    topic: `${lead.name}: ${idea.title}`.slice(0, 300),
    summary: `${lead.about ?? lead.name} ${lead.fit}`.slice(0, 4000),
    sources: [
      ...(lead.website ? [{ title: `${lead.name} website`, url: lead.website }] : []),
      ...lead.evidence.slice(0, 4).map((post) => ({
        title: `${post.channel === "instagram" ? `@${post.author}` : post.author}: ${clip(post.caption, 100)}`.slice(0, 300), url: post.url, excerpt: post.caption.slice(0, 1200),
      })),
    ],
    provider: lead.provider,
  };
  const prompt = brandStarterPrompt(lead, idea);
  const project = await createProject(user, { title: `${lead.name}: ${idea.title}`.slice(0, 120) });
  const saved: Project = { ...project, trend: { itemId: `brand:${lead.id}:${ideaIndex}`, researchContext, starterPrompt: prompt } };
  await store().saveProject(saved);
  return { project: saved, researchContext, starterPrompt: prompt };
}

// ---------------------------------------------------------------- demo data

/** Fictional brands, creators and newsletters (every handle ends in ".demo"), so the page works without Keenable. */
function mockFindings(handle: string, niche: string | undefined): Awaited<ReturnType<typeof runPipeline>> {
  const topic = niche || "tech and AI";
  const creator: Creator = { handle, niche: topic, topics: [topic], peers: new Set(), recent: [] };
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const post = (channel: BrandChannel, author: string, caption: string, n: number, audience?: number): Post => ({
    url: channel === "instagram" ? `https://www.instagram.com/reel/${author.replace(/\W/g, "")}${n}/` : `https://example.com/${channel}/${author.replace(/\W/g, "")}${n}`,
    channel, author, sponsorId: `${channel}:${author}`, caption, signal: /paid partnership/i.test(caption) ? "paid partnership" : "sponsored", publishedAt: day(n), audience, peer: channel === "instagram",
  });
  const brands: (FoundBrand & { score: number; sources: Source[]; trackRecord: string[]; logo?: string; website?: string })[] = [
    {
      key: "lumennotes", name: "Lumen Notes", product: "an AI note-taking app", category: "Productivity app", sources: [], score: 0,
      trackRecord: ["Lumen Notes has sponsored 41 YouTube channels (demo data)"],
      posts: [
        post("instagram", "mira.codes.demo", "Paid partnership with Lumen Notes. How I turn every lecture into flashcards in 2 minutes.", 6),
        post("youtube", "Dev Daily (demo)", "This video is sponsored by Lumen Notes. My whole study system lives here.", 18, 210_000),
        post("newsletter", "The Quant Kit (demo)", "Today's issue is brought to you by Lumen Notes, the AI notebook for researchers.", 40),
      ],
    },
    {
      key: "stackforge", name: "Stackforge", product: "cloud hosting for side projects", category: "Web hosting", sources: [], score: 0, trackRecord: [],
      posts: [
        post("youtube", "Dev Daily (demo)", "This video is sponsored by Stackforge. Deploying my AI app in 60 seconds.", 9, 210_000),
        post("instagram", "buildwithjo.demo", "#ad Paid partnership with Stackforge: I shipped a SaaS in a weekend.", 25),
      ],
    },
  ];
  for (const brand of brands) brand.score = scoreOf(brand.posts, undefined);
  return {
    creator, searches: 0, sponsoredPosts: brands.reduce((total, brand) => total + brand.posts.length, 0),
    leads: brands.map((brand) => {
      const text = templateWritten(brand, creator);
      return {
        key: brand.key, name: brand.name, instagram: `${brand.key}.demo`, logo: undefined, website: undefined,
        category: text.category, about: text.about ? `${text.about} Demo data: set KEENABLE_API_KEY for real brands.` : undefined,
        contact: undefined, channels: [...new Set(brand.posts.map((entry) => entry.channel))], sponsorCount: sponsorsOf(brand.posts),
        trackRecord: brand.trackRecord, sponsoredCreators: [...new Set(brand.posts.map(sponsorLabel))],
        evidence: brand.posts.map(toEvidence), sources: [], fit: text.fit, score: brand.score, ideas: text.ideas, pitch: text.pitch,
      };
    }),
  };
}
