"use client";

import { useState } from "react";
import { Check, Copy, Film, ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** A real brief that made one of our best reels: what was uploaded, and the instructions word for word. */
const exampleInstructions = `Edit this talking video into a vertical short-form reel (Instagram Reels / TikTok), about 40 seconds. The speaker talks to camera throughout. Add word-by-word captions in the speaker's style and keep cuts fast. Follow the script and visuals below in order, one beat per spoken line.

1. "I'm doing my master's in statistics, and statistically speaking, your friends are more popular than you."
Show the speaker on camera. Add a large hook text overlay: "your friends are more popular than you".

2. "It's called the friendship paradox, and here is how it works."
Show a big title overlay: "the friendship paradox".

3. "So imagine a school where one person is friends with almost everyone, and most others only have a few friends."
Keep the speaker visible and show friendship graph image 1 above or beside them.

4. "That one popular person shows up on almost every friend list, while someone with two friends only shows up on two."
Keep the speaker visible and show friendship graph image 2.

5. "So when you look at your friends, you're way more likely to land on the popular people, just because they're on everyone's list."
Keep the speaker visible and show friendship graph image 3.

6. "Which means that on average your friends have more friends than you. If you can't believe it, here is the math behind it."
Keep the speaker visible and show the math derivation image (fp_derivation) on screen.

7. "And when researchers looked at Facebook, they found that 93% of users were less popular than their friends."
Keep the speaker visible and show a screenshot of the Facebook study above them, with "93%" highlighted.

8. "I also simulated a network of 1,000 people, and almost 9 out of 10 people were less popular than their friends."
Keep the speaker visible and show the simulation results plot on screen.

9. "So follow for more!"
End on the speaker on camera with a short "follow for more" overlay.

General rules: never cover the speaker's face with overlays, keep text inside the safe area for Reels, and do not add music that drowns out the voice.`;

const images = [
  { src: "/examples/friendship-paradox/graph-1.jpg", label: "Graph 1" },
  { src: "/examples/friendship-paradox/graph-2.jpg", label: "Graph 2" },
  { src: "/examples/friendship-paradox/graph-3.jpg", label: "Graph 3" },
  { src: "/examples/friendship-paradox/derivation.jpg", label: "fp_derivation" },
];

const whyItWorks = [
  "It quotes every spoken line, so each visual lands on the right words.",
  "Each beat says exactly what's on screen, naming the image to use.",
  "It ends with rules for the whole video: the face stays clear, text stays in the safe area, the voice stays on top.",
];

export function ExampleBrief() {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(exampleInstructions);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="mt-1.5 font-medium text-cobalt underline decoration-cobalt/30 underline-offset-4 hover:decoration-cobalt">
          See an example
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[88dvh] gap-0 overflow-y-auto p-0 sm:max-w-2xl">
        <DialogHeader className="border-b border-border px-5 pb-4 pt-5 text-left sm:px-6">
          <DialogTitle className="font-display text-[1.5rem] font-normal leading-tight">The friendship paradox</DialogTitle>
          <DialogDescription>
            A 40-second explainer reel. These uploads and these instructions made one of our best edits.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 px-5 py-5 sm:px-6">
          <section aria-labelledby="example-uploads">
            <h3 id="example-uploads" className="text-sm font-semibold">What was uploaded</h3>
            <ul className="mt-2 grid gap-1.5 text-sm">
              <li className="flex items-center gap-2"><Film size={15} className="text-muted-foreground" aria-hidden="true" />One 40-second talking-head take, as a clip</li>
              <li className="flex items-center gap-2"><ImageIcon size={15} className="text-muted-foreground" aria-hidden="true" />Four pictures, as images</li>
            </ul>
            <ul className="mt-3 grid grid-cols-4 gap-2">
              {images.map((image) => (
                <li key={image.src} className="grid gap-1">
                  <span className="grid aspect-square place-items-center overflow-hidden rounded-md border border-border bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={image.src} alt="" className="size-full object-contain" loading="lazy" />
                  </span>
                  <span className="truncate text-center text-xs text-muted-foreground">{image.label}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="example-instructions">
            <div className="flex items-center justify-between gap-3">
              <h3 id="example-instructions" className="text-sm font-semibold">The instructions</h3>
              <Button type="button" variant="outline" onClick={() => void copy()} className="min-h-8 px-2.5 text-xs">
                {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="mt-2 whitespace-pre-wrap rounded-md border border-border bg-[#fbfaf7] px-3.5 py-3 text-[0.8125rem] leading-relaxed text-foreground">
              {exampleInstructions}
            </p>
          </section>

          <section aria-labelledby="example-why">
            <h3 id="example-why" className="text-sm font-semibold">Why it works</h3>
            <ul className="mt-2 grid gap-1.5 pl-4 text-[0.8125rem] leading-relaxed text-muted-foreground [list-style:disc] marker:text-[#c9bfad]">
              {whyItWorks.map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
