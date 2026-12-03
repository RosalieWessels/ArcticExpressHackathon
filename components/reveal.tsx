"use client";

import { useEffect, useRef, type CSSProperties, type ElementType, type HTMLAttributes } from "react";

/*
  Scroll-triggered entrance. Elements "fall in": they settle downwards into place out of a soft blur, like snow.
  - fall: default, for text and small blocks
  - rise: for large surfaces that sit on the ground (the studio window)
  - line: masked headline line that drops into its slot (wrap the text in an inner <span>)
  - draw: a line that draws itself from the left
  - fade: opacity only
  Content is only hidden once the inline script in the root layout has added `reveal-ready` to <html>,
  so nothing disappears if JavaScript fails. Reduced motion turns movement into a plain fade.
*/

type Variant = "fall" | "rise" | "line" | "draw" | "fade";

let observer: IntersectionObserver | undefined;
function sharedObserver() {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-visible");
        observer?.unobserve(entry.target);
      }
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
  );
  return observer;
}

type RevealProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  variant?: Variant;
  /** Delay in milliseconds, for staggering siblings. */
  delay?: number;
  /** Play on page load instead of waiting to be scrolled into view (for hero elements below the fold). */
  eager?: boolean;
};

export function Reveal({ as: Tag = "div", variant = "fall", delay = 0, eager = false, style, ...props }: RevealProps) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (eager) {
      // Next frame, so the hidden starting state is painted first and the transition runs.
      const frame = requestAnimationFrame(() => element.classList.add("is-visible"));
      return () => cancelAnimationFrame(frame);
    }
    const io = sharedObserver();
    io.observe(element);
    return () => io.unobserve(element);
  }, [eager]);

  return <Tag ref={ref} data-reveal={variant} style={{ ...style, "--reveal-delay": `${delay}ms` } as CSSProperties} {...props} />;
}
