import { apply, clock, finding, type Check } from "@/lib/suggestions/engine";

/*
 * Checks on what Atelier put into the edit, read from the version's saved plan. Every fix here is something a
 * revision can change.
 */

const planOnly = (signals: { edit?: unknown }) => (signals.edit ? undefined : "Caption and overlay settings are only known for versions Atelier edited.");

export const captionReadability: Check = {
  id: "captions.readability",
  target: "captions",
  unavailable: planOnly,
  run: ({ signals, benchmarks }) => {
    const plan = signals.edit!.plan;
    const findings = [];
    if (!benchmarks.readableCaptionScales.includes(plan.scale)) {
      findings.push(finding(captionReadability, {
        suffix: "size", severity: "medium", at: null,
        title: `Captions are ${plan.scale}, small on a phone`,
        detail: "Most people watch muted at first. Captions they have to squint at get skipped.",
        evidence: `Caption size: ${plan.scale}; readable sizes: ${benchmarks.readableCaptionScales.join(" or ")}.`,
        fix: apply("captions", "Make the captions prominent and bold, keep at most 3 words per line, and keep them clear of the face."),
      }));
    }
    if (plan.weight === "medium") {
      findings.push(finding(captionReadability, {
        suffix: "weight", severity: "low", at: null,
        title: "Caption type is light",
        detail: "Thin type breaks up over busy footage after compression.",
        evidence: "Caption weight: medium; bold or heavy reads better.",
        fix: apply("captions", "Set the caption weight to bold or heavy, with a soft shadow or outline for contrast."),
      }));
    }
    if (plan.captions === "phrase" && signals.words.length / Math.max(1, signals.durationSeconds) > 2.5) {
      findings.push(finding(captionReadability, {
        suffix: "highlight", severity: "low", at: null,
        title: "Fast speech with whole-phrase captions",
        detail: "When speech is quick, a highlight on the active word helps people keep their place.",
        evidence: `Caption mode: phrase; speech ${(signals.words.length / signals.durationSeconds).toFixed(1)} words a second.`,
        fix: apply("captions", "Switch the captions to an active-word highlight in one accent colour."),
      }));
    }
    return findings.length ? { findings } : { strength: `Captions are ${plan.scale} and ${plan.weight}, easy to read.` };
  },
};

/** Words that ask the viewer to do something. */
const askWords = /\b(follow|comment|save|share|subscribe|link|dm|message me|let me know|tell me|check out|part \d|part two|sign up|download|try it|bio)\b/i;

export const callToAction: Check = {
  id: "story.call-to-action",
  target: "story",
  unavailable: (signals) => (signals.transcribed && signals.durationSeconds >= 10 ? undefined : "No transcript to check the ending against."),
  run: ({ signals, benchmarks }) => {
    const windowStart = signals.durationSeconds - benchmarks.ctaWindowSeconds;
    const ending = signals.transcript.filter((line) => line.end >= windowStart);
    const graphicAsk = (signals.edit?.plan.graphics ?? []).some((cue) => cue.items.some((item) => askWords.test(item.label))
      || (cue.layers ?? []).some((layer) => layer.kind === "text" && askWords.test(layer.value)));
    if (ending.some((line) => askWords.test(line.text)) || graphicAsk) return { strength: "It ends by asking viewers to act." };
    const last = signals.transcript.at(-1)!;
    return {
      findings: [finding(callToAction, {
        severity: "low", at: last.start, end: last.end,
        title: "The ending doesn't ask for anything",
        detail: "A clear ask at the end (follow, comment a keyword, save) turns a view into a follower or a comment.",
        evidence: `No ask in the last ${benchmarks.ctaWindowSeconds} s; last line: "${last.text.slice(0, 80)}".`,
        fix: apply("graphics", `Add a call-to-action pill over the last line at ${clock(last.start)} that fits what is said (for example a comment keyword or "Follow for more"). Do not add words to the captions.`),
      })],
    };
  },
};

export const unusedBroll: Check = {
  id: "visuals.unused-broll",
  target: "visuals",
  // A static stretch already asks for B-roll at the exact moment it is needed.
  supersededBy: ["pacing.visual-changes"],
  unavailable: (signals) => (signals.edit && signals.brollAvailable > 0 ? undefined : "No B-roll in the project."),
  run: ({ signals }) => {
    const plan = signals.edit!.plan;
    const used = plan.cutaways?.length ?? 0;
    const reported = signals.edit!.broll;
    if (used && (!reported || reported.used >= Math.min(reported.sent, 1))) return { strength: `${used} B-roll cutaway${used === 1 ? "" : "s"} break up the talking head.` };
    return {
      findings: [finding(unusedBroll, {
        severity: "medium", at: null,
        title: `${signals.brollAvailable} B-roll clip${signals.brollAvailable === 1 ? "" : "s"} uploaded, none in the edit`,
        detail: "Showing what you talk about holds attention better than the talking head alone.",
        evidence: `B-roll in the project: ${signals.brollAvailable}; cutaways rendered: ${reported?.used ?? used}.`,
        fix: apply("broll", "Cut to the uploaded B-roll where the speaker talks about what each clip shows, 1–4 s each, after the hook."),
      })],
    };
  },
};
