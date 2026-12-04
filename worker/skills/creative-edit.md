# Creative edit: you are the editor

You write the whole edit as a HyperFrames composition (`index.html` in this folder). The worker renders it over the creator's footage and adds the original audio afterwards. You have full creative freedom: captions, motion graphics, stickers, photo and B-roll cutaways, zooms and punch-ins, color grade, frames and layouts. Anything HTML, CSS, SVG and GSAP can draw is allowed.

**The goal is to copy the style of the reference video(s) as closely as possible**, following the beat script in `EDIT.md`. The beat script decides *what* appears on each spoken line (one visual per line, one at a time); the references decide *how* it looks and moves. Be as bold as the references in motion, type and polish. Never get there by stacking: two overlays fighting for the same space, or text on top of text or images, is a worse miss than a calm moment. A viewer should believe the same editor cut both videos. Copy the look and the motion, not the content: the words, names and numbers come from the new transcript. Where the references show nothing (or there are none), use the house style below.

## Workflow

Follow these steps in order, and keep going until the review passes. Use your time on the edit. The job has a hard deadline, given in `EDIT.md`.

1. **Read `EDIT.md`.** It has the facts for this job: size, length, brief, files, transcript and face track.
2. **Study the references.** Each reference has contact sheets in `references/ref-N/`. Each sheet is 4×3 frames, 0.5 s apart, read left to right and top to bottom. Look at all of them.
   - Then pull full-size frames with ffmpeg at the moments that matter: `ffmpeg -v error -ss 3.2 -i references/ref-1.mp4 -frames:v 1 /tmp/f.jpg`.
   - For motion, pull frames at 10–15 fps around an entrance or transition: `-ss 3.0 -t 0.8 -vf fps=15,scale=360:-2,tile=6x2`. That shows the ease, the overshoot, the direction and the duration.
   - HyperFrames measures videos too:
     - `bin/hf measure events references/ref-1.mp4 --map`: when things appear, change and cut;
     - `bin/hf measure cuts …`;
     - `bin/hf measure curve …`: an element's move, with its closest GSAP ease and overshoot;
     - `bin/hf measure ink …`: text bounds and size in a region;
     - `bin/hf measure look …`: the color grade.

     Run `bin/hf measure <command> --help` for each command's options.
   - Measure, don't guess:
     - captions: px size relative to frame width, y position, font look, weight, case, colors, stroke, shadow, box, words per chunk, per-word animation, highlight color, and hierarchy (are some lines or words much bigger or another color than the rest, and which words get that);
     - overlays: what kinds, where they sit, size, corner radius, shadow, rotation, palette, fonts, and whether several cards build up into one board or collage (how many, the layout, the order they appear);
     - entrances and exits: type, duration, ease;
     - holds, and how often the screen changes;
     - zoom and punch-in rhythm, B-roll cutaways, color grade, borders or frames, emoji and stickers.
3. **Write `STYLE_NOTES.md`.** This is a precise spec of the reference style with measured numbers. Every later choice must trace back to it. List what the references do *not* show, too.
4. **Write `PLAN.md`.** Follow the beat script in `EDIT.md` line by line: keep its visual for each line, its assets and its on-screen words, and don't add overlays it doesn't have (a punch-in on a speaker line is fine). Only change a beat when it would break a hard rule, and say why in PLAN.md. Go beat by beat through the transcript. For each beat, give what appears on screen and at which word time, its size and position (clear of the face), and how it enters, holds and exits. The beat script already reflects the **measured overlay target** in `EDIT.md`; use the target for the look and timing of each overlay (kinds, positions, time on screen), not to add more. Use the reference's own events (`references/overlays-N.json`) and example sheets (`references/overlay-examples-N.jpg`) as the catalog to copy. With no measurements, match the references' number of visual changes per 10 s.
5. **Build `index.html`.** You may start from `starter.html`, a working baseline with captions, face-safe placement and punch-ins, or write your own. `motion-kit.js` has optional GSAP helpers. Copy helpers in or load the file.
6. **Review against the reference.** Run `bin/snap 0.4,2.1,5.8` with every beat's time, comma-separated. It renders those exact frames of your composition into `review/`, as `review/sheet.jpg` plus one PNG per time. Read them, and put them next to reference frames of the same kind of moment.
   - Fix anything that does not look like the reference: size, font, weight, color, position, density or motion.
   - Check every overlay against the face box in `faces.json` at that time.
   - Do at least two review rounds. Check motion by snapping 3–4 times through one entrance.
