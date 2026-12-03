"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Clapperboard, ExternalLink, Film, Heart, Info, Link2, Search, X } from "lucide-react";
import { api, json, message } from "@/components/api";
import { Button, buttonVariants } from "@/components/ui/button";
import { savePrefill } from "@/components/studio/prefill";
import { imagesWanted } from "@/lib/keenable/gap-images";
import type { GapAnalysis, GapIdea, GapPeer, GapPost, GapTopic, ResearchContext } from "@/types";
import { GapGraph, peerKey, topicLinks, type GraphFocus } from "./gap-graph";
import { displayHandle, engagement, formatCount, formatWhole, initials, shortDate, truncate } from "./format";
import { Photo } from "./photo";

const exampleHandle = "chrispathway";
/** The app's ease-out for responses to user actions. */
const ease = [0.16, 1, 0.3, 1] as const;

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
  const reduce = useReducedMotion();
  // A rough sense of progress for the 20-45 s wait; it never reaches the end before the result does.
  const progress = Math.min(0.94, 0.04 + elapsed / 52);

  return (
    <section className="gaps-loading" aria-labelledby="gaps-loading-title">
      <div className="gaps-plate gaps-loading-plate" aria-hidden="true">
        <svg viewBox="0 0 400 400" className="gaps-scan">
          <defs>
            <linearGradient id="gaps-scan-sweep" gradientUnits="userSpaceOnUse" x1="200" y1="200" x2="370" y2="200">
              <stop offset="0%" stopColor="#c49a48" stopOpacity="0" />
              <stop offset="100%" stopColor="#c49a48" stopOpacity="0.75" />
            </linearGradient>
            <radialGradient id="gaps-scan-leaf" cx="35%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#f3dc9c" />
              <stop offset="48%" stopColor="#d4ab5a" />
              <stop offset="100%" stopColor="#a9822f" />
            </radialGradient>
          </defs>
          <circle cx="200" cy="200" r="182" className="gaps-scan-ring" />
          <circle cx="200" cy="200" r="170" className="gaps-scan-ring" />
          <g className="gaps-scan-ticks">
            {scanTicks.map((tick, index) => (
              <line key={index} x1={tick.x1} y1={tick.y1} x2={tick.x2} y2={tick.y2} className={tick.major ? "is-major" : undefined} />
            ))}
          </g>
          <circle cx="200" cy="200" r="78" className="gaps-scan-orbit" />
          <circle cx="200" cy="200" r="135" className="gaps-scan-orbit" />
          <g className="gaps-scan-sweep">
            <line x1="200" y1="200" x2="370" y2="200" stroke="url(#gaps-scan-sweep)" strokeWidth="1.5" />
          </g>
          <g className="gaps-scan-spin">
            <circle cx="278" cy="200" r="8" className="gaps-scan-node" />
            <circle cx="161" cy="132" r="6" className="gaps-scan-node" />
            <circle cx="170" cy="272" r="5" className="gaps-scan-node" />
          </g>
          <g className="gaps-scan-spin gaps-scan-spin-slow">
            <circle cx="65" cy="200" r="3.5" className="gaps-scan-peer" />
            <circle cx="268" cy="83" r="3.5" className="gaps-scan-peer" />
            <circle cx="295" cy="295" r="3.5" className="gaps-scan-peer" />
            <circle cx="132" cy="317" r="8" className="gaps-scan-gap" fill="url(#gaps-scan-leaf)" />
          </g>
          <circle cx="200" cy="200" r="42" className="gaps-scan-center-ring" />
          <circle cx="200" cy="200" r="32" className="gaps-scan-center" />
          <text x="200" y="207" textAnchor="middle" className="gaps-scan-initials">{initials(handle)}</text>
        </svg>
      </div>
      <div className="surface gaps-loading-body">
        <div className="gaps-loading-head">
          <div>
            <h2 id="gaps-loading-title" className="gaps-panel-title">Mapping @{handle}</h2>
            <p className="gaps-panel-desc">This takes up to a minute. You can keep this tab open and come back.</p>
          </div>
          <p className="gaps-clock" aria-hidden="true">{clock}</p>
        </div>
        <div className="gaps-progress" aria-hidden="true">
          <motion.span initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: progress }}
            transition={reduce ? { duration: 0 } : { duration: 0.6, ease }} />
        </div>
        <ol className="gaps-stages" aria-live="polite">
          {stages.map((stage, index) => {
            const state = index < current ? "done" : index === current ? "active" : "waiting";
            return (
              <li key={index} className={`gaps-stage gaps-stage-${state}`} aria-current={state === "active" ? "step" : undefined}>
                <span className="gaps-stage-mark" aria-hidden="true">
                  {state === "done" ? (
                    <motion.span initial={reduce ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.25, ease }}><Check size={11} strokeWidth={3} /></motion.span>
                  ) : null}
                </span>
                <span>{stage.label(handle)}</span>
                {state === "done" && <span className="sr-only"> (done)</span>}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/** The loading chart's astrolabe ring: a tick every 6 degrees, a longer one every 30. */
const scanTicks = Array.from({ length: 60 }, (_, index) => {
  const angle = (index / 60) * Math.PI * 2;
  const inner = 182 - (index % 5 === 0 ? 12 : 6);
  return {
    x1: (200 + Math.cos(angle) * inner).toFixed(1), y1: (200 + Math.sin(angle) * inner).toFixed(1),
    x2: (200 + Math.cos(angle) * 182).toFixed(1), y2: (200 + Math.sin(angle) * 182).toFixed(1),
    major: index % 5 === 0,
  };
});

/** A similar creator's round photo, or their initials in ink. */
function PeerAvatar({ peer, className = "" }: { peer: GapPeer; className?: string }) {
  const key = peerKey(peer.handle);
  return (
    <span className={`gaps-peer-avatar ${className}`} aria-hidden="true">
      <Photo src={peer.image} fallback={<span className="gaps-peer-avatar-initials">{initials(peer.name || key)}</span>} />
    </span>
  );
}

/** A reel's thumbnail, or a small reel tile. */
function ReelThumb({ post, className = "" }: { post: GapPost; className?: string }) {
  return (
    <span className={`gaps-thumb ${className}`} aria-hidden="true">
      <Photo src={post.image} fallback={<Film size={16} className="gaps-thumb-icon" />} />
    </span>
  );
}

function ProofPost({ post, author }: { post: GapPost; author?: GapPeer }) {
  const stats = engagement(post.likes, post.comments);
  return (
    <li className="gaps-proof">
      <a href={post.url} target="_blank" rel="noopener noreferrer" className={post.image ? "gaps-proof-has-thumb" : undefined}>
        {post.image && <ReelThumb post={post} className="gaps-proof-thumb" />}
        <span className="gaps-proof-body">
          <span className="gaps-proof-author">
            {author?.image && <PeerAvatar peer={author} className="gaps-proof-avatar" />}
            @{post.author}<ExternalLink size={12} aria-hidden="true" className="inline-icon" />
          </span>
          {post.caption && <span className="gaps-proof-caption">{truncate(post.caption, 90)}</span>}
          {stats && <span className="gaps-proof-stats">{stats}</span>}
        </span>
        <span className="sr-only"> (opens the reel on Instagram in a new tab)</span>
      </a>
    </li>
  );
}

/** The open creator card inside the similar creators list: their reels and a way to Instagram. */
function PeerCard({ peer, topics }: { peer: GapPeer; topics: GapTopic[] }) {
  const key = peerKey(peer.handle);
  const profileUrl = peer.url || `https://www.instagram.com/${key}/`;
  const reels = peer.posts.slice(0, 6);
  const reduce = useReducedMotion();
  return (
    <motion.div className="gaps-peer-card" id={`gaps-peer-card-${key}`} role="region" aria-label={`@${key}'s reels`}
      initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
      transition={{ duration: 0.25, ease }}>
      {topics.length > 0 && (
        <div className="gaps-peer-card-topics">
          <span className="sr-only">Topics you share or they cover: </span>
          {topics.map((topic) => (
            <span key={topic.id} className={`gaps-tag${topic.covered ? "" : " gaps-tag-gap"}`}>{topic.name}</span>
          ))}
        </div>
      )}
      <a href={profileUrl} target="_blank" rel="noopener noreferrer" className={`${buttonVariants({ variant: "outline" })} gaps-peer-open`}>
        Open on Instagram<ExternalLink size={14} aria-hidden="true" /><span className="sr-only"> (new tab)</span>
      </a>
      {reels.length > 0 && (
        <div className="gaps-peer-reels">
          <h4>Their reels we found</h4>
          <ul>
            {reels.map((post, index) => (
              // Some "posts" are just the profile URL, so the URL alone isn't a unique key.
              <li key={`${index}:${post.url}`}>
                <a href={post.url} target="_blank" rel="noopener noreferrer">
                  <ReelThumb post={post} />
                  <span className="gaps-peer-reel-body">
                    <span className="gaps-peer-reel-caption">{post.caption ? truncate(post.caption, 70) : "Reel"}</span>
                    {post.likes !== undefined && (
                      <span className="gaps-peer-reel-likes"><Heart size={11} aria-hidden="true" />{formatCount(post.likes)} likes</span>
                    )}
                  </span>
                  <ExternalLink size={13} aria-hidden="true" className="gaps-peer-reel-out" />
                  <span className="sr-only"> (opens the reel on Instagram in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </motion.div>
  );
}

function IdeaCard({ idea, rank, topicName, peerByKey, pending, error, onMakeVideo }: {
  idea: GapIdea;
  rank: number;
  topicName?: string;
  peerByKey: Map<string, GapPeer>;
  pending: boolean;
  error?: string;
  onMakeVideo: () => void;
}) {
  const score = Math.max(0, Math.min(100, Math.round(idea.score)));
  const reduce = useReducedMotion();
  return (
    <motion.li className={`surface gaps-idea gaps-idea-${idea.kind}`} layout={reduce ? false : "position"}
      initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease, delay: reduce ? 0 : Math.min(rank - 1, 6) * 0.04 }}>
      <div className="gaps-idea-head">
        <span className="gaps-idea-rank font-display" role="img" aria-label={`Rank ${rank}`}>{roman(rank)}</span>
        <span className={`gaps-kind gaps-kind-${idea.kind}`}>{idea.kind === "gap" ? "Gap" : "Double down"}</span>
        {topicName && <span className="gaps-idea-topic">{topicName}</span>}
        <span className="gaps-score" role="img" aria-label={`Score ${score} out of 100`}>
          <span className="gaps-score-bar"><span style={{ width: `${score}%` }} /></span>
          <span className="gaps-score-value" aria-hidden="true">{score}</span>
        </span>
      </div>
      <h3>{idea.title}</h3>
      {idea.hook && <blockquote className="gaps-hook">&ldquo;{idea.hook}&rdquo;</blockquote>}
      {idea.why && <p className="gaps-why">{idea.why}</p>}
      {idea.proof.length > 0 && (
        <div className="gaps-proof-wrap">
          <h4>Proof from similar creators</h4>
          <ul className="gaps-proof-list">{idea.proof.slice(0, 3).map((post, index) => (
            <ProofPost key={`${index}:${post.url}`} post={post} author={peerByKey.get(peerKey(post.author))} />
          ))}</ul>
        </div>
      )}
      {error && <p role="alert" className="error gaps-idea-error">{error}</p>}
      <div className="gaps-idea-actions">
        <span className="gaps-idea-actions-note" aria-hidden="true">Starts a project with this brief</span>
        <Button type="button" disabled={pending} aria-busy={pending} onClick={onMakeVideo}>
          <Clapperboard size={15} aria-hidden="true" />{pending ? "Creating project…" : "Make a video"}
          <span className="sr-only"> about {idea.title}</span>
        </Button>
      </div>
    </motion.li>
  );
}

function Result({ analysis, loadingPhotos }: { analysis: GapAnalysis; loadingPhotos: boolean }) {
  const router = useRouter();
  const [selectedPeer, setSelectedPeer] = useState<string | null>(null);
  const peerItems = useRef(new Map<string, HTMLLIElement>());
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

  const peerByKey = useMemo(() => new Map(analysis.peers.map((peer) => [peerKey(peer.handle), peer])), [analysis]);

  // Same order as the graph: hover or keyboard focus, then the open creator card, then the selected topic.
  const highlight: GraphFocus | null = focus
    ?? (selectedPeer ? { kind: "peer", handle: selectedPeer } : selectedTopicId ? { kind: "topic", id: selectedTopicId } : null);
  const highlightedPeers = new Set<string>();
  if (highlight?.kind === "topic") {
    for (const handle of links.get(highlight.id) ?? []) highlightedPeers.add(handle);
  } else if (highlight?.kind === "peer") {
    highlightedPeers.add(peerKey(highlight.handle));
  }
  const peers = [...analysis.peers].sort((a, b) => {
    const degree = (handle: string) => [...links.values()].filter((set) => set.has(peerKey(handle))).length;
    return degree(b.handle) - degree(a.handle);
  });

  function toggleTopic(id: string) {
    setSelectedTopicId((current) => (current === id ? null : id));
  }

  /** Opens a creator's card (or closes it when it's already open); from the map, brings the card into view. */
  function togglePeer(key: string, fromMap = false) {
    const opening = selectedPeer !== key;
    setSelectedPeer(opening ? key : null);
    if (!opening || !fromMap) return;
    window.requestAnimationFrame(() => {
      const item = peerItems.current.get(key);
      item?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
    });
  }

  function closePeer() {
    const key = selectedPeer;
    setSelectedPeer(null);
    // Keep keyboard users where they were: back on the creator's row.
    if (key && peerItems.current.get(key)?.contains(document.activeElement)) {
      peerItems.current.get(key)?.querySelector<HTMLButtonElement>(".gaps-peer-link")?.focus();
    }
  }

  useEffect(() => {
    if (!selectedPeer) return;
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") closePeer(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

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
      <header className="surface gaps-profile">
        <Avatar analysis={analysis} failed={avatarFailed} onError={() => setAvatarFailed(true)} size={64} />
        <div className="gaps-profile-body">
          <h2 className="font-display">{profile.name || `@${analysis.handle}`}</h2>
          <a className="gaps-profile-handle" href={`https://www.instagram.com/${analysis.handle}/`} target="_blank" rel="noopener noreferrer">
            @{analysis.handle}<span className="sr-only"> on Instagram (opens in a new tab)</span>
          </a>
          {profile.bio && <p className="gaps-bio">{truncate(profile.bio, 180)}</p>}
        </div>
        <dl className="gaps-stats">
          {profile.followers !== undefined && <div><dt>Followers</dt><dd>{formatCount(profile.followers)}</dd></div>}
          {profile.postCount !== undefined && <div><dt>Posts</dt><dd>{formatWhole(profile.postCount)}</dd></div>}
          <div><dt>Analyzed</dt><dd>{shortDate(analysis.createdAt)}</dd></div>
        </dl>
        <div className="gaps-profile-actions">
          <Button type="button" variant="outline" onClick={() => void copyLink()}>
            {copied ? <Check size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}
            {copied ? "Link copied" : "Copy link"}
          </Button>
          {analysis.provider === "mock" && <span className="gaps-badge" title="Sample data: no Keenable key is set">Demo data — set KEENABLE_API_KEY</span>}
        </div>
      </header>

      <div className="gaps-map">
        <section className="gaps-plate gaps-graph-panel" aria-labelledby="gaps-graph-title">
          <div className="gaps-graph-head">
            <div>
              <h2 id="gaps-graph-title" className="gaps-panel-title">Your topic map</h2>
              <p className="gaps-panel-desc">
                You post about {coveredCount} topic{coveredCount === 1 ? "" : "s"}.{" "}
                {analysis.peers.length > 0
                  ? <>{analysis.peers.length} similar creator{analysis.peers.length === 1 ? "" : "s"} also cover{" "}
                    <strong className="gaps-gold-text">{gapCount} you don&apos;t</strong>.</>
                  : "We found no similar creators yet."}
              </p>
            </div>
            <ul className="gaps-legend" aria-label="Legend">
              <li><span className="gaps-swatch gaps-swatch-covered" aria-hidden="true" />Your topics</li>
              <li><span className="gaps-swatch gaps-swatch-gap" aria-hidden="true" />Gaps</li>
              <li><span className="gaps-swatch gaps-swatch-peer" aria-hidden="true" />Similar creators</li>
            </ul>
          </div>
          {analysis.topics.length > 0
            ? <GapGraph analysis={analysis} focus={focus} selectedTopicId={selectedTopicId} selectedPeer={selectedPeer}
              avatarFailed={avatarFailed} onFocusChange={setFocus} onSelectTopic={toggleTopic}
              onSelectPeer={(key) => togglePeer(key, true)} onAvatarError={() => setAvatarFailed(true)} />
            : <p className="gaps-empty">No topics found for this profile. Try a creator with more public reels.</p>}
          <div className="gaps-graph-foot">
            <p className="gaps-graph-hint"><Info size={13} aria-hidden="true" />Hover a topic to see who posts it. Select it to filter your ideas. Select a creator to see their reels.</p>
            {loadingPhotos && <p className="gaps-photos-loading" role="status">Loading creator photos…</p>}
          </div>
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

        <aside className="surface gaps-peers" aria-labelledby="gaps-peers-title">
          <div className="gaps-peers-head">
            <h2 id="gaps-peers-title" className="gaps-panel-title">Similar creators</h2>
            {peers.length > 0 && <span className="gaps-count" aria-hidden="true">{peers.length}</span>}
          </div>
          {peers.length === 0 && <p className="muted">None found yet.</p>}
          <ul className="gaps-peer-list">
            {peers.map((peer) => {
              const key = peerKey(peer.handle);
              const best = bestLikes(peer.posts);
              const on = highlightedPeers.has(key);
              const open = selectedPeer === key;
              const topics = peerTopics(peer.handle);
              return (
                <li key={key} ref={(node) => { if (node) peerItems.current.set(key, node); else peerItems.current.delete(key); }}
                  className={`${open ? "is-open " : ""}${highlightedPeers.size ? (on ? "is-lit" : "is-dim") : ""}`.trim() || undefined}
                  onMouseEnter={() => setFocus({ kind: "peer", handle: key })} onMouseLeave={() => setFocus(null)}>
                  <button type="button" className="gaps-peer-link" aria-expanded={open} aria-controls={open ? `gaps-peer-card-${key}` : undefined}
                    onClick={() => togglePeer(key)}
                    onFocus={() => setFocus({ kind: "peer", handle: key })} onBlur={() => setFocus(null)}>
                    <PeerAvatar peer={peer} />
                    {open
                      ? (
                        <span className="gaps-peer-name">
                          {peer.name && <span className="gaps-peer-fullname">{peer.name}</span>}
                          <strong>@{key}</strong>
                          {peer.followers !== undefined && <small><b>{formatCount(peer.followers)}</b> followers</small>}
                        </span>
                      )
                      : (
                        <span className="gaps-peer-name">
                          <strong>@{key}</strong>
                          {(peer.name || peer.followers !== undefined) && (
                            <small>{[peer.name, peer.followers !== undefined ? `${formatCount(peer.followers)} followers` : ""].filter(Boolean).join(", ")}</small>
                          )}
                        </span>
                      )}
                    <span className="sr-only">{open ? ", hide their reels" : ", show their reels"}</span>
                  </button>
                  {open && (
                    <button type="button" className="gaps-peer-close" onClick={closePeer} aria-label={`Close @${key}`}>
                      <X size={15} aria-hidden="true" />
                    </button>
                  )}
                  {open
                    ? <PeerCard peer={peer} topics={topics} />
                    : (
                      <div className="gaps-peer-tags">
                        {topics.map((topic) => (
                          <span key={topic.id} className={`gaps-tag${topic.covered ? "" : " gaps-tag-gap"}`}>{topic.name}</span>
                        ))}
                        {best !== undefined && <span className="gaps-peer-best">Best post {formatCount(best)} likes</span>}
                      </div>
                    )}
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
              peerByKey={peerByKey} pending={makingId === idea.id} error={makeError?.id === idea.id ? makeError.text : undefined}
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
  const [loadingPhotosId, setLoadingPhotosId] = useState("");
  const photosRequested = useRef(new Set<string>());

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

  // Creator photos and reel thumbnails are looked up after the analysis is on screen, and again on a later visit if
  // some are still missing. Nothing waits on it, and if it fails the map keeps its initials.
  useEffect(() => {
    if (!analysis || !imagesWanted(analysis)) return;
    const id = analysis.id;
    if (photosRequested.current.has(id)) return;
    photosRequested.current.add(id);
    setLoadingPhotosId(id);
    api<GapAnalysis>(`/api/gaps/${encodeURIComponent(id)}/images`, { method: "POST" })
      .then((updated) => {
        if (!updated || updated.id !== id) return;
        setAnalysis((current) => (current?.id === id ? updated : current));
        setPast((current) => current?.map((item) => (item.id === id ? updated : item)));
      })
      .catch(() => undefined)
      .finally(() => setLoadingPhotosId((current) => (current === id ? "" : current)));
  }, [analysis]);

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

  const reduce = useReducedMotion();
  // Results and the loading view rise in briefly; with reduced motion they simply appear.
  const enter = reduce
    ? { initial: false as const, animate: { opacity: 1 } }
    : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 } };
  // The view being replaced leaves at once, so two never stack up in the page.
  const leave = { opacity: 0, transition: { duration: 0 } };

  return (
    <div className="gaps-page mx-auto max-w-6xl">
      <header>
        <h1 className="font-display text-[clamp(1.9rem,3vw,2.5rem)] leading-[1.08] tracking-[-0.01em]">Content gaps</h1>
        <p className="mt-2 max-w-[60ch] text-[0.9375rem] text-muted-foreground">
          See what creators like you post that you don&apos;t, and what to post next.
        </p>
      </header>
      <section className={`surface gaps-start${analysis || running ? " gaps-start-compact" : ""}`} aria-labelledby="gaps-start-title">
        <div className="gaps-start-head">
          <h2 id="gaps-start-title" className="gaps-panel-title">Map an Instagram profile</h2>
        </div>
        <form onSubmit={(event) => void analyze(event)} className="gaps-form">
          <label className="gaps-handle">
            <span className="sr-only">Instagram handle or profile link</span>
            <span className="gaps-at" aria-hidden="true">@</span>
            <input name="handle" value={handle.replace(/^@/, "")} onChange={(event) => setHandle(event.target.value)}
              required maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false}
              placeholder="yourhandle" disabled={Boolean(running)} />
          </label>
          <Button className="gaps-analyze" disabled={Boolean(running)}><Search size={15} aria-hidden="true" />{running ? "Analyzing…" : "Analyze"}</Button>
        </form>
        <div className="gaps-start-meta">
          <span>Try</span>
          <button type="button" className="gaps-chip" onClick={tryExample} disabled={Boolean(running)}>@{exampleHandle}</button>
          <span>or paste a profile link.</span>
        </div>
        {past && past.length > 0 && (
          <div className="gaps-past" role="group" aria-label="Past analyses">
            <span className="gaps-past-label">Past analyses</span>
            {latestPerHandle(past).slice(0, 10).map((item) => (
              <button key={item.id} type="button" className="gaps-chip" aria-pressed={analysis?.id === item.id}
                disabled={Boolean(running)} onClick={() => show(item)}>
                @{item.handle} <small>{shortDate(item.createdAt)}</small>
              </button>
            ))}
          </div>
        )}
      </section>

      {error && <p role="alert" className="error">{error}</p>}
      <AnimatePresence initial={false}>
        {running && (
          <motion.div key="loading" {...enter} exit={leave} transition={{ duration: 0.3, ease }}>
            <Loading handle={running} />
          </motion.div>
        )}
        {!running && opening && (
          <motion.div key="opening" {...enter} exit={leave} transition={{ duration: 0.2, ease }} className="gaps-opening">
            <p className="muted">Opening analysis…</p>
          </motion.div>
        )}
        {!running && analysis && (
          <motion.div key={analysis.id} {...enter} exit={leave} transition={{ duration: 0.35, ease }}>
            <Result key={analysis.id} analysis={analysis} loadingPhotos={loadingPhotosId === analysis.id} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Newest analysis per handle (the list comes newest first), so re-running a handle doesn't repeat its chip. */
function latestPerHandle(items: GapAnalysis[]) {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.handle) && !!seen.add(item.handle));
}
