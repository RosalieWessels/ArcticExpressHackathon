import { createHash, randomUUID } from "node:crypto";
import {
  Keenable, KeenableAPIError, KeenableAuthError, KeenableConnectionError, KeenableInsufficientCreditsError,
  KeenableRateLimitError, verifyWebhook, WebhookVerificationError, type MonitorResult, type WebhookEvent,
} from "keenable";
import { appUrl } from "@/lib/config";
import { AppError } from "@/lib/http";
import { createProject } from "@/lib/projects";
import { store } from "@/lib/projects/store";
import { trendSources, type Project, type ResearchContext, type TrendInterval, type TrendItem, type TrendSettings, type TrendSource, type TrendWatch, type User } from "@/types";

/** Watches one creator may keep at once. Keenable allows 100 active monitors per organization. */
export const maxWatchesPerCreator = 3;
const minImportance = 3;
const pollCacheMs = 60_000;
const appTag = "creator-studio";

function client() {
  const apiKey = process.env.KEENABLE_API_KEY;
  return apiKey ? new Keenable({ apiKey, timeoutMs: 15000, maxRetries: 1, clientSource: "Creator Studio" }) : undefined;
}

/**
 * What we send Keenable. A short niche ("AI", "machine learning") gets "breaking news in X", which ranked
 * story headlines above evergreen pages in testing. A longer description in the creator's own words
 * ("open-source LLM releases from European labs") is sent as written.
 */
export const nicheQuery = (niche: string) => niche.trim().split(/\s+/).length > 4 ? niche.trim() : `breaking news in ${niche.trim()}`;

const objective = (niche: string) =>
  `Find the newest news stories that match what this short-form video creator asked for: "${niche}". ` +
  "They want stories they could cover today. " +
  "Prefer original reporting and announcements in English over listicles, evergreen guides or product pages.";

/** Scoped per creator and per source (instant search or one watch), so one never overwrites another's item. */
function itemId(ownerId: string, scope: string, url: string) {
  return createHash("sha256").update(`${ownerId}\n${scope}\n${url}`).digest("hex").slice(0, 32);
}

/**
 * Turns a page excerpt into one readable line: drops markdown images, link targets, headings,
 * emphasis and the repeated headline, and marks a cut-in start with an ellipsis.
 */
