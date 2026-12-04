"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleAlert, CircleCheck, Info, LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import { api, message } from "@/components/api";
import { Meander } from "@/components/brand/ornaments";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AdminAnalytics, AnalyticsRange, MoneyByCurrency } from "@/lib/admin/analytics";
import type { CreemRevenue } from "@/lib/creem/revenue";

const ranges: { id: AnalyticsRange; label: string }[] = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "all", label: "All time" },
];

const number = new Intl.NumberFormat();
const percent = (value: number | null) => (value === null ? "–" : `${Math.round(value * 100)}%`);
const money = (minor: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: minor % 100 ? 2 : 0 }).format(minor / 100);
const moneyList = (amounts: MoneyByCurrency, fallback = "–") => {
  const entries = Object.entries(amounts).filter(([, amount]) => amount);
  return entries.length ? entries.map(([currency, amount]) => money(amount, currency)).join(" · ") : fallback;
};
const dateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const shortDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
function duration(seconds: number | null) {
  if (seconds === null) return "–";
  if (seconds < 90) return `${Math.round(seconds)} s`;
  return `${Math.round(seconds / 60)} min`;
}

/** Platform analytics for admins: videos made, how many succeeded, what people bought and where credits went. */
export function AdminAnalyticsView() {
  const [range, setRange] = useState<AnalyticsRange>("30d");
  const [data, setData] = useState<AdminAnalytics>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [creem, setCreem] = useState<CreemRevenue | "loading">("loading");

  const load = useCallback(async (next: AnalyticsRange) => {
    setLoading(true);
    setError("");
    // Creem is read on its own, so a slow or unreachable Creem never holds up the rest of the page.
    setCreem("loading");
    api<CreemRevenue>(`/api/admin/creem-revenue?range=${next}`).then(setCreem).catch((failure) =>
      setCreem({ available: false, reason: message(failure), gross: {}, tax: {}, refunded: {}, net: {}, payments: 0, refunds: 0, truncated: false, fetchedAt: "" }));
    try {
      setData(await api<AdminAnalytics>(`/api/admin/analytics?range=${next}`));
    } catch (failure) {
      setError(message(failure) === "Not found." ? "This page is for Atelier admins." : message(failure));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(range); }, [load, range]);

  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[clamp(2rem,4vw,2.75rem)] leading-[1.05] tracking-[-0.005em]">Admin analytics</h1>
          <p className="mt-2 text-[0.9375rem] text-muted-foreground">
            Videos made across Atelier, how many succeeded, what creators bought and where the credits went.
          </p>
          <Meander className="mt-5 w-24 opacity-60" />
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Time range" className="inline-flex rounded-lg bg-muted p-[3px]">
            {ranges.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={range === option.id}
                onClick={() => setRange(option.id)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm transition-colors",
                  range === option.id ? "bg-card font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <Button variant="outline" className="size-9 p-0" onClick={() => load(range)} disabled={loading} aria-label="Refresh">
            {loading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
          </Button>
        </div>
      </header>

      {error && <p role="alert" className="error">{error}</p>}
      {!data && loading && <p className="muted">Loading analytics…</p>}
      {data && <Report data={data} creem={creem} />}
    </div>
  );
}

function Report({ data, creem }: { data: AdminAnalytics; creem: CreemRevenue | "loading" }) {
  const { videos, revenue, users, credits, primaryCurrency } = data;
  const net: MoneyByCurrency = {};
  for (const [currency, gross] of Object.entries(revenue.gross)) net[currency] = gross - (revenue.refunded[currency] ?? 0);

  return (
    <>
      <section aria-label="Headline numbers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Videos made" value={number.format(videos.completed)} note={`${number.format(videos.started)} started · ${number.format(videos.revisions)} revisions`} />
        <Stat
          label="Successful edits"
          value={percent(videos.successRate)}
          note={`${number.format(videos.failed)} failed · ${number.format(videos.inProgress)} running`}
        />
        <Stat label="Revenue" value={moneyList(net, money(0, primaryCurrency))} note={`${number.format(revenue.orders)} orders · ${number.format(revenue.refunds)} refunded`} />
        <Stat label="Paying creators" value={number.format(users.paying)} note={`of ${number.format(users.active)} active`} />
        <Stat label="Creators" value={number.format(users.total)} note={`${number.format(users.joined)} joined in range`} />
        <Stat label="Credits spent" value={number.format(credits.spent)} note={`${number.format(credits.purchased)} bought`} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel" aria-labelledby="videos-chart-title">
          <div className="section-intro">
            <h2 id="videos-chart-title">Finished videos per day</h2>
            <p className="muted">Edits and revisions on the day they finished. Median time to a finished video: {duration(videos.medianSeconds)}.</p>
          </div>
          <DailyBars
            data={data.daily}
            series={[
              { key: "completed", label: "Completed", className: "bg-aurora" },
              { key: "failed", label: "Failed", className: "bg-destructive/80" },
            ]}
            format={(value) => number.format(value)}
          />
        </section>
        <section className="panel" aria-labelledby="revenue-chart-title">
          <div className="section-intro">
            <h2 id="revenue-chart-title">Revenue per day</h2>
            <p className="muted">Paid credit packs and style licenses in {primaryCurrency}, including tax and later refunds.</p>
          </div>
          <DailyBars
            data={data.daily}
            series={[{ key: "revenue", label: `Revenue (${primaryCurrency})`, className: "bg-cobalt" }]}
            format={(value) => money(value, primaryCurrency)}
          />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel" aria-labelledby="funnel-title">
          <div className="section-intro">
            <h2 id="funnel-title">Creator funnel</h2>
            <p className="muted">Of the creators who joined in this range, how far each one got.</p>
          </div>
          <Funnel steps={[
            { label: "Joined", value: data.funnel.joined },
            { label: "Started an edit", value: data.funnel.startedEdit },
            { label: "Got a finished video", value: data.funnel.completedEdit },
            { label: "Bought a credit pack", value: data.funnel.purchased },
          ]} />
        </section>
        <section className="panel" aria-labelledby="credits-title">
          <div className="section-intro">
            <h2 id="credits-title">Credits</h2>
            <p className="muted">Credit movements in this range. Outstanding is every balance now.</p>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
            <Definition label="Welcome credits" value={number.format(credits.welcome)} />
            <Definition label="Bought" value={number.format(credits.purchased)} />
            <Definition label="Spent" value={number.format(credits.spent)} />
            <Definition label="Returned for failed edits" value={number.format(credits.restored)} />
            <Definition label="Removed by refunds" value={number.format(credits.refunded)} />
            <Definition label="Outstanding" value={number.format(credits.outstanding)} />
          </dl>
        </section>
      </div>

      <CreemComparison creem={creem} recorded={net} recordedOrders={revenue.orders} />

      <section className="panel" aria-labelledby="sales-title">
        <div className="section-intro">
          <h2 id="sales-title">What people bought</h2>
          <p className="muted">
            {number.format(revenue.orders)} paid orders{revenue.styleLicenses ? `, ${number.format(revenue.styleLicenses)} of them style licenses` : ""}.
            {" "}Checkout conversion {percent(revenue.checkoutConversion)} ({number.format(revenue.abandonedCheckouts)} checkouts left unpaid).
            {" "}Tax collected {moneyList(revenue.tax, "none")}.
          </p>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th scope="col">Credit pack</th><th scope="col" className="num">Orders</th><th scope="col" className="num">Credits sold</th><th scope="col" className="num">Revenue</th></tr>
            </thead>
            <tbody>
              {revenue.packs.map((pack) => (
                <tr key={pack.id}>
                  <th scope="row">{pack.name}</th>
                  <td data-label="Orders" className="num">{number.format(pack.orders)}</td>
                  <td data-label="Credits sold" className="num">{number.format(pack.credits)}</td>
                  <td data-label="Revenue" className="num admin-amount">{moneyList(pack.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" aria-labelledby="creators-title">
        <div className="section-intro">
          <h2 id="creators-title">Top creators</h2>
          <p className="muted">Most finished videos in this range.</p>
        </div>
        {data.topCreators.length === 0 ? <p className="muted text-sm">No creator activity in this range yet.</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Creator</th><th scope="col" className="num">Videos</th><th scope="col" className="num">Failed</th>
                  <th scope="col" className="num">Credits spent</th><th scope="col" className="num">Paid</th><th scope="col" className="num">Balance</th>
                </tr>
              </thead>
              <tbody>
                {data.topCreators.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">
                      <span className="block">{row.name}</span>
                      {row.email && row.email !== row.name && <span className="block text-xs font-normal text-muted-foreground">{row.email}</span>}
                    </th>
                    <td data-label="Videos" className="num">{number.format(row.completed)}</td>
                    <td data-label="Failed" className="num">{number.format(row.failed)}</td>
                    <td data-label="Credits spent" className="num">{number.format(row.creditsSpent)}</td>
                    <td data-label="Paid" className="num admin-amount">{moneyList(row.paid)}</td>
                    <td data-label="Balance" className="num">{number.format(row.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="panel" aria-labelledby="recent-jobs-title">
          <div className="section-intro"><h2 id="recent-jobs-title">Latest edits</h2></div>
          {data.recentJobs.length === 0 ? <p className="muted text-sm">No edits in this range yet.</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th scope="col">Project</th><th scope="col">Creator</th><th scope="col">Status</th><th scope="col" className="num">Started</th></tr></thead>
                <tbody>
                  {data.recentJobs.map((job) => (
                    <tr key={job.id}>
                      <th scope="row">{job.project}{job.revision && <span className="ml-1.5 text-xs font-normal text-muted-foreground">revision</span>}</th>
                      <td data-label="Creator">{job.creator}</td>
                      <td data-label="Status"><JobStatus status={job.status} /></td>
                      <td data-label="Started" className="num">{dateTime(job.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="panel" aria-labelledby="recent-orders-title">
          <div className="section-intro"><h2 id="recent-orders-title">Latest checkouts</h2></div>
          {data.recentOrders.length === 0 ? <p className="muted text-sm">No checkouts in this range yet.</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th scope="col">Item</th><th scope="col">Creator</th><th scope="col">Status</th><th scope="col" className="num">Amount</th><th scope="col" className="num">Opened</th></tr></thead>
                <tbody>
                  {data.recentOrders.map((order) => (
                    <tr key={order.requestId}>
                      <th scope="row">{order.item}</th>
                      <td data-label="Creator">{order.creator}</td>
                      <td data-label="Status" className="capitalize">{order.status}</td>
                      <td data-label="Amount" className="num">{order.amount !== undefined && order.currency ? money(order.amount, order.currency) : "–"}</td>
                      <td data-label="Opened" className="num">{dateTime(order.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <p className="text-xs text-muted-foreground">Updated {dateTime(data.generatedAt)}. Demo-mode packs are counted as credits bought but carry no revenue.</p>
    </>
  );
}

/** Creem's own revenue next to what the app recorded, so a payment the app missed shows as a difference. */
function CreemComparison({ creem, recorded, recordedOrders }: { creem: CreemRevenue | "loading"; recorded: MoneyByCurrency; recordedOrders: number }) {
  const currencies = creem === "loading" || !creem.available ? [] : [...new Set([...Object.keys(creem.net), ...Object.keys(recorded)])].sort();
  const differences = currencies
    .map((currency) => ({ currency, creem: creem !== "loading" ? creem.net[currency] ?? 0 : 0, app: recorded[currency] ?? 0 }))
    .filter((row) => row.creem !== row.app);

  return (
    <section className="panel" aria-labelledby="creem-title">
      <div className="section-intro">
        <h2 id="creem-title">Revenue in Creem</h2>
        <p className="muted">
          Read live from Creem&apos;s transactions for the same range, next to what Atelier recorded from its own checkouts. Both after refunds, tax included.
        </p>
      </div>
      {creem === "loading" ? <p className="muted text-sm">Reading Creem…</p> : !creem.available ? (
        <p className="flex items-start gap-2 text-sm text-muted-foreground"><Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{creem.reason}</p>
      ) : (
        <div className="grid gap-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            <Definition label={`Creem (${creem.mode === "live" ? "live" : "test mode"})`} value={moneyList(creem.net, "€0")} />
            <Definition label="Atelier recorded" value={moneyList(recorded, "€0")} />
            <Definition label="Creem payments" value={`${number.format(creem.payments)} · ${number.format(creem.refunds)} refunded`} />
            <Definition label="Atelier orders" value={number.format(recordedOrders)} />
          </dl>
          {differences.length === 0 ? (
            <p className="flex items-center gap-1.5 text-sm text-aurora"><CircleCheck size={16} aria-hidden="true" />Creem and Atelier agree.</p>
          ) : (
            <div role="status" className="flex items-start gap-2 rounded-[var(--radius)] border border-lamp/40 bg-lamp/10 px-3 py-2.5 text-sm">
              <TriangleAlert size={16} className="mt-0.5 shrink-0 text-ochre" aria-hidden="true" />
              <div>
                <p>
                  {differences.map((row) => `${row.creem > row.app ? "Creem has" : "Atelier has"} ${money(Math.abs(row.creem - row.app), row.currency)} more`).join(" · ")}.
                </p>
                <p className="mt-1 text-muted-foreground">
                  More in Creem usually means a payment Atelier never confirmed (no webhook and no read-back), or a sale of another product in the same Creem store.
                  More in Atelier usually means a refund made only in the Creem dashboard.
                </p>
              </div>
            </div>
          )}
          {creem.truncated && <p className="text-xs text-muted-foreground">Creem had more transactions than one read covers; its totals here undercount. Pick a shorter range.</p>}
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-[var(--radius)] border border-border bg-card px-4 py-3.5 shadow-[var(--shadow-card)]">
      <p className="text-[0.8125rem] text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-[1.75rem] leading-tight tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

function Definition({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-display text-xl tabular-nums">{value}</dd>
    </div>
  );
}

function JobStatus({ status }: { status: string }) {
  if (status === "completed") return <span className="inline-flex items-center gap-1 text-aurora"><CircleCheck size={14} aria-hidden="true" />Completed</span>;
  if (status === "failed") return <span className="inline-flex items-center gap-1 text-destructive"><CircleAlert size={14} aria-hidden="true" />Failed</span>;
  return <span className="inline-flex items-center gap-1 capitalize text-cobalt"><LoaderCircle size={14} aria-hidden="true" />{status}</span>;
}

function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const top = steps[0]?.value || 0;
  return (
    <ol className="grid gap-3">
      {steps.map((step) => {
        const share = top ? step.value / top : 0;
        return (
          <li key={step.label} className="grid gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span>{step.label}</span>
              <span className="tabular-nums text-muted-foreground"><span className="font-medium text-foreground">{number.format(step.value)}</span> · {top ? percent(share) : "–"}</span>
            </div>
            <div className="h-2 rounded-full bg-muted">
              <div className="h-2 rounded-full bg-gilt" style={{ width: `${Math.max(share * 100, step.value ? 2 : 0)}%` }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

type SeriesKey = "completed" | "failed" | "revenue";

/** Stacked daily bars with a hover tooltip, a legend for more than one series, and a table view. */
function DailyBars({ data, series, format }: {
  data: AdminAnalytics["daily"];
  series: { key: SeriesKey; label: string; className: string }[];
  format: (value: number) => string;
}) {
  const [hover, setHover] = useState<number>();
  const total = (day: AdminAnalytics["daily"][number]) => series.reduce((sum, item) => sum + day[item.key], 0);
  const max = Math.max(1, ...data.map(total));
  const empty = data.every((day) => total(day) === 0);
  const active = hover === undefined ? undefined : data[hover];
  // Six evenly spaced date labels, always including the first and the last day.
  const labelCount = Math.min(6, data.length);
  const labelIndexes = [...new Set(Array.from({ length: labelCount }, (_, i) => Math.round((i * (data.length - 1)) / Math.max(labelCount - 1, 1))))];
  // Keep the tooltip inside the chart: anchor it left near the start, right near the end.
  const tooltipAnchor = hover === undefined ? "" : hover < data.length / 4 ? "translate-x-0" : hover > (data.length * 3) / 4 ? "-translate-x-full" : "-translate-x-1/2";

  return (
    <div className="grid gap-2">
      {series.length > 1 && (
        <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-label="Legend">
          {series.map((item) => (
            <li key={item.key} className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-[3px]", item.className)} aria-hidden="true" />{item.label}</li>
          ))}
        </ul>
      )}
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-0 flex h-36 flex-col justify-between" aria-hidden="true">
          <div className="flex items-start gap-2"><span className="text-[0.6875rem] tabular-nums text-muted-foreground">{empty ? "" : format(max)}</span><span className="mt-1.5 flex-1 border-t border-dashed border-border" /></div>
          <div className="border-t border-border" />
        </div>
        <div className="flex h-36 items-end gap-[2px] pt-5" onMouseLeave={() => setHover(undefined)} role="img" aria-label={empty ? "No activity in this range" : "Daily bar chart; see the table below for values"}>
          {data.map((day, index) => (
            <div
              key={day.date}
              className="flex h-full min-w-0 flex-1 flex-col justify-end"
              onMouseEnter={() => setHover(index)}
            >
              <div className={cn("flex flex-col-reverse gap-[2px] transition-opacity", hover !== undefined && hover !== index && "opacity-50")}>
                {series.map((item) => day[item.key] > 0 && (
                  <div
                    key={item.key}
                    className={cn("w-full first:rounded-b-[2px] last:rounded-t-[4px]", item.className)}
                    style={{ height: `${Math.max((day[item.key] / max) * 112, 2)}px` }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        {empty && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Nothing in this range yet.</p>}
        {active && (
          <div
            className={cn("pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs shadow-[var(--shadow-raised)]", tooltipAnchor)}
            style={{ left: `${((hover! + 0.5) / data.length) * 100}%` }}
          >
            <p className="font-medium">{shortDate(active.date)}</p>
            {series.map((item) => (
              <p key={item.key} className="flex items-center gap-1.5 tabular-nums text-muted-foreground">
                <span className={cn("size-2 rounded-[2px]", item.className)} aria-hidden="true" />{item.label}: <span className="text-foreground">{format(active[item.key])}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="flex justify-between text-[0.6875rem] text-muted-foreground" aria-hidden="true">
        {labelIndexes.map((index) => <span key={data[index].date}>{shortDate(data[index].date)}</span>)}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Show as table</summary>
        <div className="admin-table-wrap mt-2 max-h-64 overflow-y-auto">
          <table className="admin-table">
            <thead><tr><th scope="col">Day</th>{series.map((item) => <th key={item.key} scope="col" className="num">{item.label}</th>)}</tr></thead>
            <tbody>
              {[...data].reverse().map((day) => (
                <tr key={day.date}>
                  <th scope="row">{shortDate(day.date)}</th>
                  {series.map((item) => <td key={item.key} data-label={item.label} className="num">{format(day[item.key])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
