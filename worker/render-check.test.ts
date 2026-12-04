import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { layoutCheck } from "./layout-check.ts";
import { assertVisibleFootage } from "./measure.ts";
import { composition, groundTruthStyle } from "./reference-preview.ts";

const exec = promisify(execFile);

test("a black render with a white border fails only when it hides visible source footage", async () => {
  const directory = await mkdtemp(join(tmpdir(), "atelier-render-check-"));
  try {
    const source = join(directory, "source.mp4");
    const obscured = join(directory, "obscured.mp4");
    const transition = join(directory, "transition.mp4");
    const cutaway = join(directory, "cutaway.mp4");
    const makeVideo = (path: string, filter: string) => exec("ffmpeg", [
      "-v", "error", "-nostdin", "-f", "lavfi", "-i", "testsrc2=s=160x280:r=12:d=3",
      "-vf", filter, "-c:v", "libx264", "-pix_fmt", "yuv420p", path,
    ]);
    await Promise.all([
      makeVideo(source, "null"),
      makeVideo(obscured, "drawbox=color=black:t=fill,drawbox=x=6:y=78:w=148:h=83:color=white:t=1"),
      makeVideo(transition, "drawbox=color=black:t=fill:enable='between(t,0.75,1.25)'"),
      makeVideo(cutaway, "hue=h=90,negate"),
    ]);
    await assert.rejects(assertVisibleFootage(source, obscured), /nearly black.*from 0\.00 s/);
    await assertVisibleFootage(source, transition);
    await assertVisibleFootage(source, cutaway);
    await assertVisibleFootage(obscured, obscured);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("readability treats a face overlap and a held text collision as blocking", async () => {
  const layout = {
    faceCheck: { ran: true, candidates: 6, faces: 3 },
    findings: [
      { code: "text_over_face", severity: "info", selector: "#caption", time: 1 },
      { code: "content_overlap", severity: "error", selector: "#title", heldMs: 330, times: [1, 1.33] },
      { code: "content_overlap", severity: "warning", selector: "#transition", time: 2 },
    ],
  };
  const result = await layoutCheck(process.cwd(), {
    file: process.execPath, args: ["-e", `console.log(${JSON.stringify(JSON.stringify({ layout }))})`, "--"], env: {},
  }, 3);
  assert.deepEqual(result.blocking.map(({ selector }) => selector), ["#caption", "#title"]);
  assert.equal(result.faceOverlaps, 1);
  assert.equal(result.textOverlaps, 1);
  assert.equal(result.faceCheckComplete, true);
});

test("a page-wide script error blocks a creative render without an element selector", async () => {
  const report = {
    layout: { findings: [] },
    runtime: { findings: [{ code: "page_error", severity: "error", message: "Timeline initialization failed" }] },
  };
  const result = await layoutCheck(process.cwd(), {
    file: process.execPath, args: ["-e", `console.log(${JSON.stringify(JSON.stringify(report))})`, "--"], env: {},
  }, 3);
  assert.equal(result.scriptFails, true);
  assert.equal(result.blocking[0]?.message, "Timeline initialization failed");
});

test("the planned edit leaves footage visible when a caption or photo has no safe position", () => {
  const words = [{ text: "Hello", start: 0.5, end: 1 }];
  const style = { ...groundTruthStyle, punches: [], openingMotion: "none" as const };
  const photo = { file: "poster.jpg", start: 0.5, end: 1, query: "poster", source: "fixture" };
  const clear = composition(style, words, 1080, 1920, 2);
  const obstructed = composition(style, words, 1080, 1920, 2, [
    { t: 0.5, box: { x: 0, y: 0, w: 1080, h: 1920 } },
  ], [photo]);
  assert.match(clear.html, /id="caption-0"/);
  assert.doesNotMatch(obstructed.html, /id="caption-0"/);
  assert.equal(obstructed.picturesRendered, 0);
  assert.doesNotMatch(obstructed.html, /src="poster.jpg"/);
  assert.match(obstructed.faceConflicts[0], /no face-safe position/);
});
