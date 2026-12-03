import { randomUUID } from "node:crypto";
import {
  Keenable, KeenableAPIError, KeenableAuthError, KeenableConnectionError, KeenableInsufficientCreditsError, KeenableRateLimitError,
  type Page, type SearchResult,
} from "keenable";
import { AppError } from "@/lib/http";
import { imagesWanted } from "@/lib/keenable/gap-images";
import { cleanExcerpt } from "@/lib/keenable/trends";
import { createProject } from "@/lib/projects";
import { store } from "@/lib/projects/store";
import type { GapAnalysis, GapIdea, GapPeer, GapPost, GapTopic, Project, ResearchContext, User } from "@/types";

/**
 * Content gaps: reads a creator's public Instagram profile through Keenable, groups their recent posts
 * into topics, finds similar creators (peers) through instagram-restricted searches on those topics,
 * reads the best peers' profiles to find topics they cover and the creator doesn't (gaps), and turns
 * the strongest gaps and covered topics into "post next" ideas backed by real peer posts.
 *
 * Every stage runs its Keenable calls in parallel with `Promise.allSettled` under a time budget, so one
 * slow or failed call never fails the analysis. Only reading the creator's own profile is required.
 */

const maxPeers = 12;
/** Gap candidates searched for proof; at most three survive. */
const maxGaps = 4;
/** Gap candidates searched in stage 4: peers' topics first, then Keenable's suggestions. */
const maxGapCandidates = 9;
const peerProfilesToRead = 8;
/** Hard cap for the whole pipeline; stages that would run past it are skipped or fall back. */
const totalBudgetMs = 85_000;

function client() {
  const apiKey = process.env.KEENABLE_API_KEY;
  return apiKey ? new Keenable({ apiKey, timeoutMs: 30_000, maxRetries: 1, clientSource: "Creator Studio" }) : undefined;
}

/** Turns a Keenable failure into an `AppError` with a message the creator can act on. */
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

const fulfilled = <T>(results: PromiseSettledResult<T>[]) => results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);

// ---------------------------------------------------------------- text helpers

const profileUrl = (handle: string) => `https://www.instagram.com/${handle}/`;

/** "335,345", "1.2K", "3M" -> number. */
function count(value: string | undefined) {
  if (!value) return undefined;
  const match = value.trim().match(/^([\d.,]+)\s*([KkMm])?$/);
  if (!match) return undefined;
  const scale = match[2] ? (match[2].toLowerCase() === "k" ? 1_000 : 1_000_000) : 1;
  const number = match[2] ? Number.parseFloat(match[1].replace(/,/g, "")) : Number.parseInt(match[1].replace(/[,.]/g, ""), 10);
  return Number.isFinite(number) ? Math.round(number * scale) : undefined;
}

/** "December 2, 2026" -> ISO, or undefined. */
function isoDate(value: string | undefined) {
  if (!value) return undefined;
  const time = Date.parse(`${value} 12:00:00 UTC`);
  return Number.isFinite(time) && time <= Date.now() + 86_400_000 ? new Date(time).toISOString() : undefined;
}

const stopWords = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "with", "your", "my", "you", "i", "is", "are", "it", "this", "that",
  "how", "what", "why", "from", "by", "at", "as", "be", "into", "about", "vs", "&",
  // Generic content words that say nothing about the topic.
  "reel", "reels", "video", "videos", "post", "posts", "content", "topic", "topics", "tip", "tips", "hack", "hacks", "concept", "concepts",
  "idea", "ideas", "guide", "guides", "technique", "techniques", "method", "methods", "insight", "insights", "related", "general", "update", "updates", "daily", "series", "explained",
  "instagram", "creator", "sharing", "showcase", "personal", "journey", "experience", "experiences", "strategy", "strategies", "advice",
]);

/** Lowercase word with a plain plural stripped ("roadmaps" -> "roadmap", "studies" -> "study"). */
function stem(word: string) {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us") && !word.endsWith("is")) return word.slice(0, -1);
  return word;
}

const aliases: Record<string, string> = { mathematical: "math", mathematic: "math", maths: "math", statistical: "statistic", programming: "coding", code: "coding", coder: "coding", developer: "dev", development: "dev", ml: "machine", artificial: "ai", intelligence: "ai" };