export function cleanExcerpt(text: string | null | undefined, title = "", max = 600) {
  if (!text) return undefined;
  let clean = text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")          // ![alt](src)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")         // [text](href) -> text
    .replace(/<[^>]+>/g, " ")                       // stray HTML
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "") // headings, quotes, list markers
    .replace(/(\*\*|__|\*|_|`)/g, "")                // emphasis and code
    .replace(/\s+/g, " ")
    .trim();
  const lowerTitle = title.trim().toLowerCase();
  if (lowerTitle && clean.toLowerCase().startsWith(lowerTitle)) clean = clean.slice(lowerTitle.length).replace(/^[\s:|–—-]+/, "");
  if (!clean) return undefined;
  if (/^[a-z,;)]/.test(clean)) clean = `…${clean}`;
  if (clean.length > max) clean = `${clean.slice(0, max).replace(/\s+\S*$/, "")}…`;
  return clean;
}

const stopWords = new Set(["the", "and", "for", "with", "that", "this", "from", "its", "has", "had", "have", "are", "was",
  "were", "will", "new", "how", "why", "what", "into", "out", "about", "after", "over", "here", "says", "say", "not", "but"]);

function titleWords(title: string) {
  return new Set(title.toLowerCase().replace(/['’]s\b/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").split(" ")
    .filter((word) => word.length >= 2 && !stopWords.has(word)));
}

/** Capitalized words in a headline (people, companies, products, and the first word). */
function headlineNames(title: string) {
  const words = title.replace(/['’]s\b/g, "").split(/[^\p{L}\p{N}$.]+/u);
  return new Set(words.filter((word) => /^\p{Lu}\p{Ll}{2,}/u.test(word)).map((word) => word.toLowerCase()));
}

const overlap = (a: Set<string>, b: Set<string>) => {
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return { shared, ratio: Math.min(a.size, b.size) ? shared / Math.min(a.size, b.size) : 0 };
};

/** Same story when most words match, or when two names match and a good share of words do. */
function sameStory(a: { words: Set<string>; names: Set<string> }, b: { words: Set<string>; names: Set<string> }) {
  if (a.words.size < 3 || b.words.size < 3) return false;
  const { ratio } = overlap(a.words, b.words);
  return ratio >= 0.55 || (ratio >= 0.3 && overlap(a.names, b.names).shared >= 2);
}

const englishWords = new Set(["the", "and", "of", "to", "in", "is", "for", "with", "on", "that", "its", "it", "by", "as", "at", "an", "are", "from", "this"]);

/**
 * Rough check that a result is in English: Latin script and some common English words. Social posts are
 * short, so for them (`scriptOnly`) only the script is checked.
 */
function looksEnglish(text: string, scriptOnly = false) {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (!letters.length) return false;
  const latin = letters.filter((letter) => /[A-Za-z]/.test(letter)).length;
  if (latin / letters.length < 0.9) return false;
  if (scriptOnly) return true;
  const words = text.toLowerCase().split(/[^a-z]+/);
  return words.filter((word) => englishWords.has(word)).length >= 3;
}

/** Keeps the first (newest) item per story and counts the other outlets in `sameStory`. */
export function groupStories(items: TrendItem[]): TrendItem[] {
  const kept: { item: TrendItem; words: Set<string>; names: Set<string> }[] = [];
  for (const item of items) {
    const key = { words: titleWords(item.title), names: headlineNames(item.title) };
    const match = kept.find((entry) => sameStory(entry, key));
    if (match) match.item.sameStory = (match.item.sameStory ?? 0) + 1;
    else kept.push({ item: { ...item }, ...key });
  }
  return kept.map(({ item }) => item);
}

/** Drops a publication time in the future: date-only values come back padded to noon UTC. */
function pastOnly(publishedAt: string | null | undefined, now = Date.now()) {
  return publishedAt && Date.parse(publishedAt) <= now ? publishedAt : undefined;
}

function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Turns a Keenable failure into an `AppError` with a message the creator can act on. */
function keenableError(error: unknown): never {
  if (error instanceof AppError) throw error;
  if (error instanceof KeenableRateLimitError) {
    throw new AppError(429, `Keenable is rate limiting trend searches. Try again${error.retryAfterSeconds ? ` in ${error.retryAfterSeconds}s` : " shortly"}.`);
  }
  if (error instanceof KeenableInsufficientCreditsError) throw new AppError(402, "The team's Keenable account is out of credits.");
  if (error instanceof KeenableAuthError) throw new AppError(502, "Keenable refused the API key. Check KEENABLE_API_KEY.");
  if (error instanceof KeenableAPIError && error.statusCode === 400) throw new AppError(400, error.message);
  if (error instanceof KeenableAPIError && error.statusCode === 404) throw new AppError(404, "Keenable no longer has this monitor.");
  if (error instanceof KeenableConnectionError) throw new AppError(504, "Keenable did not answer in time. Try again.");
  throw new AppError(502, "Keenable is unavailable.");
}

// ---------------------------------------------------------------- instant search

/**
 * Fresh headlines for a niche from the last 24 hours, newest first. No monitor needed, so the
 * creator sees stories the moment they enter a niche. Items are stored so a project can start from one.
 */
export async function getTrendSettings(user: User): Promise<TrendSettings> {
  return (await store().getTrendSettings(user.id)) ?? { sources: [...trendSources] };
}

export async function saveTrendSettings(user: User, settings: TrendSettings): Promise<TrendSettings> {
  await store().saveTrendSettings(user.id, settings);
  return settings;
}

/**
 * Fresh headlines for a niche from the creator's sources (web news, research, social platforms), newest
 * first and grouped by story. No monitor needed, so the creator sees stories the moment they enter a niche.
 * Items are stored so a project can start from one.
 */
export async function findBreakingNews(user: User, niche: string, sources?: TrendSource[]): Promise<TrendItem[]> {
  const keenable = client();
  const chosen = sources ?? (await getTrendSettings(user)).sources;
  const items = keenable ? await searchKeenable(keenable, user, niche, chosen) : mockItems(user, niche);
  await store().saveTrendItems(items);
  return items;
}

const socialSites: Record<Exclude<TrendSource, "news" | "research">, string> = {
  instagram: "instagram.com", tiktok: "tiktok.com", x: "x.com", youtube: "youtube.com",
};
const researchSites = ["arxiv.org", "huggingface.co"];
/** Kept out of "Web news", so news stays news; each platform has its own source. */
const socialPlatforms = [...Object.values(socialSites), "twitter.com", "facebook.com", "pinterest.com", "threads.net"];

/** Which source a URL belongs to, for monitor results. */
function sourceOf(url: string, fallback?: TrendSource): TrendSource | undefined {
  const host = hostname(url);
  const matches = (site: string) => host === site || host.endsWith(`.${site}`);
  for (const [source, site] of Object.entries(socialSites)) if (matches(site)) return source as TrendSource;
  if (matches("twitter.com")) return "x";
  if (researchSites.some(matches)) return "research";
  return fallback;
}

interface SourcePlan {
  source: TrendSource;
  query: string;
  site?: string;
  excludeDomains?: string[];
  /** How far back to look. Social and research posts are dated less precisely than news. */
  hours: number;
  maxResults: number;
  /** Items kept from this plan before merging, so one source can't crowd out the others. */
  keep: number;
}

function sourcePlans(niche: string, sources: TrendSource[]): SourcePlan[] {
  return sources.flatMap((source): SourcePlan[] => {
    if (source === "news") return [{ source, query: nicheQuery(niche), excludeDomains: socialPlatforms, hours: 24, maxResults: 20, keep: 10 }];
    if (source === "research") return researchSites.map((site) => ({ source, query: niche, site, hours: 72, maxResults: 6, keep: 3 }));
    return [{ source, query: source === "youtube" ? `${niche} shorts` : niche, site: socialSites[source], hours: 48, maxResults: 8, keep: 4 }];
  });
}

const isSocial = (source: TrendSource) => source !== "news" && source !== "research";

/** A headline from a post's text: the first sentence, without the "likes, comments - user on date:" prefix. */
function headlineFromText(text: string | null | undefined) {
  const clean = cleanExcerpt(text, "", 400)?.replace(/^…/, "")
    .replace(/^[\d.,]+[KkMm]? likes?,.*?\bon [A-Z][a-z]+ \d{1,2}, \d{4}:\s*"?/, "")
    .replace(/^.{1,80}? on X: ["“]?/, "").trim();
  if (!clean) return undefined;
  const sentence = clean.match(/^.{20,}?[.!?](?=\s|$)/)?.[0] ?? clean;
  return sentence.length > 140 ? `${sentence.slice(0, 140).replace(/\s+\S*$/, "")}…` : sentence;
}

/** Social page titles name the account, not the story: use the post's text as the headline and keep the account as author. */
function socialTitle(rawTitle: string, text: string | null | undefined) {
  // X: 'Name on X: "post text"'
  const onX = rawTitle.match(/^(.{1,80}?) on X: ["“]?(.+?)["”]?$/);
  if (onX) return { title: onX[2].length > 140 ? `${onX[2].slice(0, 140).replace(/\s+\S*$/, "")}…` : onX[2], author: onX[1] };
  // Instagram posts: 'Name | caption'
  const piped = rawTitle.match(/^([^|]{2,60}) \| (.{10,})$/);
  if (piped && !/TikTok|YouTube|Instagram/i.test(piped[2])) {
    return { title: piped[2].length > 140 ? `${piped[2].slice(0, 140).replace(/\s+\S*$/, "")}…` : piped[2], author: piped[1].trim() };
  }
  const accountTitle = /@\w|•\s*(Instagram|TikTok)|\son X$/i.test(rawTitle);
  if (accountTitle) {
    const author = rawTitle.replace(/\s*[•|]\s*(Instagram|TikTok).*$/i, "").replace(/\s+on X$/i, "").trim() || undefined;
    return { title: headlineFromText(text) ?? rawTitle, author };
  }
  const title = rawTitle.replace(/\s*[|•-]\s*(TikTok|Instagram|YouTube)(\s.*)?$/i, "").trim();
  return { title: title || headlineFromText(text) || rawTitle, author: undefined };
}

interface PageLike { url: string; title?: string | null; text?: string | null; publishedAt?: string | null }

/** The parts of a `TrendItem` that come from one Keenable page, shaped for its source. */
function pageFields(page: PageLike, source: TrendSource | undefined) {
  const raw = (page.title || page.url).trim();
  const { title, author } = source && isSocial(source) ? socialTitle(raw, page.text) : { title: raw, author: undefined };
  return {
    title: title.slice(0, 300),
    author,
    url: page.url,
    source: hostname(page.url),
    sourceType: source,
    publishedAt: pastOnly(page.publishedAt),
    // X post text starts with 'Name on X: "', which repeats the author and the headline.
    excerpt: cleanExcerpt(source === "x" ? page.text?.replace(/^.{1,80}? on X: ["“]?/, "") : page.text, title),
  };
}

/** One search per source plan, in parallel. `watchId` stores the results as that watch's items. */
async function searchKeenable(keenable: Keenable, user: User, niche: string, sources: TrendSource[], watchId?: string): Promise<TrendItem[]> {
  const foundAt = new Date().toISOString();
  const runs = await Promise.allSettled(sourcePlans(niche, sources).map(async (plan) => {
    // `publishedAfter` takes a date; the exact window is applied to the returned timestamps.
    const cutoff = new Date(Date.now() - plan.hours * 3600_000).toISOString();
    const response = await keenable.search(plan.query, {
      publishedAfter: cutoff.slice(0, 10), maxResults: plan.maxResults, snippetMaxLength: 800, objective: objective(niche),
      ...(plan.site ? { site: plan.site } : {}), ...(plan.excludeDomains ? { excludeDomains: plan.excludeDomains } : {}),
    });
    let results = response.results.filter(({ url, publishedAt, title, snippet }) => /^https?:\/\//i.test(url)
      && (!publishedAt || publishedAt >= cutoff) && looksEnglish(`${title} ${snippet?.slice(0, 400) ?? ""}`, isSocial(plan.source)));
    // YouTube Shorts: prefer shorts when the search found any.
    if (plan.source === "youtube" && results.some(({ url }) => url.includes("/shorts/"))) results = results.filter(({ url }) => url.includes("/shorts/"));
    return results.map((result): TrendItem => ({
      id: itemId(user.id, watchId ?? "search", result.url),
      ownerId: user.id,
      watchId,
      fromSearch: watchId ? true : undefined,
      niche,
      ...pageFields({ ...result, text: result.snippet }, plan.source),
      foundAt,
      provider: "keenable",
    })).slice(0, plan.keep);
  }));
  const failed = runs.find((run): run is PromiseRejectedResult => run.status === "rejected");
  if (failed && runs.every((run) => run.status === "rejected")) keenableError(failed.reason);
  const items = runs.flatMap((run) => run.status === "fulfilled" ? run.value : [])
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  const unique = items.filter((item, index) => items.findIndex((other) => other.url === item.url) === index);
  return groupStories(unique).slice(0, 24);
}

function mockItems(user: User, niche: string, watchId?: string): TrendItem[] {
  const now = Date.now();
  const stories = [
    { title: `Demo: a major lab ships a new open model for ${niche}`, source: "example.com", importance: 5, sameStory: 12 },
    { title: `Demo: researchers report a surprising result in ${niche}`, source: "example.org", importance: 4, sameStory: 5 },
    { title: `Demo: a startup in ${niche} raises a large round`, source: "example.net", importance: 3, sameStory: 2 },
  ];
  return stories.map((story, index) => {
    const url = `https://${story.source}/demo/${encodeURIComponent(niche)}/${index + 1}`;
    return {
      id: itemId(user.id, watchId ?? "search", url),
      ownerId: user.id,
      watchId,
      niche,
      title: story.title,
      url,
      summary: "Demo headline: set KEENABLE_API_KEY for real stories.",
      source: story.source,
      publishedAt: new Date(now - (index + 1) * 37 * 60_000).toISOString(),
      importance: story.importance,
      sameStory: story.sameStory,
      foundAt: new Date(now - index * 1000).toISOString(),
      sourceType: "news" as const,
      provider: "mock" as const,
    };
  });
}

