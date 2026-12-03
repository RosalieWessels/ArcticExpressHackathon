"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Clapperboard, ExternalLink, Link2, Search, X } from "lucide-react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import { savePrefill } from "@/components/studio/prefill";
import type { GapAnalysis, GapIdea, GapPost, ResearchContext } from "@/types";
import { GapGraph, peerKey, topicLinks, type GraphFocus } from "./gap-graph";
import { displayHandle, engagement, formatCount, formatWhole, initials, shortDate, truncate } from "./format";

const exampleHandle = "chrispathway";

/** What the server is doing, roughly, while the analysis runs. Advances on a timer; the last step waits for the result. */
const stages = [
  { at: 0, label: (handle: string) => `Reading @${handle}'s profile` },
  { at: 5, label: () => "Finding their topics" },
  { at: 13, label: () => "Searching Instagram for similar creators" },
  { at: 26, label: () => "Mapping what they post that you don't" },
  { at: 40, label: () => "Writing your next reels" },
];

/** 1 → "I", 14 → "XIV": idea ranks set like the numerals on the homepage. */
function roman(value: number) {
  const numerals: [number, string][] = [[100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let rest = Math.max(1, Math.floor(value));
  let out = "";
  for (const [amount, numeral] of numerals) {
    while (rest >= amount) { out += numeral; rest -= amount; }
  }
  return out;
}

function Avatar({ analysis, failed, onError, size }: { analysis: GapAnalysis; failed: boolean; onError: () => void; size: number }) {
  const name = analysis.profile.name || analysis.handle;
  return (
    <span className="gaps-avatar" style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {analysis.profile.image && !failed
        // Instagram CDN links expire; fall back to initials when the image fails.
        ? <img src={analysis.profile.image} alt="" referrerPolicy="no-referrer" onError={onError} />
        : <span aria-hidden="true">{initials(name)}</span>}
    </span>
  );
}

function Loading({ handle }: { handle: string }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, []);
  const current = stages.reduce((last, stage, index) => (elapsed >= stage.at ? index : last), 0);
  const clock = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;

  return (
    <section className="gaps-loading" aria-labelledby="gaps-loading-title">
      <div className="gaps-plate gaps-loading-plate" aria-hidden="true">
        <svg viewBox="0 0 400 400" className="gaps-scan">
          <circle cx="200" cy="200" r="78" className="gaps-scan-orbit" />
          <circle cx="200" cy="200" r="150" className="gaps-scan-orbit" />
          <g className="gaps-scan-spin">
            <circle cx="278" cy="200" r="7" className="gaps-scan-node" />
            <circle cx="161" cy="132" r="5" className="gaps-scan-node" />
          </g>
          <g className="gaps-scan-spin gaps-scan-spin-slow">
            <circle cx="50" cy="200" r="4" className="gaps-scan-peer" />
            <circle cx="275" cy="70" r="4" className="gaps-scan-peer" />
            <circle cx="306" cy="306" r="4" className="gaps-scan-peer" />
            <circle cx="125" cy="330" r="7" className="gaps-scan-gap" />
          </g>
          <circle cx="200" cy="200" r="34" className="gaps-scan-center" />
          <text x="200" y="208" textAnchor="middle" className="gaps-scan-initials">{initials(handle)}</text>
        </svg>
      </div>
      <div className="gaps-card gaps-loading-body">
        <h2 id="gaps-loading-title" className="font-display">Mapping @{handle}</h2>
        <p className="muted">This takes up to a minute. You can keep this tab open and come back.</p>
        <ol className="gaps-stages" aria-live="polite">
          {stages.map((stage, index) => {
            const state = index < current ? "done" : index === current ? "active" : "waiting";
            return (
              <li key={index} className={`gaps-stage gaps-stage-${state}`} aria-current={state === "active" ? "step" : undefined}>
                <span className="gaps-stage-mark" aria-hidden="true">{state === "done" ? <Check size={14} /> : null}</span>
                <span>{stage.label(handle)}</span>
                {state === "done" && <span className="sr-only"> (done)</span>}
              </li>
            );
          })}
        </ol>
        <p className="gaps-clock" aria-hidden="true">{clock}</p>
      </div>
    </section>
  );
}

function ProofPost({ post }: { post: GapPost }) {
  const stats = engagement(post.likes, post.comments);
  return (
    <li className="gaps-proof">
      <a href={post.url} target="_blank" rel="noopener noreferrer">
        <span className="gaps-proof-author">@{post.author}<ExternalLink size={12} aria-hidden="true" className="inline-icon" /></span>
        {post.caption && <span className="gaps-proof-caption">{truncate(post.caption, 90)}</span>}
        {stats && <span className="gaps-proof-stats">{stats}</span>}
        <span className="sr-only"> (opens Instagram in a new tab)</span>
      </a>
    </li>
  );
}

function IdeaCard({ idea, rank, topicName, pending, error, onMakeVideo }: {
  idea: GapIdea;
  rank: number;
  topicName?: string;
  pending: boolean;
  error?: string;
  onMakeVideo: () => void;
}) {
  const score = Math.max(0, Math.min(100, Math.round(idea.score)));
  return (
    <li className={`gaps-card gaps-idea gaps-idea-${idea.kind}`}>
      <div className="gaps-idea-head">
        <span className="gaps-idea-rank font-display" role="img" aria-label={`Rank ${rank}`}>{roman(rank)}</span>
        <span className={`gaps-kind gaps-kind-${idea.kind}`}>{idea.kind === "gap" ? "Gap" : "Double down"}</span>
        {topicName && <span className="gaps-idea-topic">{topicName}</span>}
        <span className="gaps-score" role="img" aria-label={`Score ${score} out of 100`}>
          <span className="gaps-score-bar"><span style={{ width: `${score}%` }} /></span>
          <span className="gaps-score-value" aria-hidden="true">{score}</span>
        </span>
      </div>
      <h3 className="font-display">{idea.title}</h3>
      {idea.hook && <blockquote className="gaps-hook">&ldquo;{idea.hook}&rdquo;</blockquote>}
      {idea.why && <p className="gaps-why">{idea.why}</p>}
      {idea.proof.length > 0 && (
        <div className="gaps-proof-wrap">
          <h4>Proof from similar creators</h4>
          <ul className="gaps-proof-list">{idea.proof.slice(0, 3).map((post) => <ProofPost key={post.url} post={post} />)}</ul>
        </div>
      )}
      <div className="gaps-idea-actions">
        <Button type="button" disabled={pending} aria-busy={pending} onClick={onMakeVideo}>
          <Clapperboard size={16} aria-hidden="true" />{pending ? "Creating project…" : "Make a video"}
          <span className="sr-only"> about {idea.title}</span>
        </Button>
      </div>
      {error && <p role="alert" className="error gaps-idea-error">{error}</p>}
    </li>
  );
}

function Result({ analysis }: { analysis: GapAnalysis }) {
  const router = useRouter();
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [focus, setFocus] = useState<GraphFocus | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [makingId, setMakingId] = useState("");
  const [makeError, setMakeError] = useState<{ id: string; text: string }>();
  const [copied, setCopied] = useState(false);

  const links = useMemo(() => topicLinks(analysis), [analysis]);
  const topicById = useMemo(() => new Map(analysis.topics.map((topic) => [topic.id, topic])), [analysis]);
  const ranked = useMemo(() => [...analysis.ideas].sort((a, b) => b.score - a.score), [analysis]);
  const shown = selectedTopicId ? ranked.filter((idea) => idea.topicId === selectedTopicId) : ranked;
  const selectedTopic = selectedTopicId ? topicById.get(selectedTopicId) : undefined;
  const gapCount = analysis.topics.filter((topic) => !topic.covered).length;
  const coveredCount = analysis.topics.length - gapCount;
  const { profile } = analysis;

  const highlightedPeers = new Set<string>();
  if (focus?.kind === "topic" || (!focus && selectedTopicId)) {
    const id = focus?.kind === "topic" ? focus.id : selectedTopicId!;
    for (const handle of links.get(id) ?? []) highlightedPeers.add(handle);
  } else if (focus?.kind === "peer") {
    highlightedPeers.add(peerKey(focus.handle));
  }
  const peers = [...analysis.peers].sort((a, b) => {
    const degree = (handle: string) => [...links.values()].filter((set) => set.has(peerKey(handle))).length;
    return degree(b.handle) - degree(a.handle);
  });

  function toggleTopic(id: string) {
    setSelectedTopicId((current) => (current === id ? null : id));
  }

  async function makeVideo(idea: GapIdea) {
    setMakingId(idea.id);
    setMakeError(undefined);
    try {
      const created = await api<{ project: { id: string }; researchContext: ResearchContext; starterPrompt: string }>(
        `/api/gaps/${encodeURIComponent(analysis.id)}/ideas/${encodeURIComponent(idea.id)}/project`, { method: "POST" });
      // The studio opens with the idea's brief and the proof reels as research, like a project from Ideas.
      savePrefill(created.project.id, { prompt: created.starterPrompt, researchContext: created.researchContext });
      router.push(`/projects/${created.project.id}`);
    } catch (failure) {
      setMakeError({ id: idea.id, text: message(failure) });
      setMakingId("");
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/gaps?id=${encodeURIComponent(analysis.id)}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const peerTopics = (handle: string) => analysis.topics.filter((topic) => links.get(topic.id)?.has(peerKey(handle)));
  const bestLikes = (posts: GapPost[]) => posts.reduce<number | undefined>(
    (best, post) => (post.likes !== undefined && (best === undefined || post.likes > best) ? post.likes : best), undefined);

  return (
    <div className="gaps-result">
      <header className="gaps-profile">
        <Avatar analysis={analysis} failed={avatarFailed} onError={() => setAvatarFailed(true)} size={76} />
        <div className="gaps-profile-body">
          <h2 className="font-display">{profile.name || `@${analysis.handle}`}</h2>
          <p className="gaps-profile-meta">
            <a href={`https://www.instagram.com/${analysis.handle}/`} target="_blank" rel="noopener noreferrer">
              @{analysis.handle}<span className="sr-only"> on Instagram (opens in a new tab)</span>
            </a>
            {profile.followers !== undefined && <span><strong>{formatCount(profile.followers)}</strong> followers</span>}
            {profile.postCount !== undefined && <span><strong>{formatWhole(profile.postCount)}</strong> posts</span>}
            <span>Analyzed {shortDate(analysis.createdAt)}</span>
          </p>
          {profile.bio && <p className="gaps-bio">{truncate(profile.bio, 180)}</p>}
        </div>
        <div className="gaps-profile-actions">
          <Button type="button" variant="outline" onClick={() => void copyLink()}>
            {copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
            {copied ? "Link copied" : "Copy link"}
          </Button>
          {analysis.provider === "mock" && <span className="trend-badge" title="Sample data: no Keenable key is set">Demo data — set KEENABLE_API_KEY</span>}
        </div>
      </header>

      <div className="gaps-map">
        <section className="gaps-plate gaps-graph-panel" aria-labelledby="gaps-graph-title">
          <div className="gaps-graph-head">
            <h2 id="gaps-graph-title" className="font-display">Your topic map</h2>
            <p>
              You post about {coveredCount} topic{coveredCount === 1 ? "" : "s"}.{" "}
              {analysis.peers.length > 0
                ? <>{analysis.peers.length} similar creator{analysis.peers.length === 1 ? "" : "s"} also cover{" "}
                  <strong className="gaps-gold-text">{gapCount} you don&apos;t</strong>.</>
                : "We found no similar creators yet."}
            </p>
          </div>
          {analysis.topics.length > 0
            ? <GapGraph analysis={analysis} focus={focus} selectedTopicId={selectedTopicId} avatarFailed={avatarFailed}
              onFocusChange={setFocus} onSelectTopic={toggleTopic} onAvatarError={() => setAvatarFailed(true)} />
            : <p className="gaps-empty">No topics found for this profile. Try a creator with more public reels.</p>}
          <ul className="gaps-legend" aria-label="Legend">
            <li><span className="gaps-swatch gaps-swatch-covered" aria-hidden="true" />Your topics</li>
            <li><span className="gaps-swatch gaps-swatch-gap" aria-hidden="true" />Gaps</li>
            <li><span className="gaps-swatch gaps-swatch-peer" aria-hidden="true" />Similar creators</li>
          </ul>
          <p className="gaps-graph-hint">Hover a topic to see who posts it. Select it to filter your ideas.</p>
        </section>

        {/* The graph's labels get small on phones; this list does the same job there. */}
        <div className="gaps-topic-list" role="group" aria-label="Filter ideas by topic">
          {analysis.topics.map((topic) => (
            <button key={topic.id} type="button" aria-pressed={selectedTopicId === topic.id}
              className={`gaps-topic-chip${topic.covered ? "" : " gaps-topic-chip-gap"}`} onClick={() => toggleTopic(topic.id)}>
              {topic.name}
              <small>{topic.covered ? `${topic.posts.length} of yours` : `Gap, ${links.get(topic.id)?.size ?? 0} creators`}</small>
            </button>
          ))}
        </div>

        <aside className="gaps-card gaps-peers" aria-labelledby="gaps-peers-title">
          <h2 id="gaps-peers-title" className="font-display">Similar creators</h2>
          {peers.length === 0 && <p className="muted">None found yet.</p>}
          <ul className="gaps-peer-list">
            {peers.map((peer) => {
              const key = peerKey(peer.handle);
              const best = bestLikes(peer.posts);
              const on = highlightedPeers.has(key);
              return (
                <li key={key} className={highlightedPeers.size ? (on ? "is-lit" : "is-dim") : undefined}
                  onMouseEnter={() => setFocus({ kind: "peer", handle: key })} onMouseLeave={() => setFocus(null)}>
                  <a href={peer.url || `https://www.instagram.com/${key}/`} target="_blank" rel="noopener noreferrer" className="gaps-peer-link"
                    onFocus={() => setFocus({ kind: "peer", handle: key })} onBlur={() => setFocus(null)}>
                    <span className="gaps-peer-initial" aria-hidden="true">{initials(peer.name || key)}</span>
                    <span className="gaps-peer-name">
                      <strong>@{key}</strong>
                      {(peer.name || peer.followers !== undefined) && (
                        <small>{[peer.name, peer.followers !== undefined ? `${formatCount(peer.followers)} followers` : ""].filter(Boolean).join(", ")}</small>
                      )}
                    </span>
                    <span className="sr-only"> (opens Instagram in a new tab)</span>
                  </a>
                  <div className="gaps-peer-tags">
                    {peerTopics(peer.handle).map((topic) => (
                      <span key={topic.id} className={`gaps-tag${topic.covered ? "" : " gaps-tag-gap"}`}>{topic.name}</span>
                    ))}
                    {best !== undefined && <span className="gaps-peer-best">Best post {formatCount(best)} likes</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>

      <section className="gaps-ideas" aria-labelledby="gaps-ideas-title">
        <div className="gaps-ideas-head">
          <div>
            <h2 id="gaps-ideas-title" className="font-display">Post next</h2>
            <p className="muted">Ranked by how well similar creators do with each idea.</p>
          </div>
          {selectedTopic && (
            <button type="button" className="gaps-filter" onClick={() => setSelectedTopicId(null)}>
              Showing {selectedTopic.name}<X size={14} aria-hidden="true" /><span className="sr-only">, show all ideas</span>
            </button>
          )}
        </div>
        {ranked.length === 0 && <p className="muted">No ideas this time. Try again later, when similar creators have posted more.</p>}
        {ranked.length > 0 && shown.length === 0 && (
          <p className="muted">No ideas for {selectedTopic?.name} yet.{" "}
            <button type="button" className="back-link gaps-inline-button" onClick={() => setSelectedTopicId(null)}>Show all ideas</button>
          </p>
        )}
        <ol className="gaps-idea-list" aria-live="polite">
          {shown.map((idea) => (
            <IdeaCard key={idea.id} idea={idea} rank={ranked.indexOf(idea) + 1} topicName={topicById.get(idea.topicId)?.name}
              pending={makingId === idea.id} error={makeError?.id === idea.id ? makeError.text : undefined}
              onMakeVideo={() => void makeVideo(idea)} />
          ))}
        </ol>
      </section>
    </div>
  );
}

/** Content gaps: what similar Instagram creators post that this creator doesn't, and what to post next. */
export function ContentGaps({ initialId }: { initialId?: string }) {
  const [handle, setHandle] = useState("");
  const [analysis, setAnalysis] = useState<GapAnalysis>();
  const [past, setPast] = useState<GapAnalysis[]>();
  const [running, setRunning] = useState("");
  const [error, setError] = useState("");
  const [opening, setOpening] = useState(Boolean(initialId));

  useEffect(() => {
    let cancelled = false;
    api<GapAnalysis[]>("/api/gaps")
      .then((items) => { if (!cancelled) setPast(items); })
      .catch(() => { if (!cancelled) setPast([]); });
    if (initialId) {
      api<GapAnalysis>(`/api/gaps/${encodeURIComponent(initialId)}`)
        .then((item) => { if (!cancelled) setAnalysis(item); })
        .catch((failure) => { if (!cancelled) setError(`Could not open that analysis: ${message(failure)}`); })
        .finally(() => { if (!cancelled) setOpening(false); });
    }
    return () => { cancelled = true; };
  }, [initialId]);

  function show(item: GapAnalysis) {
    setAnalysis(item);
    setError("");
    window.history.replaceState(null, "", `/gaps?id=${encodeURIComponent(item.id)}`);
  }

  async function analyze(event?: FormEvent<HTMLFormElement>, value = handle) {
    event?.preventDefault();
    const input = value.trim();
    if (!input || running) return;
    setRunning(displayHandle(input) || input);
    setError("");
    try {
      const created = await api<GapAnalysis>("/api/gaps", json({ handle: input }));
      setPast((current) => [created, ...(current ?? []).filter((item) => item.id !== created.id)]);
      show(created);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setRunning("");
    }
  }

  function tryExample() {
    setHandle(`@${exampleHandle}`);
    void analyze(undefined, exampleHandle);
  }

  return (
    <div className="gaps-page mx-auto max-w-6xl">
      <header>
        <h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05] tracking-[-0.005em]">Content gaps</h1>
        <p className="mt-3 max-w-[56ch] text-lg text-muted-foreground">
          See what creators like you post that you don&apos;t, and what to post next.
        </p>
      </header>
      <section className={`gaps-card gaps-start${analysis || running ? " gaps-start-compact" : ""}`} aria-labelledby="gaps-start-title">
        <h2 id="gaps-start-title" className="gaps-start-title font-display">Map an Instagram profile</h2>
        <form onSubmit={(event) => void analyze(event)} className="gaps-form">
          <label className="gaps-handle">
            <span className="sr-only">Instagram handle or profile link</span>
            <span className="gaps-at" aria-hidden="true">@</span>
            <input name="handle" value={handle.replace(/^@/, "")} onChange={(event) => setHandle(event.target.value)}
              required maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false}
              placeholder="yourhandle" disabled={Boolean(running)} />
          </label>
          <Button disabled={Boolean(running)}><Search size={16} aria-hidden="true" />{running ? "Analyzing…" : "Analyze"}</Button>
        </form>
        <div className="gaps-start-meta">
          <span className="muted">Try</span>
          <button type="button" className="trend-chip" onClick={tryExample} disabled={Boolean(running)}>@{exampleHandle}</button>
          <span className="muted">or paste a profile link.</span>
        </div>
        {past && past.length > 0 && (
          <div className="gaps-past" role="group" aria-label="Past analyses">
            <span className="muted">Past analyses</span>
            {latestPerHandle(past).slice(0, 10).map((item) => (
              <button key={item.id} type="button" className="trend-chip" aria-pressed={analysis?.id === item.id}
                disabled={Boolean(running)} onClick={() => show(item)}>
                @{item.handle} <small>{shortDate(item.createdAt)}</small>
              </button>
            ))}
          </div>
        )}
      </section>

      {error && <p role="alert" className="error">{error}</p>}
      {running && <Loading handle={running} />}
      {!running && opening && <p className="muted">Opening analysis…</p>}
      {!running && analysis && <Result key={analysis.id} analysis={analysis} />}
    </div>
  );
}

/** Newest analysis per handle (the list comes newest first), so re-running a handle doesn't repeat its chip. */
function latestPerHandle(items: GapAnalysis[]) {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.handle) && !!seen.add(item.handle));
}
