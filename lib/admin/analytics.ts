import { creditPacks } from "@/lib/creem/catalog";
import type { AdminSnapshot } from "@/lib/projects/store";

/*
 * Admin analytics: platform-wide numbers worked out from one store snapshot. Pure, so it runs the same
 * on the memory demo and on Firestore. Money is in minor units (cents) per currency, never summed across
 * currencies.
 */

export const analyticsRanges = ["7d", "30d", "90d", "all"] as const;
export type AnalyticsRange = typeof analyticsRanges[number];

const rangeDays: Record<AnalyticsRange, number | null> = { "7d": 7, "30d": 30, "90d": 90, all: null };
/** The daily chart never runs longer than this, even for "all". */
const maxSeriesDays = 365;
const dayMs = 86_400_000;

/** Minor units keyed by currency code, e.g. { EUR: 2500 }. */
export type MoneyByCurrency = Record<string, number>;

export interface AdminAnalytics {
  range: AnalyticsRange;
  /** Start of the range (ISO), or null for all time. */
  from: string | null;
  generatedAt: string;
  /** The currency most revenue came in, used for the daily chart. */
  primaryCurrency: string;
  users: { total: number; joined: number; active: number; paying: number };
  videos: {
    /** Jobs started in the range: first edits plus revisions. */
    started: number;
    completed: number;
    failed: number;
    inProgress: number;
    /** completed / (completed + failed); null before any job has finished. */
    successRate: number | null;
    firstEdits: number;
    revisions: number;
    /** Median seconds from start to finished video, completed jobs only. */
    medianSeconds: number | null;
  };
  revenue: {
    gross: MoneyByCurrency;
    tax: MoneyByCurrency;
    refunded: MoneyByCurrency;
    /** Paid orders (credit packs and style licenses), refunded ones included. */
    orders: number;
    refunds: number;
    styleLicenses: number;
    /** Checkouts opened and never paid. */
    abandonedCheckouts: number;
    /** Paid orders / checkouts opened; null with no checkouts. */
    checkoutConversion: number | null;
    packs: { id: string; name: string; orders: number; credits: number; revenue: MoneyByCurrency }[];
  };
  credits: {
    welcome: number;
    purchased: number;
    /** Spent on edits, revisions, analyses and suggestions, net of credits returned for failed jobs. */
    spent: number;
    restored: number;
    refunded: number;
    /** Sum of every account's balance now (all time, not the range). */
    outstanding: number;
  };
  /** Of the accounts that joined in the range: how far each got. */
  funnel: { joined: number; startedEdit: number; completedEdit: number; purchased: number };
  daily: { date: string; joined: number; completed: number; failed: number; revenue: number }[];
  topCreators: {
    id: string; name: string; email?: string; completed: number; failed: number; creditsSpent: number;
    paid: MoneyByCurrency; balance: number; joinedAt?: string;
  }[];
  recentJobs: { id: string; createdAt: string; creator: string; project: string; status: string; revision: boolean; credits: number }[];
  recentOrders: { requestId: string; createdAt: string; creator: string; item: string; status: string; amount?: number; currency?: string }[];
}

const add = (into: MoneyByCurrency, currency: string | undefined, amount: number | undefined) => {
  if (!amount) return;
  const code = (currency || "EUR").toUpperCase();
  into[code] = (into[code] ?? 0) + amount;
};

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const dayKey = (iso: string) => iso.slice(0, 10);
const isPaid = (status: string) => status === "paid" || status === "refunded";

/** Start of a range as an ISO time, or null for all time. Shared with the Creem revenue read, so both cover the same days. */
export function rangeStart(range: AnalyticsRange, now = new Date()) {
  const days = rangeDays[range];
  return days === null ? null : new Date(now.getTime() - days * dayMs).toISOString();
}