// ---------------------------------------------------------------- watches

/**
 * Only attach a webhook when it is switched on and Keenable can reach us: an unreachable webhook makes
 * Keenable disable the monitor (`webhook_unreachable`), and a temporary tunnel URL goes away. Polling
 * through `getTrendItems` works either way.
 */
function webhookUrl() {
  const base = process.env.APP_BASE_URL;
  if (process.env.KEENABLE_TREND_WEBHOOKS !== "true" || !base) return undefined;
  try {
    const url = new URL(base);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return url.protocol === "https:" && !local ? appUrl("/api/webhooks/keenable") : undefined;
  } catch {
    return undefined;
  }
}

async function requireWatch(user: User, watchId: string) {
  const watch = await store().getTrendWatch(watchId);
  if (!watch || watch.ownerId !== user.id) throw new AppError(404, "Trend watch not found.");
  return watch;
}

/** The creator's watches, refreshed from Keenable (status, next run, why a monitor stopped). */
export async function listTrendWatches(user: User): Promise<TrendWatch[]> {
  const watches = await store().listTrendWatches(user.id);
  const keenable = client();
  if (!keenable) return watches;
  return Promise.all(watches.map(async (watch) => {
    if (watch.provider !== "keenable") return watch;
    try {
      const monitor = await keenable.monitors.get(watch.keenableMonitorId);
      const status = monitor.status === "paused" ? "paused" : monitor.status === "disabled" ? "disabled" : "active";
      const next: TrendWatch = {
        ...watch, status, nextRunAt: monitor.nextRunAt ?? undefined,
        disabledReason: status === "disabled" ? monitor.disabledReason?.message ?? monitor.disabledReason?.code ?? "Disabled by Keenable." : undefined,
      };
      if (next.status !== watch.status || next.nextRunAt !== watch.nextRunAt || next.disabledReason !== watch.disabledReason) {
        await store().saveTrendWatch(next);
      }
      return next;
    } catch {
      return watch; // Show the stored state if Keenable is briefly unreachable.
    }
  }));
}

