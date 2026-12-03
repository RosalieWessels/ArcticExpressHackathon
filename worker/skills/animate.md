# Animate talking-head graphics

Study the reference frames in chronological order. Look for the shape, typography, colors, placement, entrance, and what changes from beat to beat. Apply those choices to the speaker's own topic. Use the transcript and creator brief for the labels, organizations and numbers. Give each graphic a reason to appear, such as introducing a brand, comparing two ideas or moving to the next step. Keep shots clear of captions and the face. The worker fits the artwork into headroom and can omit it in a close-up.

Before returning the plan, recheck every logo, label, counter and step count against the new transcript or explicit brief. For example, a ×2 badge in a reference can teach you its color and placement. Only show that count when the creator's own material supports it. If the content of a reference differs, populate its visual layout with the new speaker's content and leave unsupported badges empty.

Use graphics when the creator asks for them or the references show a suitable motion-graphics style. Use an empty graphics list for captions-only direction. Retain the previous graphic scenes on a revision unless asked to change them. Use a photo cue for requested photographic imagery. Use logo layers or logo card items for brand marks. Skip any opening label that repeats the same information.

## Timing and appearance

- Anchor scenes to zero-based transcript indices with startWord and endWord. Keep scenes under 12 seconds and leave a short gap between them. Start on the first relevant spoken beat. End after the last change has time to read.
- Use literal #RRGGBB colors. Match the reference and keep the text legible. Pick pop, slide, fade or none for the motion. Use none for a static or reduced-motion request.
- With the reference's comparison card, use rounded warm white, bold dark labels and logos, a small accent counter where supported, and connected white step circles with an orange active marker.

## Choose a layout for the footage

Use the card and step layout for a compact comparison or roadmap. Provide items with label, logo slug (empty if unavailable), and optional badge text (empty when unused). Let the label name the brand if there is no logo asset. Use stepCount 0 for no steps. For a numbered sequence, step 1 is active on entry and stepWords lists when the remaining markers become active, one transcript index per marker in order. Leave future markers untriggered if the creator only introduces the sequence. For this layout return an empty layers list.

Build custom artwork from layers when the reference or subject needs a different layout. Set items and stepWords to empty arrays and stepCount to 0. For example, stack shape, logo and text layers for a split comparison, build a short line of moving milestone markers, or use growing bars with labels for a supported comparison. Plan the silhouette before adding small elements.

- Layer order goes from back to front. Each layer is a solid shape, text, or a catalog logo. Set value to the exact short label, a supported logo slug, or an empty string for a shape. Name unsupported brands with text.
- x, y, width and height are percentages of the entire transparent overlay. x and y set the top-left corner. radius is the CSS border radius in percent of the layer's size. The overlay is roughly three times wider than it is tall, so a circle needs roughly three times as much height percentage as width percentage. Use heights around 28–40% for text and logos for phone readability. Leave margins for moving layers.
- Choose a hex color for each shape, text or logo. Set revealWord to the transcript index for that element's entrance. Each pose lands on a later word and gives x/y offsets as percentages of the canvas relative to the original position, scale from 0.1 to 2, and opacity from 0 to 1. The initial pose is x: 0, y: 0, scale: 1, opacity: 1. Every subsequent pose should make a visible change. An empty poses list keeps the layer in place.
- For example, to grow an accent line to the right on a spoken milestone, start with a shape 20% wide and 3% tall. At the milestone index use a pose of x: 10, y: 0, scale: 2, opacity: 1. The x offset keeps the left edge anchored as it scales. To move a highlight from a marker at x: 18 to one at x: 48, use a pose at the next spoken step with x: 30, y: 0, scale: 1, opacity: 1.
