import { apply, canApply, clock, finding, manual, seconds, type Check } from "@/lib/suggestions/engine";
import { changesPerMinute, type VideoSignals } from "@/lib/suggestions/signals";

/** Every stretch with nothing changing on screen that is longer than `limit`, longest first. */
function staticStretches(signals: VideoSignals, limit: number) {
  const times = [...new Set(signals.visualEvents.map((event) => Number(event.at.toFixed(1))))]
    .filter((time) => time > 0 && time < signals.durationSeconds).sort((a, b) => a - b);
  const marks = [0, ...times, signals.durationSeconds];
  const stretches: { start: number; end: number }[] = [];
  for (let index = 1; index < marks.length; index += 1) {
    if (marks[index] - marks[index - 1] > limit) stretches.push({ start: marks[index - 1], end: marks[index] });
  }
  return stretches.sort((a, b) => (b.end - b.start) - (a.end - a.start));
}

/** Something should change on screen every few seconds: long static stretches first, then the overall rate. */
export const visualChanges: Check = {
  id: "pacing.visual-changes",
  target: "pacing",
  unavailable: (signals) => (signals.durationSeconds >= 4 ? undefined : "The video is too short to judge pacing."),
  run: ({ signals, benchmarks, personal }) => {
    const limit = benchmarks.maxStaticSeconds;
    const yours = personal.has("maxStaticSeconds") ? " (your own style)" : "";
    const broll = canApply("broll", signals);
    const stretches = staticStretches(signals, limit).slice(0, 3);
    if (stretches.length) {
      return {
        findings: stretches.map((stretch, index) => {
          const length = stretch.end - stretch.start;
          const span = `${clock(stretch.start)}–${clock(stretch.end)}`;
          return finding(visualChanges, {
            suffix: String(index + 1),
            severity: length > limit * 2 ? "high" : "medium", at: stretch.start, end: stretch.end,
            title: `${seconds(length)} with nothing changing on screen (${span})`,
            detail: "Long unchanged stretches are where viewers swipe away. Give the eye something new every few seconds.",
            evidence: `Static from ${seconds(stretch.start)} to ${seconds(stretch.end)}; target at most ${seconds(limit)}${yours}.`,
            fix: broll
              ? apply("broll", `Cut to B-roll that shows what is being said between ${clock(stretch.start)} and ${clock(stretch.end)}, and add a punch-in on a key word in that stretch.`)
              : apply("punch-ins", `Between ${clock(stretch.start)} and ${clock(stretch.end)}, add punch-ins on the key words and a graphic for the main point, so something changes at least every ${seconds(Math.min(limit, 4))}.`),
          });
        }),
      };
    }
    const rate = changesPerMinute(signals);
    if (signals.durationSeconds < 10) return {};
    if (rate >= benchmarks.changesPerMinute) return { strength: `${rate} on-screen changes a minute keeps it moving.` };
    return {
      findings: [finding(visualChanges, {
        severity: rate < benchmarks.changesPerMinute * 0.5 ? "medium" : "low", at: null,
        title: `Only ${rate} on-screen changes a minute`,
        detail: "No single stretch is dead, but the video changes less often than it should overall.",
        evidence: `${rate} changes a minute (cuts, zooms, graphics, cutaways); target ${benchmarks.changesPerMinute}${personal.has("changesPerMinute") ? " (your own style)" : ""}.`,
        fix: apply("punch-ins", `Add punch-ins on emphasized words, claims and numbers through the whole video, to reach about ${benchmarks.changesPerMinute} changes a minute.`),
      })],
    };
  },
};

/** Pauses inside the speech. The renderer can't cut time, so trimming them is the creator's job. */
export const deadAir: Check = {
  id: "pacing.dead-air",
  target: "pacing",
  unavailable: (signals) => (signals.hasAudio === false ? "The video has no audio track."
    : !signals.silences ? "Pauses weren't measured." : signals.firstSpeechAt === undefined ? "Speech timing wasn't measured." : undefined),
  run: ({ signals, benchmarks }) => {
    const speechStart = signals.firstSpeechAt!;
    const end = signals.durationSeconds;
    const pauses = signals.silences!
      .filter((pause) => pause.start > speechStart + 0.1 && pause.end < end - 0.3 && pause.end - pause.start > benchmarks.maxPauseSeconds);
    if (!pauses.length) return signals.silences!.length || signals.transcribed ? { strength: "No long pauses inside the speech." } : {};
    const total = pauses.reduce((sum, pause) => sum + (pause.end - pause.start), 0);
    const listed = pauses.slice(0, 6).map((pause) => `${clock(pause.start)} (${seconds(pause.end - pause.start)})`).join(", ");
    return {
      findings: [finding(deadAir, {
        severity: total > 2 ? "medium" : "low", at: pauses[0].start, end: pauses[0].end,
        title: `${pauses.length} pause${pauses.length === 1 ? "" : "s"} of dead air, ${seconds(total)} in all`,
        detail: "Silences longer than a breath slow the video down and give people a moment to leave.",
        evidence: `Pauses over ${seconds(benchmarks.maxPauseSeconds)} at ${listed}${pauses.length > 6 ? ", …" : ""}.`,
        fix: manual(`Cut each pause down to about 0.15 s: ${listed}. Then upload the tightened clip and edit it again.`),
      })],
    };
  },
};

/** Words per second across the speech. */
export const speechRate: Check = {
  id: "pacing.speech-rate",
  target: "pacing",
  unavailable: (signals) => (signals.words.length >= 8 ? undefined : "There isn't enough transcribed speech."),
  run: ({ signals, benchmarks }) => {
    const words = signals.words;
    const span = words.at(-1)!.end - words[0].start;
    if (span <= 0) return {};
    const rate = Number((words.length / span).toFixed(1));
    if (rate >= benchmarks.minWordsPerSecond) return { strength: `Delivery is brisk at ${rate} words a second.` };
    return {
      findings: [finding(speechRate, {
        severity: rate < benchmarks.minWordsPerSecond * 0.75 ? "medium" : "low", at: null,
        title: `Slow delivery: ${rate} words a second`,
        detail: "Short-form viewers are used to quick speech. A slightly faster clip often feels more confident.",
        evidence: `${words.length} words in ${seconds(span)}; target ${benchmarks.minWordsPerSecond} or more a second.`,
        fix: manual("Speed the clip up to 1.1–1.15x in your camera or phone editor (pitch-corrected), or re-record the lines tighter, then upload it again."),
      })],
    };
  },
};