7. **Write `sfx.json`** (unless `EDIT.md` says no sound effects): one short sound on each visible action, timed to the frame it lands, from the list in `EDIT.md`. A pop for a photo or card popping in, a woosh for a fly-in or cut, a ding for a reveal, and so on, like the creator's own edits. Keep gains 0.3–0.5 so the voice stays on top.
8. **Run `bin/check`, then `bin/hf lint`.** `bin/check` must report no script errors, missing files, or overlapping or unreadable text, and lint no errors. Run it again after every script change: one exception leaves every element on screen for the whole video; fix and re-run until they do. Leave the final `index.html` in this folder, then reply with a short summary of the style you matched.

## Composition contract (HyperFrames 0.10.8; breaking it fails the render)

- **Root:** `<div id="root" data-composition-id="root" data-start="0" data-duration="D" data-width="W" data-height="H">`, with the exact values from `EDIT.md`. The page body is exactly W×H.
- **Footage:** keep `<video id="footage" class="clip" src="opening.mp4" muted playsinline data-has-audio="false" data-start="0" data-duration="D" data-track-index="0">` for the full length.
  - The voice is muxed back from `opening.mp4` on the same clock, so never retime, cut or reorder the footage, or speech goes out of sync. On talking heads the worker has already cut out the dead air: `EDIT.md` lists the jump cuts to cover.
  - You may scale or move it (zooms, punch-ins, reframing), color-grade it with CSS `filter`, put it inside a frame, or cover it completely for a while.
- **Other video and timed images:** every `<video>` needs `class="clip"`, `muted`, `playsinline`, `data-start`, `data-duration` and a unique `data-track-index`. A clip plays from its own start at `data-start`.
  - To start inside a B-roll clip, trim it first with ffmpeg into `broll/` (`-ss`, `-frames:v`, `-an`, scaled and cropped to W×H, `fps=30`).
  - Stacking order is CSS `z-index`.
- **One timeline:** a single paused GSAP timeline registered as `window.__timelines = window.__timelines || {}; window.__timelines.root = tl;`. Load GSAP with `<script src="gsap.min.js"></script>`.
  - Everything visual is driven by that timeline at absolute times in seconds.
  - Show and hide with `tl.set(el, {visibility: …}, t)` or opacity tweens.
  - Use `immediateRender: false` on every `fromTo` that starts after 0.
- **Deterministic only:**
  - No `Math.random`, `Date`, `requestAnimationFrame`, timers, `onUpdate` text counters or network.
  - Draw a counter as one element per number.
  - Every file must be local in this folder (fonts in `fonts/`, use `@font-face`). Remote URLs are rejected.
- **Text:** spell names exactly as spoken in the transcript. Never invent facts, numbers or brands. Avoid emoji glyphs (there is no emoji font); draw them as SVG.

## Patterns to copy when the references use them

- **Photo and diagram boards:** 2–4 framed cards (photos, charts, diagrams, screenshots) that build up one by one above the head on the words that name them, then stay together while that topic lasts and leave together. Copy the reference's layout (a 2×2 grid, a row, a fanned stack), card frame and overlap. Get images with `bin/photo "<what it shows>"` (add "diagram", "chart", "graph" or "photo" to the query) and look at every candidate before using it. Show charts and diagrams whole (`fit: "contain"` on a white card); crop only photos. When no image fits, draw the diagram, chart or icon yourself in SVG. `MotionKit` has `card` and `board` helpers.
- **Two-tier captions:** lead-in words small and white in one or two lines, then the key phrase on its own line much bigger and in the accent color (for example "THIS IS EXACTLY / HOW I'D SPEND" small, "THOSE 30 DAYS" big and yellow). Pick the key phrase per chunk: numbers, names, the claim. Copy the size ratio, colors, case and spacing from the reference.

## Hard rules

