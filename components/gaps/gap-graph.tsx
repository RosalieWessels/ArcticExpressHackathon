"use client";

import { useId, useMemo, type CSSProperties, type KeyboardEvent } from "react";
import type { GapAnalysis, GapPeer, GapTopic } from "@/types";
import { formatCount, initials, truncate } from "./format";
import { useImageStatus } from "./photo";

/** What the pointer or keyboard is on in the graph (or the similar creators list). */
export type GraphFocus = { kind: "topic"; id: string } | { kind: "peer"; handle: string };

const W = 1000;
const H = 680;
const CX = W / 2;
const CY = H / 2;
const TOPIC_RX = 196;
const TOPIC_RY = 150;
/** Gaps sit slightly further out than covered topics: not yet part of the creator's orbit. */
const GAP_PUSH = 1.17;
const PEER_RX = 382;
const PEER_RY = 284;
const AVATAR_R = 46;
/** Radius of a similar creator's photo on the outer ring. */
const PHOTO_R = 16;
/** More peers than this crowd the outer ring; the list beside the graph still shows them all. */
const MAX_PEERS = 24;
/** Above this many peers, their labels only show when highlighted. */
const MAX_PEER_LABELS = 16;
const TAU = Math.PI * 2;

export function peerKey(handle: string) {
  return handle.replace(/^@/, "").toLowerCase();
}

interface TopicNode { topic: GapTopic; x: number; y: number; angle: number; r: number; peerCount: number }
interface PeerNode { peer: GapPeer; key: string; x: number; y: number; angle: number; r: number }
interface Edge { id: string; topicId: string; peer: string; d: string; gap: boolean; order: number }

function circularMean(angles: number[]) {
  const sin = angles.reduce((sum, angle) => sum + Math.sin(angle), 0);
  const cos = angles.reduce((sum, angle) => sum + Math.cos(angle), 0);
  return Math.atan2(sin, cos);
}

/** Topic IDs mapped to the peer handles that post about them, from both sides of the data. */
export function topicLinks(analysis: GapAnalysis) {
  const links = new Map<string, Set<string>>();
  for (const topic of analysis.topics) links.set(topic.id, new Set(topic.peers.map(peerKey)));
  for (const peer of analysis.peers) {
    for (const id of peer.topicIds) links.get(id)?.add(peerKey(peer.handle));
  }
  return links;
}

function layout(analysis: GapAnalysis) {
  const links = topicLinks(analysis);
  const degree = (topic: GapTopic) => links.get(topic.id)?.size ?? 0;
  const covered = analysis.topics.filter((topic) => topic.covered).sort((a, b) => b.posts.length - a.posts.length);
  const gaps = analysis.topics.filter((topic) => !topic.covered).sort((a, b) => degree(b) - degree(a));
  const ordered = [...covered, ...gaps];
  const step = TAU / Math.max(ordered.length, 1);
  // Covered topics gather on the left, gaps on the right, so the picture reads "you" → "what you're missing".
  const start = Math.PI - (Math.max(covered.length - 1, 0) * step) / 2;

  const topics: TopicNode[] = ordered.map((topic, index) => {
    const angle = start + index * step;
    const push = topic.covered ? 1 : GAP_PUSH;
    const peerCount = degree(topic);
    const r = topic.covered
      ? Math.min(16 + 5 * Math.sqrt(topic.posts.length), 34)
      : Math.min(16 + 4 * Math.sqrt(peerCount), 32);
    return { topic, angle, r, peerCount, x: CX + TOPIC_RX * push * Math.cos(angle), y: CY + TOPIC_RY * push * Math.sin(angle) };
  });
  const topicById = new Map(topics.map((node) => [node.topic.id, node]));

  // Each peer sits near the topics it posts about: order by the mean angle of its topics, then spread evenly.
  const peerTopics = new Map<string, string[]>();
  for (const [topicId, handles] of links) {
    for (const handle of handles) peerTopics.set(handle, [...(peerTopics.get(handle) ?? []), topicId]);
  }
  const candidates = analysis.peers
    .map((peer) => {
      const key = peerKey(peer.handle);
      const angles = (peerTopics.get(key) ?? []).map((id) => topicById.get(id)?.angle).filter((angle) => angle !== undefined);
      return { peer, key, angles };
    })
    .sort((a, b) => b.angles.length - a.angles.length)
    .slice(0, MAX_PEERS)
    .map((item) => ({ ...item, mean: item.angles.length ? circularMean(item.angles) : Math.PI / 2 }))
    .sort((a, b) => a.mean - b.mean);
  const peerStep = TAU / Math.max(candidates.length, 1);
  const offset = candidates.length ? circularMean(candidates.map((item, index) => item.mean - index * peerStep)) : 0;
  const peers: PeerNode[] = candidates.map((item, index) => {
    const angle = offset + index * peerStep;
    const followers = item.peer.followers;
    const r = followers ? 6 + Math.min(Math.max(Math.log10(followers) - 3, 0), 4) * 1.4 : 7;
    return { peer: item.peer, key: item.key, angle, r, x: CX + PEER_RX * Math.cos(angle), y: CY + PEER_RY * Math.sin(angle) };
  });
  const peerByKey = new Map(peers.map((node) => [node.key, node]));

  const edges: Edge[] = [];
  for (const node of topics) {
    for (const handle of links.get(node.topic.id) ?? []) {
      const peer = peerByKey.get(handle);
      if (!peer) continue;
      // Bow each edge gently toward the centre so the bundle reads as one system.
      const qx = (peer.x + node.x) / 2 + (CX - (peer.x + node.x) / 2) * 0.28;
      const qy = (peer.y + node.y) / 2 + (CY - (peer.y + node.y) / 2) * 0.28;
      edges.push({
        id: `${node.topic.id}:${handle}`, topicId: node.topic.id, peer: handle, gap: !node.topic.covered, order: edges.length,
        d: `M${peer.x.toFixed(1)} ${peer.y.toFixed(1)} Q${qx.toFixed(1)} ${qy.toFixed(1)} ${node.x.toFixed(1)} ${node.y.toFixed(1)}`,
      });
    }
  }
  return { topics, peers, edges, links };
}

