import { apply, clock, finding, manual, seconds, type Check } from "@/lib/suggestions/engine";

/** Words that warm up instead of saying anything. Only leading ones count. */
const warmUp = new Set([
  "okay", "ok", "so", "um", "umm", "uh", "uhh", "hey", "hi", "hello", "alright", "allright", "right", "well", "guys",
  "everyone", "everybody", "yo", "welcome", "back", "and", "today", "now",
]);
const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}']+/gu, "");

/** Something should change on screen in the first seconds: a cut, a zoom, a title or a graphic. */
export const firstChange: Check = {
  id: "hook.first-change",
  target: "hook",
  unavailable: (signals) => (signals.durationSeconds > 0 ? undefined : "The video's length is unknown."),
  run: ({ signals, benchmarks, personal }) => {
    const limit = benchmarks.hookSeconds;
    const first = signals.visualEvents[0];
    if (first && first.at <= limit) return { strength: `Something changes on screen by ${seconds(first.at)}.` };
    const at = first?.at;
    // On an Atelier version, the hook title is hook.title's suggestion; this one adds the motion.
    const fix = signals.edit
      ? apply("opening-motion", `Open with a punch-in zoom and put a punch-in or graphic on the first word that names the topic, inside the first ${seconds(limit)}.`)
      : apply("hook-title", `Add a 2–4 word opening title naming the topic over the first ${seconds(limit)}, with a punch-in opening move.`);
    return {
      findings: [finding(firstChange, {
        severity: at === undefined || at > limit * 2 ? "high" : "medium",
        at: 0, end: at ?? Math.min(signals.durationSeconds, limit * 2),
        title: at === undefined ? "Nothing changes on screen at all" : `Nothing changes on screen until ${clock(at)}`,
        detail: "Viewers decide in the first second or two whether to keep watching. A still opening gives them nothing to stay for.",
        evidence: `First on-screen change: ${at === undefined ? "none" : seconds(at)}; target ${seconds(limit)} or sooner${personal.has("hookSeconds") ? " (your own style)" : ""}.`,
        fix,
      })],
    };
  },
};

/** An Atelier edit can carry a hook title; without one the opening relies on the first words alone. */
export const hookTitle: Check = {
  id: "hook.title",
  target: "hook",
  unavailable: (signals) => (signals.edit ? undefined : "Hook titles are only known for versions Atelier edited."),
  run: ({ signals }) => {
    const plan = signals.edit!.plan;
    if (plan.openingLabel.trim()) return { strength: `The hook title "${plan.openingLabel.trim()}" names the topic up front.` };
    // A graphic in the first two seconds does the same job.
    if (signals.visualEvents.some((event) => event.kind === "graphic" && event.at <= 2)) return {};
    const opening = signals.transcript[0]?.text.trim();
    return {
      findings: [finding(hookTitle, {
        severity: "medium", at: 0, end: Math.min(3, signals.durationSeconds),
        title: "No hook title on the opening",
        detail: "A short title tells muted viewers what the video is about before the first sentence finishes.",
        evidence: `Opening title: none${opening ? `; first line: "${opening.slice(0, 80)}"` : ""}.`,
        fix: apply("hook-title", opening
          ? `Add a 2–4 word opening title that names the topic, taken from the speaker's own words in the first line ("${opening.slice(0, 80)}").`
          : "Add a 2–4 word opening title that names the topic."),
      })],
    };
  },
};

/** Speech should start right away; a silent run-up loses people. */
export const lateSpeech: Check = {
  id: "hook.late-speech",
  target: "hook",
  unavailable: (signals) => (signals.hasAudio === false ? "The video has no audio track."
    : signals.firstSpeechAt === undefined ? "Speech timing wasn't measured (no transcript or silence detection)." : undefined),
  run: ({ signals, benchmarks }) => {
    const start = signals.firstSpeechAt!;
    if (start <= benchmarks.firstWordsSeconds) return { strength: `Speech starts at ${seconds(start)}, straight away.` };
    return {
      findings: [finding(lateSpeech, {
        severity: start > benchmarks.firstWordsSeconds * 2 ? "high" : "medium", at: 0, end: start,
        title: `${seconds(start)} of silence before anyone speaks`,
        detail: "The opening is the most valuable part of the video, and it is quiet.",
        evidence: `First speech at ${seconds(start)}; target ${seconds(benchmarks.firstWordsSeconds)} or sooner.`,
        fix: manual(`Trim 0:00–${clock(Math.max(0, start - 0.1))} from the start of the clip, so it opens on the first word, then upload it again.`),
      })],
    };
  },
};

/** "Okay so, hi guys" before the point. */
export const warmUpOpening: Check = {
  id: "hook.warm-up",
  target: "hook",
  unavailable: (signals) => (signals.transcribed ? undefined : "The video has no transcript."),
  run: ({ signals }) => {
    const words = signals.words;
    let lead = 0;
    while (lead < Math.min(words.length, 6) && warmUp.has(bare(words[lead].text))) lead += 1;
    const point = words[lead];
    // A single "so" before the point is a style, not a problem.
    if (!lead || !point || point.start < 0.5 || (lead === 1 && point.start < 0.8)) return {};
    const said = words.slice(0, lead).map((word) => word.text).join(" ").replace(/[.,!?;:]+$/, "");
    return {
      findings: [finding(warmUpOpening, {
        severity: point.start > 1.5 ? "high" : "medium", at: 0, end: point.start,
        title: `Opens with "${said}" before the point`,
        detail: "Warm-up words spend the hook on nothing. Start on the first word that carries the idea.",
        evidence: `"${said}" runs to ${seconds(point.start)}; the point starts on "${point.text}".`,
        fix: manual(`Trim the clip to start at ${clock(Math.max(0, point.start - 0.05))}, on "${point.text}", then upload it again.`),
      })],
    };
  },
};