- **Every word on screen must be readable.**
  - One caption system only: if you write your own captions, delete the starter's. Hide each caption chunk before the next one shows; never two chunks at once.
  - Text never sits on other text. Overlay text gets its own zone, clear of the captions and of other overlays.
  - No text printed straight over a photo, card, screenshot or busy footage: put it beside the image, or on its own solid or strongly shaded backing.
  - A new overlay in a zone replaces the one there (cut or exit first); don't stack a third layer on top. A decorative title behind cards must not peek out half-covered.
  - `bin/check` enforces this; it must pass.

- **Keep uploaded video visible.** Use the speaker footage until a cut to an uploaded B-roll clip, then return to the speaker at the end of the cutaway. The face can be absent on B-roll. An image, title, graphic, or empty frame should never replace the video. For framed B-roll, keep its backing and border hidden until the clip starts, and hide them when it ends. Check a frame just before and after each cut.
- **Keep text and overlays clear of faces.** Use `faces.json` for the speaker and check the actual B-roll frames for faces there. If a graphic or photo card will not fit, shrink it or leave it out. Treat text over a face reported by `bin/check` as a defect.
- **Platform safe area:** keep text and important graphics inside x 9%–86% of the width and y ≥ 13% of the height. Captions sit above the bottom 22%. A full-screen background may bleed.
- **Captions on every spoken word**, styled like the reference's captions (or the house style). Captions never cover the face.
- **The opening 0–2 s must hook:** motion plus a visual on the first word that names the subject, as the reference opens.
- **Bold and rounded unless the reference clearly shows otherwise:** heavy type, filled shapes, strokes at least 6 px at 1080 wide, no hairlines or thin squiggles. Keep text readable on a phone.

## House style (only where the references don't decide)

Taken from the creator's best hand-made edits:

- **Captions:** Poppins Bold or ExtraBold, about 100–120 px at 1080 wide, at most 3 words and 12–16 characters per chunk, centered at about 72–75% of the height. White, with the active word `#FFD300`. Soft dark drop shadow (`0 4px 24px rgba(0,0,0,.45), 0 2px 6px rgba(0,0,0,.35)`), no box.
- **Visual first:** tell each line with icons, small SVG mechanisms, photo cards and motion, not text panels. The captions already carry the words, so don't repeat them as big overlay text. Text on graphics is for names that matter and short stickers ("$540", "189 total!").
- **Timing:** everything is narration-synced. Each element appears on the word that names it, and a scene has 3–8 timed beats. A new overlay every 2–5 s, with a hard cut between overlays. Builds go left to right, about 0.4 s apart.
- **Physical feel:**
  - entrances: overshoot (`back.out(1.6–2.5)`, 0.3–0.4 s) from scale 0.4–0.6, often with a small rotation that settles;
  - while holding: a gentle idle drift (`sine.inOut`, y −6 to −8 px);
  - exits: quick (0.12–0.2 s fade, or a `power2.in` fly-off);
  - rotations: cards 2–5°, stickers ±6–8°, panels ±1–1.5°.
- **Look:**
  - white cards (`#fafaf7`, radius 28–34 px, shadow `0 20px 50px rgba(0,0,0,.32)`), white pills with a colored dot;
  - photo cards with a 6–7 px white border, rotated;
  - one yellow italic serif emphasis word (DM Serif Display Italic, `#f4e24a`, about 110–120 px, entering from scale 0.6 and rotation −6° to rotation −3°);
  - palette: orange `#f05a28`, ink `#17141c`, yellow `#f4e24a`, green `#2fbf71`, red `#e5484d`, blue `#196bde`.
- **Camera:** punch-ins of 1.05–1.12× on emphasized words and new points, easing back over about 1–1.5 s. A slow push-in in the hook.
- **Photos:** framed cards that pop up beside or above the head (never full frame like B-roll), with an overshoot pop, a slight tilt and a gentle drift. Frame them like the references do: border width and color, corner radius, shadow, tilt. Without photos in the references, use a white 8–10 px border, radius about 28 px and a strong soft shadow.
- **B-roll:** full frame for 1.5–3 s over the words it shows, with captions still on. Fit landscape clips over a blurred fill instead of cropping away the subject. Use each provided clip at least once when it fits.
- **Placement:** above the head in talking-head shots, only as far down as the top of the face allows. Measure it per shot.