/** Creates a Keenable search monitor for the niche, starts its first run now and saves the watch. */
/**
 * What a watch's Keenable monitor searches. With web news it searches the whole web; otherwise only the
 * chosen platforms and research sites.
 */
function monitorSearch(niche: string, sources: TrendSource[]) {
  if (sources.includes("news")) {
    const social = sources.filter(isSocial);
    return { query: nicheQuery(niche), excludeDomains: socialPlatforms.filter((site) => !social.some((source) => socialSites[source as keyof typeof socialSites] === site)) };
  }
  const includeDomains = sources.flatMap((source) => source === "research" ? researchSites : [socialSites[source as keyof typeof socialSites]]);
  return { query: niche, includeDomains };
}

export async function createTrendWatch(user: User, input: { niche: string; interval: TrendInterval; sources?: TrendSource[] }): Promise<TrendWatch> {
  const existing = await store().listTrendWatches(user.id);
  if (existing.length >= maxWatchesPerCreator) {
    throw new AppError(409, `You can watch up to ${maxWatchesPerCreator} niches. Delete one to add another.`);
  }
  const id = randomUUID();
  const sources = input.sources ?? (await getTrendSettings(user)).sources;
  const search = monitorSearch(input.niche, sources);
  const base = { id, ownerId: user.id, niche: input.niche, query: search.query, interval: input.interval, sources, createdAt: new Date().toISOString() };
  const keenable = client();
  if (!keenable) {
    const watch: TrendWatch = { ...base, keenableMonitorId: `mock-${id}`, status: "active", provider: "mock" };
    await store().saveTrendWatch(watch);
    await store().saveTrendItems(mockItems(user, input.niche, id));
    return watch;
  }
  const hook = webhookUrl();
  let monitor: Awaited<ReturnType<Keenable["monitors"]["create"]>>;
  try {
    monitor = await keenable.monitors.create({
      name: `Creator Studio: ${input.niche}`.slice(0, 200),
      search: { ...search, maxResults: 20 },
      schedule: { type: "interval", value: input.interval },
      ...(hook ? { webhook: { url: hook } } : {}),
      metadata: { app: appTag, userId: user.id, watchId: id },
      idempotencyKey: `watch:${id}`,
    });
  } catch (error) {
    keenableError(error);
  }
  const watch: TrendWatch = {
    ...base, keenableMonitorId: monitor.id, status: "active", provider: "keenable", nextRunAt: monitor.nextRunAt ?? undefined,
  };
  try {
    await store().saveTrendWatch(watch, monitor.webhook?.secret);
  } catch (error) {
    // Don't leave a monitor running (and costing credits) that no watch tracks.
    await keenable.monitors.delete(monitor.id).catch(() => undefined);
    throw error;
  }
  // A new monitor only reports stories that appear after it exists: its first run is a baseline with
  // no results. Fill the feed with the last 24 hours now, so the creator sees stories right away.
  await keenable.monitors.trigger(monitor.id).catch(() => undefined);
  try {
    await store().saveTrendItems(await searchKeenable(keenable, user, input.niche, sources, id));
  } catch {
    // The watch works without the head start; its monitor brings new stories on the next runs.
  }
  return watch;
}