/** Splits a topic name into at most two short lines, widening the line before resorting to truncation. */
function wrap(name: string, max = 18): string[] {
  const lines = greedyLines(name, max);
  if (lines.length > 2 && max < 24) return wrap(name, max + 3);
  if (lines.length <= 2) return lines.map((text) => truncate(text, max + 3));
  return [lines[0], truncate(lines.slice(1).join(" "), max)];
}

function greedyLines(name: string, max: number) {
  const words = name.trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (line && `${line} ${word}`.length > max) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= 2) return lines.map((text) => truncate(text, max + 3));
  return [lines[0], truncate(lines.slice(1).join(" "), max)];
}

/** Places a label block outward from a node, away from the centre. */
function labelPlacement(angle: number, gap: number, x: number, y: number, lineCount: number, lineHeight: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const anchor: "start" | "end" | "middle" = cos > 0.38 ? "start" : cos < -0.38 ? "end" : "middle";
  const lx = x + cos * gap;
  let firstY: number;
  if (anchor === "middle" && sin < 0) firstY = y - gap - (lineCount - 1) * lineHeight;
  else if (anchor === "middle") firstY = y + gap + lineHeight * 0.75;
  else firstY = y + sin * gap - ((lineCount - 1) * lineHeight) / 2 + lineHeight * 0.32;
  return { anchor, x: lx, firstY };
}

/** The astrolabe behind the chart: a graduated outer ring, one tick per 3 degrees and a longer one every 15. */
const ASTRO_R = 326;
const astroTicks = Array.from({ length: 120 }, (_, index) => {
  const angle = (index / 120) * TAU;
  const inner = ASTRO_R - (index % 5 === 0 ? 14 : 7);
  return {
    x1: CX + Math.cos(angle) * inner, y1: CY + Math.sin(angle) * inner,
    x2: CX + Math.cos(angle) * ASTRO_R, y2: CY + Math.sin(angle) * ASTRO_R,
    major: index % 5 === 0,
  };
});

function vars(values: Record<string, string | number>) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [`--${key}`, typeof value === "number" ? `${value}px` : value])) as CSSProperties;
}