export function buildAnalytics(snapshot: AdminSnapshot, range: AnalyticsRange, now = new Date()): AdminAnalytics {
  const days = rangeDays[range];
  const from = rangeStart(range, now);
  const inRange = (iso?: string) => !!iso && (from === null || iso >= from);

  const names = new Map(snapshot.users.map((user) => [user.id, user.displayName]));
  const projectTitles = new Map(snapshot.projects.map((project) => [project.id, project.title]));
  const creator = (id: string) => names.get(id) ?? id;

  const jobs = snapshot.jobs.filter((job) => inRange(job.createdAt));
  const ledger = snapshot.ledger.filter((entry) => inRange(entry.createdAt));
  const checkouts = snapshot.checkouts.filter((checkout) => inRange(checkout.createdAt));
  const paidCheckouts = checkouts.filter((checkout) => isPaid(checkout.status));

  // ---------------------------------------------------------------- videos
  const completed = jobs.filter((job) => job.status === "completed");
  const failed = jobs.filter((job) => job.status === "failed");
  const finished = completed.length + failed.length;
  const videos: AdminAnalytics["videos"] = {
    started: jobs.length,
    completed: completed.length,
    failed: failed.length,
    inProgress: jobs.length - finished,
    successRate: finished ? completed.length / finished : null,
    firstEdits: jobs.filter((job) => !job.revisionOf).length,
    revisions: jobs.filter((job) => job.revisionOf).length,
    medianSeconds: median(completed
      .map((job) => (Date.parse(job.updatedAt) - Date.parse(job.createdAt)) / 1000)
      .filter((seconds) => Number.isFinite(seconds) && seconds >= 0)),
  };

  // ---------------------------------------------------------------- revenue
  const revenue: AdminAnalytics["revenue"] = {
    gross: {}, tax: {}, refunded: {}, orders: paidCheckouts.length,
    refunds: paidCheckouts.filter((checkout) => checkout.status === "refunded").length,
    styleLicenses: paidCheckouts.filter((checkout) => checkout.kind === "style").length,
    abandonedCheckouts: checkouts.filter((checkout) => checkout.status === "pending").length,
    checkoutConversion: checkouts.length ? paidCheckouts.length / checkouts.length : null,
    packs: creditPacks.map((pack) => ({ id: pack.id, name: pack.name, orders: 0, credits: 0, revenue: {} })),
  };
  for (const checkout of paidCheckouts) {
    add(revenue.gross, checkout.currency, checkout.amountPaid);
    add(revenue.tax, checkout.currency, checkout.taxAmount);
    if (checkout.status === "refunded") add(revenue.refunded, checkout.currency, checkout.amountPaid);
    const pack = checkout.kind === "credits" ? revenue.packs.find((candidate) => candidate.id === checkout.packId) : undefined;
    if (pack) {
      pack.orders += 1;
      pack.credits += checkout.credits;
      add(pack.revenue, checkout.currency, checkout.amountPaid);
    }
  }
  const primaryCurrency = Object.entries(revenue.gross).sort((a, b) => b[1] - a[1])[0]?.[0]
    ?? snapshot.checkouts.find((checkout) => checkout.currency)?.currency?.toUpperCase() ?? "EUR";

  // ---------------------------------------------------------------- credits
  const sum = (kind: string) => ledger.filter((entry) => entry.kind === kind).reduce((total, entry) => total + entry.credits, 0);
  const restored = sum("restore");
  const credits: AdminAnalytics["credits"] = {
    welcome: sum("welcome"),
    purchased: sum("purchase"),
    spent: -sum("edit") - restored,
    restored,
    refunded: -sum("refund"),
    outstanding: snapshot.users.reduce((total, user) => total + user.credits, 0),
  };

  // ---------------------------------------------------------------- users and funnel
  // Demo-mode packs are granted without a checkout, so a purchase ledger entry also marks a buyer.
  const buyersEver = new Set([
    ...snapshot.checkouts.filter((checkout) => isPaid(checkout.status)).map((checkout) => checkout.userId),
    ...snapshot.ledger.filter((entry) => entry.kind === "purchase").map((entry) => entry.userId),
  ]);
  const joined = snapshot.users.filter((user) => inRange(user.createdAt) || (from === null && !user.createdAt));
  const startedEver = new Set(snapshot.jobs.map((job) => job.ownerId));
  const completedEver = new Set(snapshot.jobs.filter((job) => job.status === "completed").map((job) => job.ownerId));
  const users: AdminAnalytics["users"] = {
    total: snapshot.users.length,
    joined: joined.length,
    active: new Set(jobs.map((job) => job.ownerId)).size,
    paying: new Set([
      ...paidCheckouts.map((checkout) => checkout.userId),
      ...ledger.filter((entry) => entry.kind === "purchase").map((entry) => entry.userId),
    ]).size,
  };
  const funnel = {
    joined: joined.length,
    startedEdit: joined.filter((user) => startedEver.has(user.id)).length,
    completedEdit: joined.filter((user) => completedEver.has(user.id)).length,
    purchased: joined.filter((user) => buyersEver.has(user.id)).length,
  };

  // ---------------------------------------------------------------- daily series
  const earliest = [...snapshot.users.map((user) => user.createdAt), ...snapshot.jobs.map((job) => job.createdAt)]
    .filter((iso): iso is string => !!iso && iso > "2000").sort()[0];
  const spanDays = days ?? (earliest ? Math.ceil((now.getTime() - Date.parse(earliest)) / dayMs) + 1 : 30);
  const seriesDays = Math.min(Math.max(spanDays, 7), maxSeriesDays);
  const daily = new Map<string, AdminAnalytics["daily"][number]>();
  for (let offset = seriesDays - 1; offset >= 0; offset -= 1) {
    const date = dayKey(new Date(now.getTime() - offset * dayMs).toISOString());
    daily.set(date, { date, joined: 0, completed: 0, failed: 0, revenue: 0 });
  }
  for (const user of snapshot.users) if (user.createdAt) { const day = daily.get(dayKey(user.createdAt)); if (day) day.joined += 1; }
  for (const job of snapshot.jobs) {
    // A job counts on the day it finished.
    const day = daily.get(dayKey(job.updatedAt));
    if (day && job.status === "completed") day.completed += 1;
    if (day && job.status === "failed") day.failed += 1;
  }
  for (const checkout of snapshot.checkouts) {
    if (!isPaid(checkout.status) || (checkout.currency || "EUR").toUpperCase() !== primaryCurrency) continue;
    const day = daily.get(dayKey(checkout.createdAt));
    if (day) day.revenue += checkout.amountPaid ?? 0;
  }

  // ---------------------------------------------------------------- creators
  const topCreators = snapshot.users.map((user) => {
    const own = jobs.filter((job) => job.ownerId === user.id);
    const ownLedger = ledger.filter((entry) => entry.userId === user.id);
    const paid: MoneyByCurrency = {};
    for (const checkout of paidCheckouts) if (checkout.userId === user.id) add(paid, checkout.currency, checkout.amountPaid);
    return {
      id: user.id, name: user.displayName, email: user.email, joinedAt: user.createdAt, balance: user.credits, paid,
      completed: own.filter((job) => job.status === "completed").length,
      failed: own.filter((job) => job.status === "failed").length,
      creditsSpent: -ownLedger.filter((entry) => entry.kind === "edit" || entry.kind === "restore").reduce((total, entry) => total + entry.credits, 0),
    };
  })
    .filter((row) => row.completed || row.failed || row.creditsSpent || Object.keys(row.paid).length)
    .sort((a, b) => b.completed - a.completed || b.creditsSpent - a.creditsSpent)
    .slice(0, 10);

  const recentJobs = [...jobs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12).map((job) => ({
    id: job.id, createdAt: job.createdAt, creator: creator(job.ownerId), project: projectTitles.get(job.projectId) ?? "Deleted project",
    status: job.status, revision: !!job.revisionOf, credits: job.credits,
  }));
  const packNames = new Map<string, string>(creditPacks.map((pack) => [pack.id, pack.name]));
  const recentOrders = [...checkouts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12).map((checkout) => ({
    requestId: checkout.requestId, createdAt: checkout.createdAt, creator: creator(checkout.userId), status: checkout.status,
    item: checkout.kind === "style" ? "Style license" : packNames.get(checkout.packId ?? "") ?? "Credit pack",
    amount: checkout.amountPaid, currency: checkout.currency?.toUpperCase(),
  }));

  return {
    range, from, generatedAt: now.toISOString(), primaryCurrency, users, videos, revenue, credits, funnel,
    daily: [...daily.values()], topCreators, recentJobs, recentOrders,
  };
}