export async function setTrendWatchStatus(user: User, watchId: string, status: "active" | "paused"): Promise<TrendWatch> {
  const watch = await requireWatch(user, watchId);
  const keenable = client();
  let next: TrendWatch = { ...watch, status, disabledReason: undefined };
  if (keenable && watch.provider === "keenable") {
    try {
      const monitor = await keenable.monitors.update(watch.keenableMonitorId, { status });
      next = { ...next, nextRunAt: monitor.nextRunAt ?? undefined };
    } catch (error) {
      keenableError(error);
    }
  }
  await store().saveTrendWatch(next);
  return next;
}

export async function deleteTrendWatch(user: User, watchId: string) {
  const watch = await requireWatch(user, watchId);
  const keenable = client();
  if (keenable && watch.provider === "keenable") {
    try {
      await keenable.monitors.delete(watch.keenableMonitorId);
    } catch (error) {
      // Already gone in Keenable: still remove our record.
      if (!(error instanceof KeenableAPIError && error.statusCode === 404)) keenableError(error);
    }
  }
  await store().deleteTrendWatch(watchId);
  lastPolled.delete(watchId);
}

// ---------------------------------------------------------------- items

const lastPolled = new Map<string, number>();

function monitorItem(watch: TrendWatch, result: MonitorResult): TrendItem {
  const source = sourceOf(result.url, watch.sources?.includes("news") ? "news" : undefined);
  return {
    id: itemId(watch.ownerId, watch.id, result.url),
    ownerId: watch.ownerId,
    watchId: watch.id,
    niche: watch.niche,
    ...pageFields({ url: result.url, title: result.title, text: result.text ?? result.summary, publishedAt: result.publishedAt }, source),
    summary: result.summary ?? undefined,
    image: result.image ?? undefined,
    importance: result.importance ?? undefined,
    sameStory: result.sameStory,
    foundAt: result.matchedAt ?? new Date().toISOString(),
    provider: "keenable",
  };
}

