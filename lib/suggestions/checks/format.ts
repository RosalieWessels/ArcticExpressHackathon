import { finding, manual, seconds, type Check } from "@/lib/suggestions/engine";

/*
 * Sound, framing and length. The renderer keeps the source's audio, frame and timeline, so every fix here is a
 * concrete step for the creator.
 */

export const audioTrack: Check = {
  id: "audio.track",
  target: "audio",
  unavailable: (signals) => (signals.hasAudio === undefined ? "Whether the video has sound wasn't checked." : undefined),
  run: ({ signals }) => {
    if (signals.hasAudio) return {};
    return {
      findings: [finding(audioTrack, {
        severity: "high", at: null,
        title: "The video has no sound",
        detail: "Most viewers watch with sound on, and a silent reel can't be captioned from speech.",
        evidence: "No audio track in the file.",
        fix: manual("Export the clip again with its audio, or record a voiceover, then upload it again."),
      })],
    };
  },
};

export const loudness: Check = {
  id: "audio.loudness",
  target: "audio",
  unavailable: (signals) => (signals.loudnessLufs === undefined ? "Loudness wasn't measured." : undefined),
  run: ({ signals, benchmarks }) => {
    const lufs = signals.loudnessLufs!;
    const off = lufs - benchmarks.loudnessLufs;
    if (Math.abs(off) <= benchmarks.loudnessToleranceLu) return { strength: `Loudness is ${lufs} LUFS, right where feeds play it.` };
    const quiet = off < 0;
    return {
      findings: [finding(loudness, {
        severity: Math.abs(off) > 6 ? "high" : "medium", at: null,
        title: quiet ? `Too quiet: ${lufs} LUFS` : `Too loud: ${lufs} LUFS`,
        detail: quiet
          ? "Viewers will hear it noticeably quieter than the videos around it, and many won't turn it up."
          : "Platforms turn loud uploads down, and the peaks can sound harsh or clip.",
        evidence: `Integrated loudness ${lufs} LUFS; target ${benchmarks.loudnessLufs} ± ${benchmarks.loudnessToleranceLu} LUFS.`,
        fix: manual(`Normalize the audio to ${benchmarks.loudnessLufs} LUFS with a −1.5 dB true-peak limit (most editors call it "loudness normalize"; with FFmpeg: -af loudnorm=I=${benchmarks.loudnessLufs}:TP=-1.5:LRA=11), then upload it again.`),
      })],
    };
  },
};

const aspectOf = (orientation: "vertical" | "square" | "landscape") => (orientation === "vertical" ? "9:16" : orientation === "square" ? "1:1" : "16:9");

export const aspect: Check = {
  id: "framing.aspect",
  target: "framing",
  unavailable: (signals) => (signals.orientation ? undefined : "The frame size wasn't measured."),
  run: ({ signals, benchmarks, personal }) => {
    const actual = aspectOf(signals.orientation!);
    const size = `${signals.width}×${signals.height}`;
    if (actual === benchmarks.aspect) return { strength: `${size} fits the ${benchmarks.aspect} feed.` };
    const vertical = benchmarks.aspect === "9:16";
    return {
      findings: [finding(aspect, {
        severity: vertical && actual === "16:9" ? "high" : "medium", at: null,
        title: `${actual} video for a ${benchmarks.aspect} feed`,
        detail: vertical ? "On a vertical feed it shows as a small strip with empty space above and below." : "The frame doesn't match the shape you usually post.",
        evidence: `${size} (${actual}); target ${benchmarks.aspect}${personal.has("aspect") ? " (your own style)" : ""}.`,
        fix: manual(vertical
          ? "Reframe to 9:16 (1080×1920) in your phone or desktop editor, keeping the face in the upper middle, or shoot vertical next time. Then upload it again."
          : `Reframe to ${benchmarks.aspect} in your editor, then upload it again.`),
      })],
    };
  },
};

export const resolution: Check = {
  id: "framing.resolution",
  target: "framing",
  unavailable: (signals) => (signals.width && signals.height ? undefined : "The frame size wasn't measured."),
  run: ({ signals, benchmarks }) => {
    const short = Math.min(signals.width!, signals.height!);
    if (short >= benchmarks.minShortSidePx) return {};
    return {
      findings: [finding(resolution, {
        severity: short < 720 ? "medium" : "low", at: null,
        title: `Low resolution: ${signals.width}×${signals.height}`,
        detail: "It will look soft next to other videos, and platforms compress it further.",
        evidence: `Short side ${short} px; target ${benchmarks.minShortSidePx} px.`,
        fix: manual(`Export the source at ${benchmarks.minShortSidePx} px or more on the short side (1080×1920 for vertical), then upload it again.`),
      })],
    };
  },
};

export const length: Check = {
  id: "length.duration",
  target: "length",
  unavailable: (signals) => (signals.durationSeconds > 0 ? undefined : "The video's length is unknown."),
  run: ({ signals, benchmarks, personal }) => {
    const duration = signals.durationSeconds;
    const [low, high] = benchmarks.idealSeconds;
    if (duration <= benchmarks.maxSeconds) return duration >= low && duration <= high ? { strength: `${seconds(duration)} is a good length.` } : {};
    const cut = Math.round(duration - high);
    return {
      findings: [finding(length, {
        severity: duration > benchmarks.maxSeconds * 1.5 ? "high" : "medium", at: null,
        title: `Long for a short: ${seconds(duration)}`,
        detail: "Completion rate drops as length grows. Cutting the weakest part usually helps more than any effect.",
        evidence: `${seconds(duration)}; aim for ${low}–${high} s, at most ${benchmarks.maxSeconds} s${personal.has("maxSeconds") ? " (your own style)" : ""}.`,
        fix: manual(`Cut about ${cut} s: drop repeated points and the weakest example, keeping the hook and the payoff. Then upload it again.`),
      })],
    };
  },
};
