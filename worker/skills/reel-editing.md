# Reel editing rules

Guidance for any agent that plans or reviews a short vertical edit (Reels, TikTok, Shorts) on the Boat worker. These rules come from hands-on editing of talking-head creator reels and the feedback on them. The creator's own instructions and saved style override the defaults here, except the hard rules.

`worker/editing-rules.ts` holds the short prompt version and the code that enforces the layout rules. Keep the two in sync.

## Hard rules

1. **Never cover the face.** A graphic either fits completely in free space (usually above the head) or replaces the whole frame while the voice continues. No partial overlaps. Check per shot, because people lean and move. If it doesn't fit, shrink it or go full-screen. When the speaker looks away from the camera, a full-screen graphic or B-roll is a good choice.
2. **Stay in the safe area.** At 1080x1920, keep every graphic and caption inside x 100–930 and y ≥ 250. The right edge leaves room for the like/comment/share column and the top for the Reels header. Full-screen graphics may bleed their background, but every icon and word stays inside and ends above the caption band (y ≈ 1350). Scale the margins with the frame size.
3. **Captions are always on** for speech, including over the hook and over quoted clips. They must match the spoken words exactly. Proofread names and jargon, because Whisper mishears technical terms.
4. **No music unless a song is named.** Keep the original voice. For a beat-synced montage, cut to the named song's beats and export without the song, so the creator can add it in the app (attribution, and no copyright muting).
5. **Fact-check names.** Real people, companies, packages, versions and numbers that appear on screen must be verified. Never invent credentials or claims the footage does not support.
6. **Privacy.** Blur personal details that appear on screen: other people's names and emails (recruiters, DMs), IP addresses, API keys, addresses. Never copy them into files, plans or logs.

## Pacing and cuts

- Hook in the first 1–3 seconds: a bold, specific first-person claim or question ("I landed…", "If I had to start from zero…"). The payoff and the speaker's credibility land within the first ~5 seconds.
- Structure: hook → what the viewer gets → one-line credentials → body beats → comment-keyword CTA ("Comment START and I'll send you…").
- Use the **last complete take** of each line. Remove false starts and retakes.
- Trim dead air to ~0.15 s between phrases. Never cut inside a word.
- Make every jump cut a **soft cut**: a 2–3 frame dissolve with a matching audio crossfade, so room tone never drops out.
- Hide jump cuts with a slight punch-in (1.05–1.1x) on alternate segments, or with B-roll.
- Change something on screen every 2–5 s (a graphic, a punch-in, B-roll). Stack motion in the hook: the opening push plus a graphic, photo or short title on the first word that names the topic.
- Target 30–45 s. Watch time drops on longer reels.
- Normalise loudness to −14 LUFS integrated with a true-peak limiter.

## Captions

- Default to large, bold white sans-serif. Match the creator's references for size, weight, grouping, treatment and emphasis where the brief leaves those choices open.
- At most 3 words or ~14 characters per line, one line, centered within the safe width.
- At chest level, below the face (y ≈ 1430 of 1920), never at the top.
- Highlight the active word in one accent color (yellow `#FFD300` by default). Soft shadow or thin outline, no box unless the creator's style uses one.
- Drop Whisper's trailing commas and periods ("START," → "START"). Keep `?` and `!`.
- No captions on music-only montages.

## Graphics

- **Visual, not text.** Captions already carry the words. Tell the idea with logos, icons, photos, counters, progress bars, checkmarks and strike-throughs, not with sentences.
- Text only for names, numbers and short labels that matter.
- Every element appears **on the word that names it**. Motion is quick (0.1–0.3 s, a small overshoot pop or slide). Hard-cut between graphics.
- Keep one consistent look per reel: one card style, one accent color, one emphasis treatment.
- Bold and rounded by default: heavy type, chunky filled shapes, pills and rounded corners. No thin lines, hairline dividers, underlines or squiggles.
- No emoji in HyperFrames text. The renderer draws them as empty boxes. Use SVG icons or plain glyphs (✓ ▶ ← →).
- Use official logos (e.g. Simple Icons) instead of drawing brands by hand.
- For above-head motion graphics, follow [the animation skill](animate.md). Use the reference footage to design a card, progress strip or custom layered graphic, then time it to words in the new clip. The worker skips the overlay when the speaker's head leaves too little room.
- Minimum text size ~28 px at 1080 wide.
- Small sound effects (whoosh on entrances, pop on stickers, tick for counters) make graphics land. Keep them under the voice.

## B-roll and framing

- B-roll should show the thing being said (the code, the event, the device), not generic stock.
- Cut to the creator's uploaded B-roll while they keep talking: the clip fills the frame for 1–4.5 s over the words it illustrates, then back to the speaker. Leave the hook on the face, keep at least 1.5 s of speaker between cutaways, and let graphics and photo pop-ups have their own moments.
- Prefer clips that haven't appeared in the creator's recent reels. Viewers notice repeats.
- Skip clips with the subject eating or drinking, shot from behind, or mid-transition.
- Landscape clips in a vertical reel: fit to width over a blurred, darkened fill of the same clip. Don't crop so far that the subject is lost.
- Stabilise shaky handheld clips. Cut montages on the beat (detected onsets) when there is a song.
- HDR/HLG phone footage (BT.2020): convert with the correct input matrix before scaling or zooming, or it gets an olive cast.

## Before you deliver

Run these checks and fix any failure before uploading:

- [ ] No graphic overlaps the detected face box in any frame.
- [ ] Every graphic and caption is inside the safe area.
- [ ] A re-transcription of the cut matches the intended script, with no clipped words.
- [ ] Captions are proofread (names, jargon, numbers).
- [ ] Loudness is about −14 LUFS and nothing clips.
- [ ] The duration and the A/V sync are correct (ffprobe).
- [ ] Look at frames across the whole reel, not only the ones you changed.