/** Pulls a watch's newest monitor results into the store, at most once a minute per watch. */
async function poll(keenable: Keenable, watch: TrendWatch) {
  if (watch.provider !== "keenable" || Date.now() - (lastPolled.get(watch.id) ?? 0) < pollCacheMs) return;
  lastPolled.set(watch.id, Date.now());
  let results: MonitorResult[];
  try {
    results = (await keenable.monitors.results(watch.keenableMonitorId, { minImportance, limit: 20 })).data;
  } catch (error) {
    lastPolled.delete(watch.id);
    keenableError(error);
  }
  await store().saveTrendItems(results.filter(({ url }) => /^https?:\/\//i.test(url)).map((result) => monitorItem(watch, result)));
}

/**
 * Newest headlines from the creator's watches (one watch, or all of them), at or above `minImportance`.
 * Works without a webhook: it polls Keenable on demand and caches for a minute.
 */
export async function getTrendItems(user: User, options: { watchId?: string; minImportance?: number; limit?: number } = {}) {
  const watches = options.watchId ? [await requireWatch(user, options.watchId)] : await store().listTrendWatches(user.id);
  const keenable = client();
  if (keenable) {
    if (options.watchId) await poll(keenable, watches[0]);
    // Across all watches, one failing monitor must not hide the others: show what is stored for it.
    else await Promise.allSettled(watches.map((watch) => poll(keenable, watch)));
  }
  const floor = options.minImportance ?? minImportance;
  const limit = Math.min(options.limit ?? 30, 100);
  const perWatch = await Promise.all(watches.map((watch) => store().listTrendItems(user.id, { watchId: watch.id, limit: 100 })));
  return perWatch.flat()
    .filter((item) => item.fromSearch || (item.importance ?? 0) >= floor)
    .sort((a, b) => b.foundAt.localeCompare(a.foundAt))
    .slice(0, limit);
}

// ---------------------------------------------------------------- project from a trend

export function starterPrompt(item: TrendItem) {
  return `Make a 30 to 45 second vertical reel breaking this story for my ${item.niche} audience: "${item.title}" (${item.source}). ` +
    "Open with the news itself in the first two seconds, explain in plain words why it matters, show the source on screen, " +
    "and end with a call to follow for more. Only state facts the attached sources support.";
}

/**
 * Starts a studio project from a headline: titled after it, with the story's source and a few
 * related sources attached as research, plus a starter prompt for the edit.
 */
export async function startProjectFromTrend(user: User, itemIdValue: string): Promise<{ project: Project; researchContext: ResearchContext; starterPrompt: string }> {
  const item = await store().getTrendItem(itemIdValue);
  if (!item || item.ownerId !== user.id) throw new AppError(404, "Trend item not found.");
  const sources: ResearchContext["sources"] = [{ title: item.title, url: item.url, excerpt: item.summary ?? item.excerpt }];
  const keenable = client();
  if (keenable && item.provider === "keenable") {
    // Best effort: more outlets on the same story, so the creator can cross-check facts.
    try {
      const related = await keenable.search(item.title, { maxResults: 5, snippetMaxLength: 500 });
      for (const result of related.results) {
        if (sources.length >= 5) break;
        if (!/^https?:\/\//i.test(result.url) || sources.some((source) => source.url === result.url)) continue;
        sources.push({ title: (result.title || result.url).slice(0, 300), url: result.url, excerpt: cleanExcerpt(result.snippet, result.title) });
      }
    } catch {
      // The headline's own source is enough to start.
    }
  }
  const researchContext: ResearchContext = {
    topic: item.title.slice(0, 300),
    summary: item.provider === "mock"
      ? "Demo trend: set KEENABLE_API_KEY for real stories and sources."
      : `Breaking story in ${item.niche}${item.summary ? `: ${item.summary}` : ""}. Check each claim against these sources before recording.`.slice(0, 4000),
    sources: sources.map((source) => ({ ...source, excerpt: source.excerpt?.slice(0, 1200) })),
    provider: item.provider,
  };
  const prompt = starterPrompt(item);
  const project = await createProject(user, { title: item.title.slice(0, 120) });
  const saved: Project = { ...project, trend: { itemId: item.id, researchContext, starterPrompt: prompt } };
  await store().saveProject(saved);
  return { project: saved, researchContext, starterPrompt: prompt };
}

// ---------------------------------------------------------------- webhook

/**
 * Verifies and applies one Keenable webhook delivery. The signing secret is per monitor, so the
 * watch is looked up from the (not yet trusted) metadata first and the signature is then checked
 * against that watch's secret. Returns false for a repeat or an event we do not use.
 */
export async function handleKeenableWebhook(rawBody: string, headers: Headers): Promise<boolean> {
  let claimed: { metadata?: { watchId?: unknown } } | undefined;
  try {
    claimed = JSON.parse(rawBody);
  } catch {
    throw new AppError(400, "Expected a JSON body.");
  }
  const watchId = typeof claimed?.metadata?.watchId === "string" ? claimed.metadata.watchId : undefined;
  const watch = watchId ? await store().getTrendWatch(watchId) : undefined;
  const secret = watch && await store().getTrendWatchSecret(watch.id);
  if (!watch || !secret) throw new AppError(400, "Unknown monitor.");
  let event: WebhookEvent;
  try {
    event = await verifyWebhook(rawBody, headers, secret);
  } catch (error) {
    if (error instanceof WebhookVerificationError) throw new AppError(400, "Invalid signature.");
    throw error;
  }
  if (!event.id || event.data.monitorId !== watch.keenableMonitorId) throw new AppError(400, "Unknown monitor.");
  if (!(await store().claimEvent(`keenable:${event.id}`))) return false;
  if (event.type === "monitor.result.found" && event.data.result && (event.data.result.importance ?? 0) >= minImportance) {
    await store().saveTrendItems([monitorItem(watch, event.data.result)]);
    return true;
  }
  if (event.type === "monitor.disabled") {
    await store().saveTrendWatch({ ...watch, status: "disabled", disabledReason: event.data.reason ?? "Disabled by Keenable." });
    return true;
  }
  return false;
}
