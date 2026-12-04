// Optional GSAP helpers for creative edits (Claude Code). Load after gsap.min.js, then:
//   const tl = gsap.timeline({ paused: true });
//   const K = MotionKit(tl, document.getElementById("root"));
// Every helper schedules on `tl` at absolute seconds and is deterministic (no randomness, no timers).
window.MotionKit = function MotionKit(tl, root) {
  const unitless = new Set(["opacity", "zIndex", "fontWeight", "lineHeight", "flex", "scale"]);
  const px = (css) => Object.fromEntries(Object.entries(css).map(([key, value]) => [key, typeof value === "number" && !unitless.has(key) ? `${value}px` : value]));
  const NS = "http://www.w3.org/2000/svg";

  /** A positioned element: el("div", "card", parent, {left: 120, top: 300}, "<b>hi</b>"). */
  const el = (tag, className, parent = root, css = {}, html = "") => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    Object.assign(node.style, { position: "absolute" }, px(css));
    node.innerHTML = html;
    parent.appendChild(node);
    return node;
  };
  /** A full-frame layer visible from a to b (hard cut in and out). */
  const scene = (a, b, css = {}) => {
    const layer = el("div", "scene", root, { left: 0, top: 0, width: "100%", height: "100%", visibility: "hidden", ...css });
    tl.set(layer, { visibility: "visible" }, a);
    tl.set(layer, { visibility: "hidden" }, b - 1e-4);
    return layer;
  };
  const hide = (...nodes) => nodes.forEach((node) => gsap.set(node, { opacity: 0 }));
  /** Overshoot pop-in from `from` scale, with an optional rotation that settles at `rotate`. */
  const pop = (node, t, { duration = 0.35, from = 0.5, ease = "back.out(2)", rotateFrom = 0, rotate = 0 } = {}) => {
    hide(node);
    return tl.fromTo(node, { scale: from, rotation: rotateFrom, opacity: 0 }, { scale: 1, rotation: rotate, opacity: 1, duration, ease, immediateRender: false }, t);
  };
  const slide = (node, t, { dx = 0, dy = 40, duration = 0.4, ease = "power3.out" } = {}) => {
    hide(node);
    return tl.fromTo(node, { x: dx, y: dy, opacity: 0 }, { x: 0, y: 0, opacity: 1, duration, ease, immediateRender: false }, t);
  };
  const out = (node, t, { duration = 0.18, y = 0, ease = "power2.in" } = {}) => tl.to(node, { opacity: 0, y, duration, ease }, t);
  /** Gentle idle movement while a graphic holds, from a to b. */
  const drift = (node, a, b, { y = -7, rotation } = {}) => tl.to(node, { y, ...(rotation === undefined ? {} : { rotation }), duration: Math.max(0.2, b - a), ease: "sine.inOut" }, a);
  /** Quick 1.0 → scale → 1.0 zoom of an element (punch-in), holding for `hold` seconds. */
  const punch = (node, t, { scale = 1.08, hold = 0.9, push = 0.14, release = 0.45, origin } = {}) => {
    if (origin) tl.set(node, { transformOrigin: origin }, t);
    tl.fromTo(node, { scale: 1 }, { scale, duration: push, ease: "power3.out", immediateRender: false }, t);
    tl.to(node, { scale: 1, duration: release, ease: "sine.inOut" }, t + push + hold);
  };

  const layer = (parent = root) => {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("style", "position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible");
    parent.appendChild(svg);
    return svg;
  };
  const svgEl = (svg, tag, attributes) => {
    const node = document.createElementNS(NS, tag);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    svg.appendChild(node);
    return node;
  };
  /** A thick stroke that draws on from start to end. */
  const draw = (svg, d, t, { color = "#17141c", width = 10, duration = 0.45, fill = "none" } = {}) => {
    const node = svgEl(svg, "path", { d, fill, stroke: color, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" });
    const length = 4000;
    node.style.strokeDasharray = length;
    node.style.strokeDashoffset = length;
    tl.fromTo(node, { strokeDashoffset: length }, { strokeDashoffset: 0, duration, ease: "power2.inOut", immediateRender: false }, t);
    return node;
  };
  /** A glowing dot travelling along a polyline [[x, y], ...]. */
  const travel = (svg, points, t, { r = 13, color = "#f05a28", duration = 0.5 } = {}) => {
    const dot = svgEl(svg, "circle", { r, fill: color, cx: points[0][0], cy: points[0][1] });
    dot.style.opacity = 0;
    dot.style.filter = `drop-shadow(0 0 10px ${color})`;
    const lengths = points.slice(1).map((point, index) => Math.hypot(point[0] - points[index][0], point[1] - points[index][1]));
    const total = lengths.reduce((sum, value) => sum + value, 0) || 1;
    tl.to(dot, { opacity: 1, duration: 0.05 }, t);
    let elapsed = 0;
    points.slice(1).forEach((point, index) => {
      const span = duration * lengths[index] / total;
      tl.fromTo(dot, { attr: { cx: points[index][0], cy: points[index][1] } }, { attr: { cx: point[0], cy: point[1] }, duration: span, ease: "none", immediateRender: false }, t + elapsed);
      elapsed += span;
    });
    tl.to(dot, { opacity: 0, duration: 0.1 }, t + duration);
    return dot;
  };
  /** Words that appear one by one at their spoken times: words = [{text, start}]. */
  const typeOn = (parent, words, { className = "", gap = "0.28em" } = {}) => words.map((word) => {
    const span = document.createElement("span");
    span.className = className;
    span.style.display = "inline-block";
    span.style.marginRight = gap;
    span.textContent = word.text;
    parent.appendChild(span);
    pop(span, word.start, { from: 0.7, duration: 0.2 });
    return span;
  });

  return { el, scene, hide, pop, slide, out, drift, punch, layer, svgEl, draw, travel, typeOn };
};