export function GapGraph({ analysis, focus, selectedTopicId, selectedPeer, avatarFailed, onFocusChange, onSelectTopic, onSelectPeer, onAvatarError }: {
  analysis: GapAnalysis;
  focus: GraphFocus | null;
  selectedTopicId: string | null;
  /** Key (peerKey) of the creator whose card is open. */
  selectedPeer: string | null;
  avatarFailed: boolean;
  onFocusChange: (focus: GraphFocus | null) => void;
  onSelectTopic: (topicId: string) => void;
  onSelectPeer: (key: string) => void;
  onAvatarError: () => void;
}) {
  const uid = useId().replace(/:/g, "");
  const { topics, peers, edges, links } = useMemo(() => layout(analysis), [analysis]);
  const photos = useImageStatus(peers.map((node) => node.peer.image));

  // Hover or keyboard focus wins; then the open creator card; then the selected topic.
  const highlight: GraphFocus | null = focus
    ?? (selectedPeer ? { kind: "peer", handle: selectedPeer } : selectedTopicId ? { kind: "topic", id: selectedTopicId } : null);
  const litTopics = new Set<string>();
  const litPeers = new Set<string>();
  if (highlight?.kind === "topic") {
    litTopics.add(highlight.id);
    for (const handle of links.get(highlight.id) ?? []) litPeers.add(handle);
  } else if (highlight?.kind === "peer") {
    const key = peerKey(highlight.handle);
    litPeers.add(key);
    for (const [topicId, handles] of links) if (handles.has(key)) litTopics.add(topicId);
  }
  const edgeLit = (edge: Edge) => highlight?.kind === "topic"
    ? edge.topicId === highlight.id
    : highlight?.kind === "peer" ? edge.peer === peerKey(highlight.handle) : false;
  const lit = (on: boolean) => (highlight ? (on ? " is-lit" : " is-dim") : "");

  const showAvatar = analysis.profile.image && !avatarFailed;
  const name = analysis.profile.name || analysis.handle;
  const showAllPeerLabels = peers.length <= MAX_PEER_LABELS;
  const coveredCount = topics.filter((node) => node.topic.covered).length;

  function keyActivate(event: KeyboardEvent, action: () => void) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      action();
    }
  }

  return (
    <svg className="gaps-graph" viewBox={`0 0 ${W} ${H}`} role="group" data-highlight={highlight ? "" : undefined}
      aria-label={`Topic map for @${analysis.handle}: ${coveredCount} topics you post about, ${topics.length - coveredCount} gaps, ${peers.length} similar creators.`}>
      <defs>
        <radialGradient id={`${uid}-gold`}>
          <stop offset="0%" stopColor="#c49a48" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#c49a48" stopOpacity="0" />
        </radialGradient>
        {/* Gold leaf: a warm highlight up and to the left, burnished toward the edge. */}
        <radialGradient id={`${uid}-leaf`} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#f3dc9c" />
          <stop offset="48%" stopColor="#d4ab5a" />
          <stop offset="100%" stopColor="#a9822f" />
        </radialGradient>
        <clipPath id={`${uid}-avatar`}><circle cx={CX} cy={CY} r={AVATAR_R} /></clipPath>
        {/* Peers are drawn around their own origin, so one clip serves them all. */}
        <clipPath id={`${uid}-peer`}><circle r={PHOTO_R} /></clipPath>
      </defs>

      <g className="gaps-astrolabe" aria-hidden="true">
        <circle cx={CX} cy={CY} r={ASTRO_R} />
        <circle cx={CX} cy={CY} r={ASTRO_R - 14} />
        <circle cx={CX} cy={CY} r={AVATAR_R + 22} />
        <path d={`M${CX - ASTRO_R + 14} ${CY}H${CX - AVATAR_R - 22} M${CX + AVATAR_R + 22} ${CY}H${CX + ASTRO_R - 14} M${CX} ${CY - ASTRO_R + 14}V${CY - AVATAR_R - 22} M${CX} ${CY + AVATAR_R + 22}V${CY + ASTRO_R - 14}`}
          className="gaps-astrolabe-cross" />
        {astroTicks.map((tick, index) => (
          <line key={index} x1={tick.x1.toFixed(1)} y1={tick.y1.toFixed(1)} x2={tick.x2.toFixed(1)} y2={tick.y2.toFixed(1)}
            className={tick.major ? "gaps-astrolabe-major" : undefined} />
        ))}
      </g>
      <g className="gaps-orbits" aria-hidden="true">
        <ellipse cx={CX} cy={CY} rx={TOPIC_RX} ry={TOPIC_RY} />
        <ellipse cx={CX} cy={CY} rx={PEER_RX} ry={PEER_RY} />
      </g>

      {/* Peer → topic edges. */}
      <g aria-hidden="true">
        {edges.map((edge) => (
          <path key={edge.id} d={edge.d} pathLength={1}
            className={`gaps-edge${edge.gap ? " gaps-edge-gap" : ""}${lit(edgeLit(edge))}`}
            style={vars({ delay: `${700 + Math.min(edge.order, 40) * 18}ms` })} />
        ))}
      </g>

      {/* Spokes: solid to the creator's topics, broken toward the gaps. */}
      <g className="gaps-fade" aria-hidden="true">
        {topics.map((node) => {
          const reach = node.topic.covered ? 1 : 0.62;
          const fromX = CX + Math.cos(node.angle) * (AVATAR_R + 6);
          const fromY = CY + Math.sin(node.angle) * (AVATAR_R + 6) * (TOPIC_RY / TOPIC_RX);
          const toX = fromX + (node.x - fromX) * reach - Math.cos(node.angle) * (node.topic.covered ? node.r : 0);
          const toY = fromY + (node.y - fromY) * reach - Math.sin(node.angle) * (node.topic.covered ? node.r : 0);
          return <line key={node.topic.id} x1={fromX} y1={fromY} x2={toX} y2={toY}
            className={`gaps-spoke${node.topic.covered ? "" : " gaps-spoke-gap"}${lit(litTopics.has(node.topic.id))}`} />;
        })}
      </g>

      {/* Similar creators on the outer ring. */}
      <g>
        {peers.map((node, index) => {
          const on = litPeers.has(node.key);
          const selected = selectedPeer === node.key;
          const photo = photos.loaded(node.peer.image) ? node.peer.image : undefined;
          const r = photo ? PHOTO_R : node.r + 2;
          const label = labelPlacement(node.angle, r + 7, node.x, node.y, 1, 16);
          const peerTopicNames = topics.filter((topic) => links.get(topic.topic.id)?.has(node.key)).map((topic) => topic.topic.name);
          const select = () => onSelectPeer(node.key);
          return (
            <g key={node.key} transform={`translate(${node.x.toFixed(1)} ${node.y.toFixed(1)})`} className={`gaps-dimmable${lit(on)}`}>
              <g role="button" tabIndex={0} aria-pressed={selected}
                className={`gaps-peer${photo ? " gaps-peer-has-photo" : ""}${selected ? " is-selected" : ""}`}
                aria-label={`@${node.key}${node.peer.followers ? `, ${formatCount(node.peer.followers)} followers` : ""}. Posts about ${peerTopicNames.join(", ") || "related topics"}. ${selected ? "Press to close their card." : "Press to see their reels."}`}
                onMouseEnter={() => onFocusChange({ kind: "peer", handle: node.key })}
                onMouseLeave={() => onFocusChange(null)}
                onFocus={() => onFocusChange({ kind: "peer", handle: node.key })}
                onBlur={() => onFocusChange(null)}
                onClick={select}
                onKeyDown={(event) => keyActivate(event, select)}>
                <g className="gaps-pop" style={vars({ "from-x": CX - node.x, "from-y": CY - node.y, delay: `${900 + index * 45}ms` })}>
                  <circle r={r + 10} className="gaps-hit" />
                  <circle r={r + 5} className="gaps-focus-ring" />
                  <circle r={r} className="gaps-peer-dot" />
                  {photo && (
                    <image href={photo} x={-PHOTO_R} y={-PHOTO_R} width={PHOTO_R * 2} height={PHOTO_R * 2} className="gaps-peer-photo"
                      preserveAspectRatio="xMidYMid slice" clipPath={`url(#${uid}-peer)`} onError={() => photos.fail(photo)} />
                  )}
                  {photo && <circle r={PHOTO_R} className="gaps-peer-ring" />}
                  {(showAllPeerLabels || on) && (
                    <text x={label.x - node.x} y={label.firstY - node.y} textAnchor={label.anchor} className="gaps-peer-label">
                      @{truncate(node.key, 16)}
                    </text>
                  )}
                </g>
              </g>
            </g>
          );
        })}
      </g>

      {/* Topics: the creator's on the inner ring in fresco blue, gaps in gold leaf just outside it. */}
      <g>
        {topics.map((node, index) => {
          const { topic } = node;
          const selected = selectedTopicId === topic.id;
          const lines = wrap(topic.name);
          const sub = topic.covered
            ? (topic.posts.length === 1 ? "1 of your posts" : `${topic.posts.length} of your posts`)
            : `Gap: ${node.peerCount} creator${node.peerCount === 1 ? "" : "s"}`;
          const allLines = [...lines, sub];
          const label = labelPlacement(node.angle, node.r + 12, node.x, node.y, allLines.length, 21);
          const description = topic.covered
            ? `${topic.name}: you post about this (${topic.posts.length} post${topic.posts.length === 1 ? "" : "s"}), ${node.peerCount} similar creator${node.peerCount === 1 ? "" : "s"} too.`
            : `${topic.name}: a gap. ${node.peerCount} similar creator${node.peerCount === 1 ? "" : "s"} post about it and you don't${topic.bestLikes ? `; their best post has ${formatCount(topic.bestLikes)} likes` : ""}.`;
          return (
            <g key={topic.id} transform={`translate(${node.x.toFixed(1)} ${node.y.toFixed(1)})`}
              className={`gaps-dimmable${lit(litTopics.has(topic.id))}`}>
              <g role="button" tabIndex={0} aria-pressed={selected}
                aria-label={`${description} ${selected ? "Showing its ideas; press to show all ideas." : "Press to show its ideas."}`}
                className={`gaps-topic${topic.covered ? "" : " gaps-topic-gap"}${selected ? " is-selected" : ""}`}
                onMouseEnter={() => onFocusChange({ kind: "topic", id: topic.id })}
                onMouseLeave={() => onFocusChange(null)}
                onFocus={() => onFocusChange({ kind: "topic", id: topic.id })}
                onBlur={() => onFocusChange(null)}
                onClick={() => onSelectTopic(topic.id)}
                onKeyDown={(event) => keyActivate(event, () => onSelectTopic(topic.id))}>
                <g className="gaps-pop" style={vars({ "from-x": CX - node.x, "from-y": CY - node.y, delay: `${180 + index * 70}ms` })}>
                  {!topic.covered && <>
                    <circle r={node.r * 2.2} fill={`url(#${uid}-gold)`} />
                    <circle r={node.r} className="gaps-halo" style={vars({ delay: `${1600 + index * 240}ms` })} />
                  </>}
                  <circle r={node.r + 9} className="gaps-focus-ring" />
                  <circle r={node.r + 5} className="gaps-topic-ring" />
                  <circle r={node.r} className="gaps-topic-dot" fill={topic.covered ? undefined : `url(#${uid}-leaf)`} />
                  <text textAnchor={label.anchor} className="gaps-topic-label">
                    {allLines.map((line, lineIndex) => (
                      <tspan key={lineIndex} x={label.x - node.x} y={label.firstY - node.y + lineIndex * 21}
                        className={lineIndex === allLines.length - 1 ? "gaps-topic-sub" : undefined}>{line}</tspan>
                    ))}
                  </text>
                </g>
              </g>
            </g>
          );
        })}
      </g>

      {/* The creator. */}
      <g className="gaps-pop gaps-center" style={vars({ "from-x": 0, "from-y": 0, delay: "0ms" })} aria-hidden="true">
        <circle cx={CX} cy={CY} r={AVATAR_R * 2.2} fill={`url(#${uid}-gold)`} opacity={0.7} />
        <circle cx={CX} cy={CY} r={AVATAR_R + 12} className="gaps-center-outer" />
        <circle cx={CX} cy={CY} r={AVATAR_R + 5} className="gaps-center-ring" />
        <circle cx={CX} cy={CY} r={AVATAR_R} className="gaps-center-fill" />
        {showAvatar
          ? <image href={analysis.profile.image} x={CX - AVATAR_R} y={CY - AVATAR_R} width={AVATAR_R * 2} height={AVATAR_R * 2}
            preserveAspectRatio="xMidYMid slice" clipPath={`url(#${uid}-avatar)`} onError={onAvatarError} />
          : <text x={CX} y={CY + 9} textAnchor="middle" className="gaps-center-initials">{initials(name)}</text>}
      </g>
    </svg>
  );
}