function keywords(text: string) {
  return new Set(text.toLowerCase().replace(/['’]s\b/g, "").split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 2 && !stopWords.has(word)).map((word) => aliases[stem(word)] ?? aliases[word] ?? stem(word)));
}

function shared(a: Set<string>, b: Set<string>) {
  let total = 0;
  for (const word of a) if (b.has(word)) total++;
  return total;
}

const small = new Set(["and", "or", "of", "for", "in", "on", "the", "a", "an", "to", "with", "vs"]);

/** A short Title-case label of at most four words: "Machine Learning Roadmaps and Projects" -> "Machine Learning Roadmaps". */
export function topicLabel(raw: string) {
  // Coined series names ("TechMaxxing") are the creator's brand, not a topic.
  let name = raw.replace(/[^\p{L}\p{N}&'’ +/-]+/gu, " ").split(" ").filter((word) => !/\p{Ll}\p{Lu}/u.test(word)).join(" ").replace(/\s+/g, " ").trim();
  const parts = name.split(/\s+(?:and|&|\/|or)\s+|,\s*/i);
  // "Student Motivation and Mindset" -> "Student Motivation"; "Statistics and Math Concepts" -> "Statistics and Math".
  if (parts.length > 1 && name.split(" ").length > 3) {
    if (parts[0].split(" ").length >= 2) name = parts[0];
    // "Movie and Pop Culture Recipes" -> "Pop Culture Recipes".
    else if (name.split(" ").length > 4) name = parts[1].split(" ").length >= 2 ? parts[1] : `${parts[0]} and ${parts[1]}`;
  }
  const words = name.split(" ").slice(0, 4);
  while (words.length > 1 && small.has(words[words.length - 1].toLowerCase())) words.pop();
  return words.map((word, index) => {
    if (/[A-Z].*[A-Z]|\d/.test(word)) return word; // AI, GPT-5, iOS-like words keep their casing
    const lower = word.toLowerCase();
    if (index > 0 && small.has(lower)) return lower;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ");
}

/** An Instagram search query from a topic's name and the extracted query: up to four distinctive words, plus "reel". */
/** Contraction pieces and filler that make a search query read like a quote rather than a topic. */
const fillerWords = new Set(["re", "ll", "ve", "going", "know", "needs", "everyone", "anyone", "someone", "nobody", "let", "go", "way", "things"]);

function searchQuery(name: string, query: string, coined = new Set<string>()) {
  const seen = new Set<string>(coined);
  for (const word of name.split(/\s+/)) if (/\p{Ll}\p{Lu}/u.test(word)) seen.add(word.toLowerCase());
  const words: string[] = [];
  // The topic's own name first: the suggested query is sometimes a fragment of a caption ("we're all going…").
  for (const word of `${name} ${query}`.toLowerCase().replace(/artificial intelligence/g, "ai").split(/[^\p{L}\p{N}]+/u)) {
    if (word.length < 2 || stopWords.has(word) || vocabularyStop.has(word) || fillerWords.has(word)) continue;
    const key = aliases[stem(word)] ?? stem(word);
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(word);
  }
  return `${words.slice(0, 4).join(" ")} reel`.trim();
}

function slug(text: string) {
  return text.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "topic";
}

function uniqueSlug(text: string, taken: Set<string>) {
  const base = slug(text);
  let value = base;
  for (let n = 2; taken.has(value); n++) value = `${base}-${n}`;
  taken.add(value);
  return value;
}

function short(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1).replace(/\.0$/, "")}K`;
  return String(value);
}

function trimTo(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")}…` : text;
}

// ---------------------------------------------------------------- parsing Keenable pages

interface Profile {
  handle: string;
  name?: string;
  bio?: string;
  followers?: number;
  postCount?: number;
  image?: string;
  posts: GapPost[];
}

const postLine = /^\s*[-*]\s*(Reel|Carousel|Post|Photo|Video|Clip)s?\s*·\s*([A-Z][a-z]+ \d{1,2}, \d{4})\s*:\s*(.+)$/;

function postKind(kind: string): GapPost["kind"] {
  const lower = kind.toLowerCase();
  return lower === "reel" || lower === "video" || lower === "clip" ? "reel" : lower === "carousel" ? "carousel" : "post";
}

/** Recent posts listed in a profile page (or a profile search snippet). They carry no URL of their own. */
function profilePosts(handle: string, text: string): GapPost[] {
  const posts: GapPost[] = [];
  for (const line of text.split(/\n|(?=\s-\s(?:Reel|Carousel|Post|Photo|Video)\s·)/)) {
    const match = line.match(postLine);
    if (!match) continue;
    const caption = match[3].trim();
    if (!caption) continue;
    posts.push({ url: profileUrl(handle), author: handle, caption: trimTo(caption, 500), kind: postKind(match[1]), publishedAt: isoDate(match[2]) });
  }
  return posts;
}

/** Name, counts, bio and recent posts from a profile page's markdown. */
function parseProfile(handle: string, page: Page): Profile | undefined {
  const text = page.content ?? "";
  if (page.error || !/##\s*Recent posts/i.test(text)) return undefined;
  const heading = text.match(/^#\s+(.+?)\s*\(@([\w.]+)\)\s*$/m);
  const counts = text.match(/([\d.,]+[KkMm]?)\s+posts?\s*·\s*([\d.,]+[KkMm]?)\s+followers/i);
  const beforePosts = text.split(/##\s*Recent posts/i)[0];
  const bioLines: string[] = [];
  for (const line of beforePosts.split("\n").map((entry) => entry.trim())) {
    if (/^(Links|Highlights|Category)\s*:/i.test(line)) break;
    if (line && !line.startsWith("#") && !/\bfollowers\b.*\bfollowing\b/i.test(line)) bioLines.push(line);
  }
  const bio = bioLines.join(" ");
  return {
    handle,
    name: heading?.[1]?.trim() || undefined,
    bio: bio ? trimTo(bio, 400) : undefined,
    followers: count(counts?.[2]),
    postCount: count(counts?.[1]),
    image: page.image && /^https:\/\//.test(page.image) ? page.image : undefined,
    posts: profilePosts(handle, text.split(/##\s*Recent posts/i)[1] ?? ""),
  };
}

/** Handles that are Instagram pages, not creators. */
const notCreators = new Set(["instagram", "explore", "popular", "reel", "reels", "p", "stories", "accounts", "about", "legal", "tv", "direct", "web"]);

interface Found {
  /** Handle without "@", lowercase. */
  handle: string;
  name?: string;
  /** Set for a post (reel or photo); profile results only give the creator and their recent posts. */
  post?: GapPost;
  /** Recent posts listed in a profile result's snippet. */
  profilePosts: GapPost[];
}

/** Accounts that are obviously brands, schools, shops or media rather than creators. */
const brandLike = /official|admissions|events?$|events?[._]|brands?$|[._]news$|media$|magazine|[._]?shop$|store$|[._]hq$|agency|university$|college$/;

const engagementPrefix = /^(?:…\s*)?(?:([\d.,]+[KkMm]?)\s+likes?,\s*)?(?:([\d.,]+[KkMm]?)\s+comments?\s*-\s*)?(?:([\w.]+)\s+)?on\s+([A-Z][a-z]+ \d{1,2}, \d{4})\s*:\s*["“]?/;

/** One instagram.com search result as a creator and, for a post, the post with any likes in its snippet. */
function parseResult(result: SearchResult): Found | undefined {
  let url: URL;
  try {
    url = new URL(result.url);
  } catch {
    return undefined;
  }
  if (!/(^|\.)instagram\.com$/i.test(url.hostname)) return undefined;
  const parts = url.pathname.split("/").filter(Boolean);
  const title = result.title ?? "";
  const titled = title.match(/^(.*?)\s*\(@([\w.]+)\)/) ?? title.match(/^()@([\w.]+)\s*•/);
  const snippet = result.snippet ?? "";
  const prefix = snippet.match(engagementPrefix);
  const isPost = ["reel", "reels", "p", "tv"].includes(parts[0]) && parts[1];
  const isProfile = parts.length === 1 && /^[\w.]{1,30}$/.test(parts[0]) && !notCreators.has(parts[0].toLowerCase());
  const handle = (titled?.[2] ?? prefix?.[3] ?? (isProfile ? parts[0] : undefined))?.toLowerCase();
  if (!handle || notCreators.has(handle) || brandLike.test(handle) || (!isPost && !isProfile)) return undefined;
  const name = titled?.[1]?.replace(/\s*[|•].*$/, "").trim() || undefined;
  if (isProfile) return { handle, name, profilePosts: profilePosts(handle, snippet) };
  const caption = cleanExcerpt(snippet.slice(prefix?.[0].length ?? 0).replace(/["”]\s*$/, ""), "", 400) ?? "";
  // Only the full prefix ("N likes, N comments - handle on ...") carries trustworthy numbers.
  const likes = prefix?.[1] ? count(prefix[1]) : undefined;
  const comments = prefix?.[2] ? count(prefix[2]) : undefined;
  const post: GapPost = {
    url: `https://www.instagram.com/${parts[0] === "reels" ? "reel" : parts[0]}/${parts[1]}/`,
    author: handle,
    caption: caption.replace(/^…\s*/, ""),
    kind: parts[0] === "p" ? "post" : "reel",
    publishedAt: (result.publishedAt && Date.parse(result.publishedAt) <= Date.now() ? result.publishedAt : undefined) ?? isoDate(prefix?.[4]),
    likes,
    comments,
  };
  return { handle, name, post, profilePosts: [] };
}

// ---------------------------------------------------------------- topics

interface RawTopic { name: string; query: string }

const topicSchema = {
  type: "object",
  properties: { topics: { type: "array", items: { type: "object", properties: { name: { type: "string" }, query: { type: "string" } } } } },
};

function readTopics(page: Page | undefined): RawTopic[] {
  const topics = page?.structured?.topics;
  if (!Array.isArray(topics)) return [];
  return topics.flatMap((topic) => {
    const name = typeof topic?.name === "string" ? topic.name.trim() : "";
    const query = typeof topic?.query === "string" ? topic.query.trim() : "";
    return name ? [{ name, query: query || name }] : [];
  });
}

/** Hashtags too broad to be a topic on their own. */
const broadTags = new Set(["tech", "student", "students", "ai", "fyp", "viral", "explore", "reels", "instagram", "motivation", "life", "love",
  "trending", "foryou", "foryoupage", "instagood", "follow", "like", "reelsinstagram", "explorepage", "university"]);

/** Fallback when Keenable can't group the posts: the most common specific hashtags, then the broad ones. */
function hashtagTopics(posts: GapPost[]): RawTopic[] {
  const counts = new Map<string, number>();
  for (const post of posts) for (const tag of new Set((post.caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((tag) => tag.slice(1).toLowerCase()))) {
    counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  const ranked = [...counts].sort((a, b) => (Number(broadTags.has(a[0])) - Number(broadTags.has(b[0]))) || b[1] - a[1]);
  return ranked.slice(0, 6).map(([tag]) => ({ name: tag, query: tag }));
}

/** Keywords of a topic for matching posts: its name and query words. */
const topicWords = (topic: { name: string; query: string }) => keywords(`${topic.name} ${topic.query.replace(/\breel\b/g, "")}`);

/** How strongly a post is about a topic: shared words, plus hashtags that contain a topic word ("#machinelearning"). */
function postScore(post: GapPost, words: Set<string>) {
  const tags = (post.caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((tag) => tag.slice(1).toLowerCase());
  let score = shared(keywords(post.caption.replace(/#/g, " ")), words);
  for (const word of words) if (word.length >= 4 && tags.some((tag) => tag !== word && tag.includes(word))) score += 1;
  return score;
}

/** Words too broad to make two topics the same on their own ("Student Motivation" is not "Student Productivity"). */
const broadWords = new Set(["student", "tech", "ai", "life", "college", "university", "learning", "learn", "beginner", "study", "online", "career",
  "creator", "money", "free", "project", "work", "build", "building"]);

function overlapMatch(a: Set<string>, b: Set<string>) {
  const smaller = Math.min(a.size, b.size);
  if (!smaller) return false;
  const total = shared(a, b);
  const specific = [...a].filter((word) => b.has(word) && !broadWords.has(word)).length;
  const allBroad = [...a, ...b].every((word) => broadWords.has(word));
  return (specific >= 1 && total / smaller >= 0.5) || (allBroad && total === smaller);
}

/** Same topic when most words of the shorter name match (not only broad ones), or two query words do. */
function sameTopic(a: { name: string; query: string }, b: { name: string; query: string }) {
  if (overlapMatch(keywords(a.name), keywords(b.name))) return true;
  const queryA = keywords(a.query);
  const queryB = keywords(b.query);
  return shared(queryA, queryB) >= 2 && [...queryA].some((word) => queryB.has(word) && !broadWords.has(word));
}

/** Peer topics that describe the account, not content worth copying. */
const genericTopicWords = new Set(["brand", "collaboration", "collab", "partnership", "sponsor", "sponsored", "sponsorship", "promotion", "promo",
  "ad", "advertisement", "giveaway", "announcement", "event", "personal", "miscellaneous", "misc",
  "merch", "behind", "scene", "community", "engagement", "shoutout", "product", "launch", "service", "discount", "sale"]);
const isGenericTopic = (name: string) => [...keywords(name)].some((word) => genericTopicWords.has(word)) || keywords(name).size === 0;

// ---------------------------------------------------------------- the pipeline

const debug = (...args: unknown[]) => { if (process.env.GAPS_DEBUG === "1") console.log("[gaps]", ...args); };

/** Words about a creator's life rather than their content niche. Topics made only of these don't drive peers or gaps. */
const lifestyleWords = new Set(["student", "motivation", "mindset", "life", "lifestyle", "day", "vlog", "personal", "travel", "inspiration",
  "quote", "journey", "self", "growth", "university", "college", "routine", "aesthetic", "morning", "night", "food", "fashion", "outfit",
  "family", "friend", "relationship", "dating", "mental", "wellbeing", "selfcare", "story", "reflection", "milestone", "celebration",
  "holiday", "comeback", "academic", "start", "over", "uni", "school", "campus", "diary", "pov", "vibe", "mood", "cozy", "cute",
  "improvement", "success", "habit", "discipline", "confidence", "wellness", "happiness", "positivity", "wisdom", "affirmation", "spiritual"]);

/** Common caption words that say nothing about a niche. */
const vocabularyStop = new Set(["comment", "send", "follow", "link", "links", "free", "best", "first", "time", "make", "get", "one", "two",
  "three", "will", "want", "here", "every", "just", "like", "need", "really", "actually", "save", "later", "below", "drop", "dm", "inspired",
  "today", "week", "year", "month", "now", "new", "more", "most", "all", "can", "do", "don", "if", "so", "but", "not", "they", "them",
  "their", "we", "our", "me", "he", "she", "his", "her", "who", "which", "when", "there", "these", "those", "than", "then", "also", "only",
  "even", "still", "way", "thing", "people", "anyone", "everyone", "help", "helping", "use", "using", "used", "sense", "info", "gmail",
  "com", "email", "resource", "newsletter", "studying", "episode", "part", "ep", "exactly", "next", "know", "go", "going", "got", "let",
  "would", "could", "should", "much", "many", "some", "any", "each", "own", "back", "full", "out", "up", "down", "off", "very", "too",
  "something", "nothing", "everything", "look", "looks", "see", "watch", "try", "find", "take", "give", "keep", "put", "say", "tell",
  "think", "feel", "love", "good", "great", "big", "little", "real", "right", "sure", "via", "per", "had", "has", "have", "was", "were",
  "been", "being", "did", "does", "its", "it's", "i'm", "you're", "i'll", "i’d", "i'd", "okay", "promise", "soon", "ever", "never",
  "always", "why", "where", "after", "before", "while", "because", "though", "yet", "since", "until", "between", "without", "within",
  "partner", "partnership", "paid", "ad", "sponsored", "link", "bio", "suggestion", "name", "below", "here’s", "here's", "that’s",
  "it’s", "don’t", "you’re", "i’m", "i’ll", "can’t", "won’t", "didn’t", "work", "single", "read", "pixel", "highlight", "traveling",
  "book", "year", "ago", "write", "couldn", "couldn’t", "still", "done", "thing", "stuff", "guy", "everyday", "minute", "hour", "second"]);

function vocabularyWords(text: string, keepLifestyle = false) {
  return [...keywords(text.replace(/https?:\/\/\S+|\S+@\S+\.\S+|@[\w.]+/g, " ").replace(/#/g, " "))]
    .filter((word) => (word.length >= 3 || word === "ai") && !/^\d+$/.test(word) && !vocabularyStop.has(word) && (keepLifestyle || !lifestyleWords.has(word)));
}

/** What the creator's niche is made of: words from at least two of their posts, and their bio. */
function nicheVocabulary(profile: Profile, keepLifestyle = false) {
  const weights = new Map<string, number>();
  for (const post of profile.posts) for (const word of new Set(vocabularyWords(post.caption, keepLifestyle))) weights.set(word, (weights.get(word) ?? 0) + 1);
  for (const word of new Set(vocabularyWords(profile.bio ?? "", keepLifestyle))) weights.set(word, (weights.get(word) ?? 0) + 2);
  for (const word of coinedWords(profile)) weights.delete(word);
  return new Map([...weights].filter(([, weight]) => weight >= 2));
}

/** The creator's coined series names ("TechMaxxing"), lowercased: their brand, useless for finding peers. */
function coinedWords(profile: Profile) {
  const words = new Set<string>();
  for (const post of profile.posts) for (const word of post.caption.split(/[^\p{L}\p{N}]+/u)) if (/\p{Ll}\p{Lu}/u.test(word)) words.add(word.toLowerCase());
  return words;
}

/** Distinct niche words in some texts, broad ones ("tech", "ai", "student") left out. */
function nicheMatches(texts: string[], vocabulary: Map<string, number>, ignore = new Set<string>()) {
  const found = new Set<string>();
  for (const text of texts) for (const word of vocabularyWords(text)) {
    if (vocabulary.has(word) && !broadWords.has(word) && !ignore.has(word)) found.add(word);
  }
  return found.size;
}

const isLifestyle = (name: string) => {
  const words = [...keywords(name)];
  return !words.length || words.every((word) => lifestyleWords.has(word) || broadWords.has(word));
};

/** Gap topics we never suggest: about the account (brands, events) or about life rather than content in the niche. */
const lessonVerbs = new Set(["finding", "checking", "solving", "calculating", "proving", "understanding", "comparing", "choosing", "making", "using", "explaining", "converting", "simplifying"]);
/** Also lesson titles ("Finding Values of K"): a leading how-to verb or a single-letter word. */
const isJunkGap = (name: string, lifestyleNiche = false) => isGenericTopic(name) || (!lifestyleNiche && isLifestyle(name))
  || lessonVerbs.has(name.split(" ")[0].toLowerCase()) || name.split(" ").some((word) => /^\p{L}$/u.test(word));

/** A search query from a post's own niche words, in caption order ("machine learning roadmap python reel"). */
function captionQuery(post: GapPost, vocabulary: Map<string, number>) {
  const text = post.caption.replace(/@[\w.]+/g, " ").replace(/#/g, " ");
  const words: string[] = [];
  for (const raw of text.split(/[^\p{L}\p{N}+]+/u)) {
    if (!raw || /\p{Ll}\p{Lu}/u.test(raw)) continue; // coined series names like "TechMaxxing"
    const word = raw.toLowerCase();
    const key = aliases[stem(word)] ?? stem(word);
    if (!vocabulary.has(key) || words.some((other) => (aliases[stem(other)] ?? stem(other)) === key)) continue;
    words.push(word);
    if (words.length === 4) break;
  }
  return words.filter((word) => !broadWords.has(aliases[stem(word)] ?? stem(word))).length >= 2 ? `${words.join(" ")} reel` : undefined;
}

interface PeerInfo {
  handle: string;
  name?: string;
  followers?: number;
  image?: string;
  /** Topic IDs where this peer has a post on the topic. */
  topicIds: Set<string>;
  posts: GapPost[];
  /** Captions seen anywhere (search snippets and their profile), for the niche check. */
  texts: string[];
  relevance: number;
  /** Topic IDs where they have a post clearly about the topic (two or more topic words). */
  strongIn: Set<string>;
  tooSmall?: boolean;
}

interface WorkTopic extends GapTopic {
  core: boolean;
  /** Peer handle -> their posts on this topic. */
  evidence: Map<string, GapPost[]>;
  /** Suggested by Keenable from the creator's own profile (niche-aware), rather than taken from one peer's topics. */
  suggested?: boolean;
}

const samePost = (a: GapPost, b: GapPost) => a.url === b.url && a.caption === b.caption;

function addEvidence(topic: WorkTopic, peers: Map<string, PeerInfo>, handle: string, name: string | undefined, posts: GapPost[]) {
  const peer = peers.get(handle) ?? { handle, name, topicIds: new Set<string>(), posts: [], texts: [], relevance: 0, strongIn: new Set<string>() };
  if (posts.some((post) => postScore(post, topicWords(topic)) >= 2)) peer.strongIn.add(topic.id);
  peer.name ??= name;
  peer.topicIds.add(topic.id);
  const list = topic.evidence.get(handle) ?? [];
  for (const post of posts) {
    if (!list.some((other) => samePost(other, post))) list.push(post);
    if (!peer.posts.some((other) => samePost(other, post))) peer.posts.push(post);
  }
  topic.evidence.set(handle, list);
  peers.set(handle, peer);
}

const bestLikes = (posts: GapPost[]) => posts.reduce<number | undefined>((best, post) => post.likes !== undefined && post.likes > (best ?? -1) ? post.likes : best, undefined);

/** Best first: known likes, then a real post link, then newest. */
function byStrength(a: GapPost, b: GapPost) {
  return (b.likes ?? -1) - (a.likes ?? -1)
    || Number(/\/(reel|p)\//.test(b.url)) - Number(/\/(reel|p)\//.test(a.url))
    || (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "");
}

async function searchInstagram(keenable: Keenable, query: string) {
  const response = await keenable.search(query, { site: "instagram.com", maxResults: 20, snippetMaxLength: 400 });
  return response.results.map(parseResult).filter((found): found is Found => !!found);
}

/** The first sentence of a caption without hashtags, if it is short enough to quote. */
function subject(caption: string | undefined, max = 90) {
  const text = caption?.replace(/#[\p{L}\p{N}_]+/gu, "").replace(/@[\w.]+/g, "").replace(/\s+/g, " ").trim();
  const sentence = text?.split(/(?<=[.!?])\s+/)[0]?.replace(/[.!?:]+$/, "").trim();
  return sentence && sentence.length >= 12 && sentence.length <= max ? sentence : undefined;
}

const suggestPrompt = "First work out this creator's niche from their bio and posts. Then list 8 specific topics that popular "
  + "Instagram creators in that same niche post about and that get engagement, but that this creator has NOT covered in their "
  + "recent posts. Make each one concrete and searchable: a tool, technique, project type, career step or concept that people in "
  + "this niche make reels about, not a broad field. Use names of 2 to 4 words, each with a search query to find reels on it. "
  + "No topics about the creator's own private life, brand deals or events.";

function ideaPrompt(topic: string, kind: GapIdea["kind"], context: string | undefined) {
  return `Write ONE new short-form reel idea for this creator about "${topic}"`
    + (kind === "gap" ? ", a topic similar creators post about that this creator hasn't covered yet. " : ", a topic they already post about: take a fresh angle they haven't posted yet. ")
    + (context ? `For context, a similar creator's reel on it: "${context}". Don't copy it. ` : "")
    + "Write it the way this creator would: first person, concrete (specific numbers, tools or steps), and building on what already works "
    + "in their recent posts (their recurring series, formats and calls to action). Don't claim personal experiences or results "
    + "their posts don't mention. Answer in exactly two lines and nothing else:\n"
    + "TITLE: <reel title, under 70 characters>\nHOOK: <the first spoken sentence, under 120 characters>";
}

/** A line from the answer, or undefined when it is empty, too long, or loops ("forever always forever…"). */
function ideaLine(content: string | undefined, label: string, min: number, max: number) {
  const line = content?.match(new RegExp(`${label}\\s*[:：]\\s*(.+)`, "i"))?.[1]
    ?.replace(/[*_`]/g, "").replace(/^["“'\s]+|["”'\s]+$/g, "").replace(/\s+/g, " ").trim();
  if (!line || line.length < min || line.length > max || /TITLE|HOOK|<|>/.test(line)) return undefined;
  const counts = new Map<string, number>();
  for (const word of line.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (word.length >= 4 && !stopWords.has(word) && !vocabularyStop.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts.values()].some((n) => n > 2) ? undefined : line.charAt(0).toUpperCase() + line.slice(1);
}

function templateIdea(topic: GapTopic, kind: GapIdea["kind"], context: string | undefined) {
  const name = topic.name.toLowerCase();
  if (kind === "gap") {
    return {
      title: `${topic.name}: where I'd start`,
      hook: context && context.length <= 60 && /^\p{Lu}/u.test(context) && context.split(" ").length >= 3
        ? `Everyone is posting "${context}". Here's what they leave out.`
        : `Everyone in my niche is talking about ${name}. Here's what they leave out.`,
    };
  }
  return { title: `${topic.name}: what nobody tells you`, hook: `I've posted about ${name} before, but I left out the most useful part.` };
}

function score(peerCount: number, likes: number | undefined, newest: string | undefined, kind: GapIdea["kind"]) {
  const peerPart = Math.min(peerCount, 6) / 6 * 45;
  const likesPart = likes && likes > 0 ? Math.min(Math.log10(likes + 1) / 4, 1) * 35 : 0;
  const days = newest ? (Date.now() - Date.parse(newest)) / 86_400_000 : undefined;
  const recencyPart = days === undefined ? 5 : days <= 14 ? 15 : days <= 60 ? 10 : days <= 180 ? 6 : 3;
  return Math.max(0, Math.min(100, Math.round(peerPart + likesPart + recencyPart + (kind === "gap" ? 5 : 0))));
}

function whyText(topic: GapTopic, peerCount: number, likes: number | undefined, kind: GapIdea["kind"]) {
  const creators = `${peerCount} creator${peerCount === 1 ? "" : "s"} in your niche`;
  const top = likes ? `; the best reel has ${short(likes)} likes` : "";
  return kind === "gap"
    ? `We found ${creators} posting about ${topic.name.toLowerCase()}${top}. You haven't covered it yet.`
    : `You already post about ${topic.name.toLowerCase()}, and we found ${creators} doing it too${top}. Go one level deeper.`;
}

const minRelevance = 3;
const minFollowers = 1_000;

async function runPipeline(keenable: Keenable, user: User, handle: string): Promise<GapAnalysis> {
  const started = Date.now();
  const left = () => totalBudgetMs - (Date.now() - started);
  const url = profileUrl(handle);

  // 1. The creator's profile and their topics, in parallel. The profile is required.
  // The third call asks for topics the creator's niche posts about and they haven't. Those are only candidates:
  // a gap is kept only when Instagram search finds at least two creators in the niche posting about it (stage 4).
  const [profileRun, topicsRun, suggestRun] = await settle([
    keenable.fetch([url], { maxChars: 20_000, maxAgeHours: 24 }),
    keenable.fetch([url], { maxAgeHours: 24, prompt: "Group this creator's recent posts into 5 to 7 content topics.", schema: topicSchema }),
    keenable.fetch([url], { maxAgeHours: 24, prompt: suggestPrompt, schema: topicSchema }),
  ], 35_000);
  if (profileRun.status === "rejected") {
    const reason = profileRun.reason;
    if (reason instanceof KeenableAPIError && (reason.statusCode === 404 || reason.statusCode === 422)) {
      throw new AppError(404, `We couldn't read @${handle} on Instagram. Check the handle and that the profile is public.`);
    }
    if (reason instanceof Error && reason.message === "timed out") throw new AppError(504, "Keenable did not answer in time. Try again.");
    keenableError(reason);
  }
  const profile = parseProfile(handle, profileRun.value.results[0]);
  if (!profile || !profile.posts.length) {
    throw new AppError(404, `We couldn't read @${handle} on Instagram. Check the handle and that the profile is public.`);
  }
  // Keenable returns the profile photo on some reads and not others; any of the three reads will do.
  profile.image ??= [topicsRun, suggestRun]
    .map((run) => (run.status === "fulfilled" ? run.value.results[0]?.image : undefined))
    .find((image): image is string => Boolean(image && /^https:\/\//.test(image)));
  let vocabulary = nicheVocabulary(profile);
  const coined = coinedWords(profile);
  let raw = topicsRun.status === "fulfilled" ? readTopics(topicsRun.value.results[0]).filter((topic) => topic.name.split(/\s+/).length <= 8) : [];
  if (raw.length < 3) raw = hashtagTopics(profile.posts);
  debug("stage 1", Date.now() - started, "ms; vocabulary", [...vocabulary].sort((a, b) => b[1] - a[1]).map(([word]) => word).join(" "));

  // Topics: short names, overlapping ones merged, the creator's posts assigned to the best match.
  const takenIds = new Set<string>();
  const topics: WorkTopic[] = [];
  for (const entry of raw) {
    const name = topicLabel(entry.name);
    const query = searchQuery(entry.name, entry.query, coined);
    if (!name || topics.some((topic) => topic.name.toLowerCase() === name.toLowerCase() || sameTopic(topic, { name, query }))) continue;
    topics.push({ id: uniqueSlug(name, takenIds), name, query, covered: true, posts: [], peers: [], core: !isLifestyle(name), evidence: new Map() });
    if (topics.length === 6) break;
  }
  for (const post of profile.posts) {
    const scored = topics.map((topic) => ({ topic, score: postScore(post, topicWords(topic)) })).sort((a, b) => b.score - a.score);
    if (scored[0]?.score) scored[0].topic.posts.push(post);
  }
  // When most of the creator's posts are lifestyle (a travel, mindset or day-in-the-life creator), lifestyle IS
  // their niche: every topic can drive peer discovery and lifestyle gaps are allowed.
  const assigned = topics.reduce((sum, topic) => sum + topic.posts.length, 0);
  const lifestylePosts = topics.filter((topic) => !topic.core).reduce((sum, topic) => sum + topic.posts.length, 0);
  const lifestyleNiche = assigned > 0 && lifestylePosts / assigned >= 0.5;
  if (lifestyleNiche) {
    for (const topic of topics) topic.core = true;
    vocabulary = nicheVocabulary(profile, true);
  }
  // Core topics drive peer discovery: niche (not lifestyle) topics the creator posts about most.
  const core = topics.filter((topic) => topic.core).sort((a, b) => b.posts.length - a.posts.length).slice(0, 4);
  if (!core.length && topics[0]) core.push(topics[0]);
  for (const topic of topics) topic.core = core.includes(topic);

  // 2. Peers: per core topic, one search on the topic and one on the creator's own best post about it.
  const plans = core.flatMap((topic) => {
    const fromCaption = topic.posts.map((post) => captionQuery(post, vocabulary)).find(Boolean);
    return [{ topic, query: topic.query }, ...(fromCaption && fromCaption !== topic.query ? [{ topic, query: fromCaption }] : [])];
  });
  const peers = new Map<string, PeerInfo>();
  const peerSearches = await settle(plans.map((plan) => searchInstagram(keenable, plan.query)), Math.min(15_000, left() - 40_000));
  peerSearches.forEach((run, index) => {
    if (run.status !== "fulfilled") return;
    const { topic } = plans[index];
    const words = topicWords(topic);
    for (const found of run.value) {
      if (found.handle === handle) continue;
      const posts = [...(found.post ? [found.post] : []), ...found.profilePosts].filter((post) => postScore(post, words) > 0 || nicheMatches([post.caption], vocabulary) >= minRelevance);
      if (!posts.length) continue;
      addEvidence(topic, peers, found.handle, found.name, posts.slice(0, 2));
      peers.get(found.handle)!.texts.push(...posts.map((post) => post.caption));
    }
  });
  if (peerSearches.length && peerSearches.every((run) => run.status === "rejected")) {
    const reason = (peerSearches[0] as PromiseRejectedResult).reason;
    if (!(reason instanceof Error && reason.message === "timed out")) keenableError(reason);
  }
  const updateRelevance = (peer: PeerInfo) => { peer.relevance = nicheMatches(peer.texts, vocabulary); };
  peers.forEach(updateRelevance);
  const strengthIn = (topic: WorkTopic) => (a: PeerInfo, b: PeerInfo) =>
    (topic.evidence.get(b.handle)?.length ?? 0) - (topic.evidence.get(a.handle)?.length ?? 0)
    || (bestLikes(b.posts) ?? -1) - (bestLikes(a.posts) ?? -1) || b.relevance - a.relevance;
  // Relevant: clearly in the creator's niche, or (if not a hobby account) clearly on this topic.
  const relevantIn = (topic: WorkTopic) => [...topic.evidence.keys()].map((key) => peers.get(key)!)
    .filter((peer) => peer.relevance >= minRelevance || (peer.strongIn.has(topic.id) && !peer.tooSmall)).sort(strengthIn(topic));
  debug("stage 2", Date.now() - started, "ms;", plans.map((plan) => plan.query).join(" | "), "; peers", peers.size);

  // 3. Read the most relevant peers' profiles (round robin over core topics) for their topics and follower counts.
  const toRead: PeerInfo[] = [];
  for (let round = 0; toRead.length < peerProfilesToRead && round < 4; round++) {
    for (const topic of core) {
      const next = relevantIn(topic).find((peer) => !toRead.includes(peer));
      if (next && toRead.length < peerProfilesToRead) toRead.push(next);
    }
  }
  const reads = await settle(toRead.flatMap((peer) => [
    keenable.fetch([profileUrl(peer.handle)], { maxChars: 8_000, maxAgeHours: 72 }).then((response) => ({ peer, page: response.results[0], grouped: false })),
    keenable.fetch([profileUrl(peer.handle)], { maxAgeHours: 72, prompt: "Group this creator's recent posts into 5 to 7 content topics.", schema: topicSchema })
      .then((response) => ({ peer, page: response.results[0], grouped: true })),
  ]), Math.min(22_000, left() - 25_000));
  const peerTopics = new Map<string, RawTopic[]>();
  const peerPosts = new Map<string, GapPost[]>();
  for (const read of fulfilled(reads)) {
    if (read.grouped) {
      peerTopics.set(read.peer.handle, readTopics(read.page).filter((topic) => topic.name.split(/\s+/).length <= 8));
      continue;
    }
    const parsed = parseProfile(read.peer.handle, read.page);
    if (!parsed) continue;
    read.peer.name = parsed.name ?? read.peer.name;
    read.peer.followers = parsed.followers;
    read.peer.image = parsed.image;
    read.peer.texts.push(...parsed.posts.map((post) => post.caption), parsed.bio ?? "");
    updateRelevance(read.peer);
    // A few hundred followers is a hobby account, not a similar creator.
    if (parsed.followers !== undefined && parsed.followers < minFollowers) {
      read.peer.relevance = 0;
      read.peer.tooSmall = true;
    }
    peerPosts.set(read.peer.handle, parsed.posts);
  }
  debug("stage 3", Date.now() - started, "ms; read", toRead.map((peer) => `${peer.handle}(${peer.relevance})`).join(" "));

  // Gap candidates: topics of niche-relevant peers that match none of the creator's topics or posts.
  const candidates: { peer: string; rank: number; topic: RawTopic; posts: GapPost[] }[] = [];
  for (const [peerHandle, list] of peerTopics) {
    const peer = peers.get(peerHandle)!;
    if (peer.relevance < minRelevance) continue;
    const posts = peerPosts.get(peerHandle) ?? [];
    for (const rawTopic of list) {
      const words = topicWords(rawTopic);
      const matching = posts.filter((post) => postScore(post, words) > 0).sort(byStrength).slice(0, 3);
      const covered = topics.find((topic) => sameTopic(topic, rawTopic));
      if (covered) {
        addEvidence(covered, peers, peerHandle, peer.name, matching.slice(0, 1));
        continue;
      }
      if (isJunkGap(rawTopic.name, lifestyleNiche)) continue;
      // The creator already posted about it, even if their topic list missed it.
      if (profile.posts.filter((post) => postScore(post, words) >= 2).length >= 2) continue;
      candidates.push({ peer: peerHandle, rank: toRead.indexOf(peer), topic: rawTopic, posts: matching });
    }
  }
  const clusters: { members: typeof candidates }[] = [];
  for (const candidate of candidates) {
    const cluster = clusters.find((entry) => entry.members.some((member) => sameTopic(member.topic, candidate.topic)));
    if (cluster) cluster.members.push(candidate);
    else clusters.push({ members: [candidate] });
  }
  const peerCount = (cluster: { members: typeof candidates }) => new Set(cluster.members.map((member) => member.peer)).size;
  const bestRank = (cluster: { members: typeof candidates }) => Math.min(...cluster.members.map((member) => member.rank));
  // How close a candidate is to the creator's niche: niche words in its name and the peers' posts on it.
  const affinity = (cluster: { members: typeof candidates }) => nicheMatches(cluster.members.flatMap((member) =>
    [member.topic.name, member.topic.query, ...member.posts.map((post) => post.caption)]), vocabulary);
  const shortlisted: typeof clusters = [];
  const used = new Map<string, number>();
  for (const cluster of clusters.sort((a, b) => peerCount(b) - peerCount(a) || affinity(b) - affinity(a) || bestRank(a) - bestRank(b))) {
    if (shortlisted.length === maxGaps) break;
    // One peer's topic must be clearly in the creator's niche, and each such peer adds two at most.
    if (peerCount(cluster) === 1 && ((used.get(cluster.members[0].peer) ?? 0) >= 2 || affinity(cluster) < 1)) continue;
    shortlisted.push(cluster);
    for (const member of cluster.members) used.set(member.peer, (used.get(member.peer) ?? 0) + 1);
  }
  const gapCandidates: WorkTopic[] = shortlisted.map((cluster) => {
    const members = [...cluster.members].sort((a, b) => a.rank - b.rank);
    const name = topicLabel(members.map((member) => member.topic.name).sort((a, b) => a.length - b.length)[0]);
    // The label is the clearest search; a short label borrows one word from the peer's own query.
    // Proof posts are kept only when they are in the creator's niche, so the query can stay plain.
    const query = searchQuery(name, name.split(" ").length >= 2 ? name : `${name} ${members[0].topic.query.split(/\s+/)[0] ?? ""}`, coined);
    const gap: WorkTopic = { id: uniqueSlug(name, takenIds), name, query, covered: false, posts: [], peers: [], core: false, evidence: new Map() };
    for (const member of members) addEvidence(gap, peers, member.peer, peers.get(member.peer)?.name, member.posts.slice(0, 2));
    return gap;
  }).filter((gap) => !isJunkGap(gap.name, lifestyleNiche) && !topics.some((topic) => topic.name.toLowerCase() === gap.name.toLowerCase()));
  // Plus the niche topics Keenable suggested from the creator's profile, checked the same way.
  const suggested = suggestRun.status === "fulfilled" ? readTopics(suggestRun.value.results[0]) : [];
  for (const entry of suggested) {
    if (gapCandidates.length >= maxGapCandidates) break;
    const name = topicLabel(entry.name);
    const query = searchQuery(entry.name, entry.query, coined);
    const candidate = { name, query };
    if (!name || isJunkGap(name, lifestyleNiche) || [...topics, ...gapCandidates].some((topic) => topic.name.toLowerCase() === name.toLowerCase() || sameTopic(topic, candidate))) continue;
    if (profile.posts.filter((post) => postScore(post, topicWords(candidate)) >= 2).length >= 2) continue;
    gapCandidates.push({ id: uniqueSlug(name, takenIds), name, query, covered: false, posts: [], peers: [], core: false, evidence: new Map(), suggested: true });
  }
  debug("clusters", clusters.map((cluster) => `${cluster.members[0].topic.name}:${peerCount(cluster)}/${affinity(cluster)}`).join(" | "));
  debug("gap candidates", gapCandidates.map((gap) => `${gap.name} [${[...gap.evidence.keys()].join(",")}] q="${gap.query}"`).join(" | "));

  // 4. In parallel: proof searches for the gap candidates, and idea drafts for them and for the strongest core topics.
  const evidenceScore = (topic: WorkTopic) => score(relevantIn(topic).length, bestLikes(relevantIn(topic).flatMap((peer) => topic.evidence.get(peer.handle) ?? [])), undefined, "double-down");
  const doubleDowns = core.filter((topic) => relevantIn(topic).length >= 2).sort((a, b) => evidenceScore(b) - evidenceScore(a)).slice(0, 2);
  const ideaTopics = [...gapCandidates.map((topic) => ({ topic, kind: "gap" as const })), ...doubleDowns.map((topic) => ({ topic, kind: "double-down" as const }))];
  const contextFor = (topic: WorkTopic) => [...topic.evidence.values()].flat().sort(byStrength).map((post) => subject(post.caption)).find(Boolean);
  const budget = Math.min(22_000, left());
  const [gapSearches, drafts] = await Promise.all([
    settle(gapCandidates.map((gap) => searchInstagram(keenable, gap.query)), budget),
    settle(ideaTopics.map(({ topic, kind }) => keenable.fetch([url], { maxAgeHours: 24, prompt: ideaPrompt(topic.name, kind, contextFor(topic)) })
      .then((response) => response.results[0]?.content)), budget),
  ]);
  gapSearches.forEach((run, index) => {
    if (run.status !== "fulfilled") return;
    const gap = gapCandidates[index];
    const words = topicWords(gap);
    const own = new Set(words);
    for (const found of run.value) {
      if (found.handle === handle || !found.post) continue;
      const known = peers.get(found.handle);
      const onTopic = postScore(found.post, words) > 0;
      const inNiche = (known && known.relevance >= minRelevance) || nicheMatches([found.post.caption], vocabulary, own) >= 2;
      if (!onTopic || !inNiche) continue;
      addEvidence(gap, peers, found.handle, found.name, [found.post]);
      const peer = peers.get(found.handle)!;
      peer.texts.push(found.post.caption);
      // Found through the niche-scoped gap search, so they count as relevant for this gap.
      if (!known || known.relevance >= minRelevance) peer.relevance = Math.max(peer.relevance, nicheMatches(peer.texts, vocabulary), minRelevance);
    }
  });
  // A gap needs at least two distinct relevant creators behind it. Fewer, credible gaps beat many weak ones.
  const gapLikes = (gap: WorkTopic) => bestLikes(relevantIn(gap).flatMap((peer) => gap.evidence.get(peer.handle) ?? [])) ?? -1;
  // A gap needs real evidence. A niche-aware suggestion needs two creators in the niche posting about it; a topic taken
  // from one peer's profile (where junk like "Brands" came from) needs three, or two and a reel with real reach.
  const backed = (gap: WorkTopic) => relevantIn(gap).length >= 3 || (relevantIn(gap).length >= 2 && (gap.suggested || gapLikes(gap) >= 500));
  const gaps = gapCandidates.filter(backed)
    .sort((a, b) => Math.min(relevantIn(b).length, 4) - Math.min(relevantIn(a).length, 4) || gapLikes(b) - gapLikes(a)).slice(0, 3);
  debug("stage 4", Date.now() - started, "ms; gaps", gaps.map((gap) => `${gap.name}(${relevantIn(gap).length})`).join(" "));

  // Peers shown: two per core topic and gap (round robin), then the most relevant others, up to the cap.
  const keep: PeerInfo[] = [];
  // First up to three backers of every idea, so each idea's count matches the creators the graph shows.
  for (const { topic, kind } of ideaTopics) {
    if (kind === "gap" && !gaps.includes(topic)) continue;
    for (const peer of relevantIn(topic).filter((peer) => !keep.includes(peer)).slice(0, 3)) if (keep.length < maxPeers) keep.push(peer);
  }
  const groups = [...core, ...gaps];
  for (let round = 0; round < 2; round++) {
    for (const topic of groups) {
      const next = relevantIn(topic).find((peer) => !keep.includes(peer));
      if (next && keep.length < maxPeers) keep.push(next);
    }
  }
  const rest = [...peers.values()].filter((peer) => !peer.tooSmall && peer.relevance >= minRelevance && !keep.includes(peer))
    .sort((a, b) => b.topicIds.size - a.topicIds.size || b.relevance - a.relevance || (bestLikes(b.posts) ?? -1) - (bestLikes(a.posts) ?? -1));
  for (const peer of rest) if (keep.length < maxPeers) keep.push(peer);
  const kept = new Set(keep.map((peer) => peer.handle));

  // 5. Ideas, scored from the evidence.
  const ideas: GapIdea[] = ideaTopics.flatMap(({ topic, kind }, index) => {
    if (kind === "gap" && !gaps.includes(topic)) return [];
    const backers = relevantIn(topic).filter((peer) => kept.has(peer.handle));
    // Every idea names at least two creators shown in the graph; anything less isn't evidence.
    if (backers.length < 2) return [];
    const evidence = backers.flatMap((peer) => topic.evidence.get(peer.handle) ?? []);
    const proof = [...evidence].sort(byStrength).filter((post, i, all) => all.findIndex((other) => other.author === post.author) === i).slice(0, 4);
    const likes = bestLikes(evidence);
    const content = drafts[index]?.status === "fulfilled" ? (drafts[index] as PromiseFulfilledResult<string | undefined>).value : undefined;
    const fallback = templateIdea(topic, kind, contextFor(topic));
    const title = ideaLine(content, "TITLE", 8, 70);
    const hook = ideaLine(content, "HOOK", 15, 160);
    if (!title || !hook) debug("idea fallback", topic.name, drafts[index]?.status, JSON.stringify(content?.slice(0, 300)));
    const newest = proof.map((post) => post.publishedAt).filter(Boolean).sort().at(-1);
    return [{
      id: `idea-${topic.id}`,
      topicId: topic.id,
      kind,
      title: title ?? fallback.title,
      hook: hook ?? fallback.hook,
      // The same creators the graph links to this topic.
      why: whyText(topic, backers.length, likes, kind),
      proof,
      score: score(backers.length, likes, newest, kind),
    }];
  }).sort((a, b) => b.score - a.score);

  const allTopics = [...topics, ...gaps];
  const finalTopics: GapTopic[] = allTopics.map(({ evidence, core: _core, ...topic }) => ({
    ...topic,
    posts: topic.posts.slice(0, 6),
    peers: [...evidence.keys()].filter((peer) => kept.has(peer)),
    bestLikes: bestLikes([...evidence].filter(([peer]) => kept.has(peer)).flatMap(([, posts]) => posts)),
  }));
  const finalPeers: GapPeer[] = keep.map((peer) => ({
    handle: peer.handle,
    name: peer.name,
    url: profileUrl(peer.handle),
    followers: peer.followers,
    image: peer.image,
    topicIds: allTopics.filter((topic) => topic.evidence.has(peer.handle)).map((topic) => topic.id),
    // Real reels first; a post known only from their profile page links to the profile, so drop those when reels exist.
    posts: (() => {
      const sorted = [...peer.posts].sort(byStrength);
      const reels = sorted.filter((post) => isPostUrl(post.url));
      return (reels.length ? reels : sorted).slice(0, 5);
    })(),
  }));
  debug("done", Date.now() - started, "ms");

  return {
    id: randomUUID(),
    ownerId: user.id,
    handle,
    profile: { name: profile.name, bio: profile.bio, followers: profile.followers, postCount: profile.postCount, image: profile.image },
    topics: finalTopics,
    peers: finalPeers,
    ideas,
    createdAt: new Date().toISOString(),
    provider: "keenable",
  };
}

// ---------------------------------------------------------------- public API

/** Analyses an Instagram creator's content gaps, saves the analysis and returns it. Demo data without `KEENABLE_API_KEY`. */
export async function analyzeCreator(user: User, handle: string): Promise<GapAnalysis> {
  const keenable = client();
  let analysis: GapAnalysis;
  if (!keenable) analysis = mockAnalysis(user, handle);
  else {
    try {
      analysis = await runPipeline(keenable, user, handle);
    } catch (error) {
      keenableError(error);
    }
  }
  await store().saveGapAnalysis(analysis);
  return analysis;
}

/** The creator's analyses, newest first (at most 20). */
export async function listGapAnalyses(user: User): Promise<GapAnalysis[]> {
  return store().listGapAnalyses(user.id, 20);
}

export async function getGapAnalysis(user: User, analysisId: string): Promise<GapAnalysis> {
  const analysis = await store().getGapAnalysis(analysisId);
  if (!analysis || analysis.ownerId !== user.id) throw new AppError(404, "Analysis not found.");
  return analysis;
}

/** Compare Instagram URLs regardless of "www." and a trailing slash. */
const urlKey = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "").toLowerCase();
const isPostUrl = (url: string) => /instagram\.com\/(reel|reels|p)\//i.test(url);

/**
 * Fills in the creator's and similar creators' profile photos and reel thumbnails after the analysis, so the map appears
 * first and the pictures follow. Keenable returns a page's main image when it reads an Instagram profile (the photo) or
 * a reel (its thumbnail), but only on some reads: one batch of 8 profiles came back with 5 or 6 photos, a different set
 * each time. So whatever is still missing after the first pass is asked for once more, and an analysis with a missing
 * photo is looked up again on a later visit (imagesWanted). Pictures that stay missing show as initials.
 */
export async function addGapImages(user: User, analysisId: string): Promise<GapAnalysis> {
  const analysis = await getGapAnalysis(user, analysisId);
  if (!imagesWanted(analysis)) return analysis;
  const keenable = client();
  const images = new Map<string, string>();
  if (keenable) {
    const started = Date.now();
    const urls: string[] = [];
    const want = (url: string) => { if (urls.length < 32 && !urls.some((other) => urlKey(other) === urlKey(url))) urls.push(url); };
    if (!analysis.profile.image) want(profileUrl(analysis.handle));
    for (const peer of analysis.peers) if (!peer.image) want(peer.url);
    // Reels shown first: ideas' proof, then each creator's best reels.
    for (const idea of analysis.ideas) for (const post of idea.proof) if (!post.image && isPostUrl(post.url)) want(post.url);
    for (const peer of analysis.peers) for (const post of peer.posts.slice(0, 3)) if (!post.image && isPostUrl(post.url)) want(post.url);
    const pass = async (batch: string[], ms: number) => {
      const chunks = Array.from({ length: Math.ceil(batch.length / 8) }, (_, index) => batch.slice(index * 8, index * 8 + 8));
      const runs = await settle(chunks.map((chunk) => keenable.fetch(chunk, { maxChars: 500, maxAgeHours: 168 })), ms);
      for (const page of fulfilled(runs).flatMap((response) => response.results)) {
        if (!page.error && page.image && /^https:\/\//.test(page.image)) images.set(urlKey(page.url), page.image);
      }
    };
    await pass(urls, 25_000);
    const missing = urls.filter((url) => !images.has(urlKey(url)));
    const left = 45_000 - (Date.now() - started);
    if (missing.length && left > 5_000) await pass(missing, left);
    debug("images", images.size, "of", urls.length, "in", Date.now() - started, "ms");
  }
  const withImage = (post: GapPost): GapPost => post.image || !images.has(urlKey(post.url)) ? post : { ...post, image: images.get(urlKey(post.url)) };
  const updated: GapAnalysis = {
    ...analysis,
    profile: { ...analysis.profile, image: analysis.profile.image ?? images.get(urlKey(profileUrl(analysis.handle))) },
    peers: analysis.peers.map((peer) => ({ ...peer, image: peer.image ?? images.get(urlKey(peer.url)), posts: peer.posts.map(withImage) })),
    ideas: analysis.ideas.map((idea) => ({ ...idea, proof: idea.proof.map(withImage) })),
    topics: analysis.topics.map((topic) => ({ ...topic, posts: topic.posts.map(withImage) })),
    imagesAddedAt: new Date().toISOString(),
  };
  await store().saveGapAnalysis(updated);
  return updated;
}

export function gapStarterPrompt(analysis: GapAnalysis, idea: GapIdea) {
  return `Make a 30 to 45 second vertical reel on "${idea.title}". Open with this hook in the first two seconds: "${idea.hook}" `
    + `Say it in my own voice, the way I talk to my audience as @${analysis.handle}, and keep it original: the attached reels from other creators `
    + "only show the topic works, so don't copy their script, structure or visuals. End with a call to follow for more.";
}

/** Starts a studio project from a "post next" idea, with its proof posts as research and a starter prompt. */
export async function startProjectFromGap(user: User, analysisId: string, ideaId: string): Promise<{ project: Project; researchContext: ResearchContext; starterPrompt: string }> {
  const analysis = await getGapAnalysis(user, analysisId);
  const idea = analysis.ideas.find((entry) => entry.id === ideaId);
  if (!idea) throw new AppError(404, "Idea not found.");
  const sources: ResearchContext["sources"] = idea.proof.map((post) => ({
    title: `${trimTo(post.caption.replace(/\s+/g, " ").trim() || "Instagram post", 120)} (@${post.author})`.slice(0, 300),
    url: post.url,
    excerpt: `${post.caption}${post.likes !== undefined ? ` (${short(post.likes)} likes)` : ""}`.slice(0, 1200),
  }));
  const researchContext: ResearchContext = {
    topic: idea.title.slice(0, 300),
    summary: (analysis.provider === "mock" ? `Demo idea: set KEENABLE_API_KEY for real peer posts. ${idea.why}` : idea.why).slice(0, 4000),
    sources,
    provider: analysis.provider,
  };
  const prompt = gapStarterPrompt(analysis, idea);
  const project = await createProject(user, { title: idea.title.slice(0, 120) });
  const saved: Project = { ...project, trend: { itemId: `gap:${analysis.id}:${idea.id}`, researchContext, starterPrompt: prompt } };
  await store().saveProject(saved);
  return { project: saved, researchContext, starterPrompt: prompt };
}

// ---------------------------------------------------------------- demo data

/** A believable analysis with fictional creators (every handle ends in ".demo"), so the UI works without Keenable. */
function mockAnalysis(user: User, handle: string): GapAnalysis {
  const now = Date.now();
  const day = (n: number) => new Date(now - n * 86_400_000).toISOString();
  const own = (caption: string, n: number, kind: GapPost["kind"] = "reel"): GapPost => ({ url: profileUrl(handle), author: handle, caption, kind, publishedAt: day(n) });
  const peer = (author: string, id: string, caption: string, n: number, likes?: number, comments?: number): GapPost =>
    ({ url: `https://www.instagram.com/reel/${id}/`, author, caption, kind: "reel", publishedAt: day(n), likes, comments });

  const posts = {
    lena: [
      peer("lena.ships.demo", "DEMOlena01", "I shipped 12 AI side projects in 12 weeks. Here's the one that actually got users #buildinpublic #ai", 4, 1900, 212),
      peer("lena.ships.demo", "DEMOlena02", "Your first Python project should be boring. Here's why #coding #python", 19, 840, 61),
    ],
    marco: [
      peer("marco.quant.demo", "DEMOmarco01", "The 4 math courses every future quant needs (all free) #quantfinance #math", 7, 1200, 95),
      peer("marco.quant.demo", "DEMOmarco02", "I failed my first quant interview. These 3 questions got me #interviewprep #quant", 12, 2300, 310),
    ],
    aisha: [
      peer("aisha.learns.ai.demo", "DEMOaisha01", "How I prep for a tech interview in 14 days: LeetCode, system design, mock calls #interviewprep #coding", 3, 3100, 420),
      peer("aisha.learns.ai.demo", "DEMOaisha02", "Transformers explained with sticky notes #ai #machinelearning", 22, 960, 48),
    ],
    theo: [
      peer("theo.desk.setup.demo", "DEMOtheo01", "My 2026 study desk setup: one monitor, one rule #productivity #desksetup", 5, 4200, 380),
      peer("theo.desk.setup.demo", "DEMOtheo02", "The Notion system that runs my semester #productivity #student", 16),
    ],
    nora: [
      peer("nora.stats.demo", "DEMOnora01", "The birthday paradox, but with your group chat #statistics #math", 9, 640, 37),
      peer("nora.stats.demo", "DEMOnora02", "3 AI side projects that teach you more statistics than a lecture #ai #statistics", 14),
    ],
    kai: [
      peer("kai.codes.late.demo", "DEMOkai01", "Built a voice assistant for my dorm in one weekend #buildinpublic #esp32", 6, 1500, 140),
      peer("kai.codes.late.demo", "DEMOkai02", "Day in my life as a CS student with a startup #studentlife #coding", 25, 720),
    ],
    sam: [
      peer("sam.offer.season.demo", "DEMOsam01", "What the internship recruiter actually reads on your CV #internship #interviewprep", 8, 2700, 260),
    ],
    ivy: [
      peer("ivy.focus.demo", "DEMOivy01", "Pomodoro is wrong for most students. Try this instead #productivity #studytips", 11, 980, 70),
    ],
  };

  const topics: GapTopic[] = [
    { id: "coding-projects", name: "Coding Projects", query: "coding projects beginners reel", covered: true,
      posts: [own("Build with me ep. 4: the 5 free repos I'd use to learn coding from zero #coding #tech", 3), own("I wired a tiny weather display to my desk lamp #coding #electronics", 15)],
      peers: ["lena.ships.demo", "kai.codes.late.demo"], bestLikes: 1900 },
    { id: "machine-learning-roadmaps", name: "Machine Learning Roadmaps", query: "machine learning roadmap reel", covered: true,
      posts: [own("A 6-week machine learning plan for beginners, all free #machinelearning #ai", 1), own("4 ML projects that look great on a CV #machinelearning", 5, "carousel")],
      peers: ["aisha.learns.ai.demo", "lena.ships.demo"], bestLikes: 960 },
    { id: "quant-finance", name: "Quant Finance", query: "quant finance roadmap reel", covered: true,
      posts: [own("What quants actually do all day, explained with coffee #quant #finance", 20)],
      peers: ["marco.quant.demo"], bestLikes: 1200 },
    { id: "statistics-and-math", name: "Statistics and Math", query: "statistics math concepts reel", covered: true,
      posts: [own("Why your exam average lies to you: the median, explained #statistics #math", 6)],
      peers: ["nora.stats.demo", "marco.quant.demo"], bestLikes: 1200 },
    { id: "ai-study-tools", name: "AI Study Tools", query: "ai study tools students reel", covered: true,
      posts: [own("I turned my lecture notes into an AI quiz partner #ai #study", 8)],
      peers: ["aisha.learns.ai.demo"], bestLikes: 960 },
    { id: "student-mindset", name: "Student Mindset", query: "student motivation mindset reel", covered: true,
      posts: [own("Bad semester? Here's my reset list #student #motivation", 2, "carousel"), own("Small wins count too #student #mindset", 9, "carousel")],
      peers: ["kai.codes.late.demo"], bestLikes: 720 },
    { id: "ai-side-projects", name: "AI Side Projects", query: "ai side projects build in public reel", covered: false,
      posts: [], peers: ["lena.ships.demo", "kai.codes.late.demo", "nora.stats.demo"], bestLikes: 1900 },
    { id: "interview-prep", name: "Interview Prep", query: "tech interview prep reel", covered: false,
      posts: [], peers: ["aisha.learns.ai.demo", "marco.quant.demo", "sam.offer.season.demo"], bestLikes: 3100 },
    { id: "productivity-setup", name: "Productivity Setup", query: "student desk productivity setup reel", covered: false,
      posts: [], peers: ["theo.desk.setup.demo", "ivy.focus.demo"], bestLikes: 4200 },
  ];

  const peerList: { handle: string; name: string; followers: number; topicIds: string[]; posts: GapPost[] }[] = [
    { handle: "lena.ships.demo", name: "Lena (demo)", followers: 182_000, topicIds: ["coding-projects", "machine-learning-roadmaps", "ai-side-projects"], posts: posts.lena },
    { handle: "aisha.learns.ai.demo", name: "Aisha (demo)", followers: 264_000, topicIds: ["machine-learning-roadmaps", "ai-study-tools", "interview-prep"], posts: posts.aisha },
    { handle: "marco.quant.demo", name: "Marco (demo)", followers: 97_000, topicIds: ["quant-finance", "statistics-and-math", "interview-prep"], posts: posts.marco },
    { handle: "kai.codes.late.demo", name: "Kai (demo)", followers: 58_000, topicIds: ["coding-projects", "student-mindset", "ai-side-projects"], posts: posts.kai },
    { handle: "nora.stats.demo", name: "Nora (demo)", followers: 41_000, topicIds: ["statistics-and-math", "ai-side-projects"], posts: posts.nora },
    { handle: "theo.desk.setup.demo", name: "Theo (demo)", followers: 310_000, topicIds: ["productivity-setup"], posts: posts.theo },
    { handle: "sam.offer.season.demo", name: "Sam (demo)", followers: 76_000, topicIds: ["interview-prep"], posts: posts.sam },
    { handle: "ivy.focus.demo", name: "Ivy (demo)", followers: 33_000, topicIds: ["productivity-setup"], posts: posts.ivy },
  ];

  const ideas: GapIdea[] = [
    { id: "idea-interview-prep", topicId: "interview-prep", kind: "gap", title: "The 14-day tech interview plan I'd follow as a stats student",
      hook: "If I had a tech interview in two weeks, this is exactly what I'd do each day.",
      why: "3 similar creators post about interview prep, top reel 3.1K likes. You haven't covered it yet.",
      proof: [posts.aisha[0], posts.sam[0], posts.marco[1]], score: 86 },
    { id: "idea-ai-side-projects", topicId: "ai-side-projects", kind: "gap", title: "I built an AI study buddy in one weekend",
      hook: "I gave myself 48 hours to build an AI tool I'd actually use every day.",
      why: "3 similar creators post about AI side projects, top reel 1.9K likes. You haven't covered it yet.",
      proof: [posts.lena[0], posts.kai[0], posts.nora[1]], score: 81 },
    { id: "idea-productivity-setup", topicId: "productivity-setup", kind: "gap", title: "My lock-in desk setup for exam season",
      hook: "This desk has one rule, and it doubled how much I get done.",
      why: "2 similar creators post about productivity setup, top reel 4.2K likes. You haven't covered it yet.",
      proof: [posts.theo[0], posts.ivy[0], posts.theo[1]], score: 74 },
    { id: "idea-machine-learning-roadmaps", topicId: "machine-learning-roadmaps", kind: "double-down", title: "Machine learning plan, part 2: your first real project",
      hook: "You saved my ML plan, so here's the first project to build with it.",
      why: "2 similar creators also post about machine learning roadmaps, top reel 1.9K likes. It's already yours, so go one level deeper.",
      proof: [posts.lena[0], posts.aisha[1]], score: 66 },
    { id: "idea-statistics-and-math", topicId: "statistics-and-math", kind: "double-down", title: "3 statistics tricks that make you sound smart at dinner",
      hook: "One chart can settle every group-chat argument, if you read it right.",
      why: "2 similar creators also post about statistics and math, top reel 1.2K likes. It's already yours, so go one level deeper.",
      proof: [posts.marco[0], posts.nora[0]], score: 58 },
  ];

  return {
    id: randomUUID(),
    ownerId: user.id,
    handle,
    profile: {
      name: "Demo creator",
      bio: "Demo analysis with fictional creators: set KEENABLE_API_KEY to analyse a real Instagram profile.",
      followers: 128_400,
      postCount: 312,
    },
    topics,
    peers: peerList.map((entry) => ({ ...entry, url: profileUrl(entry.handle) })),
    ideas,
    createdAt: new Date().toISOString(),
    provider: "mock",
  };
}
