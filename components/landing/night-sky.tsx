"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/*
  Night sky: CSS gradient, a canvas of stars, and a WebGL aurora.
  The aurora renders at half resolution (it is soft by nature), pauses when off-screen or the tab is hidden,
  and draws a single still frame for people who prefer reduced motion. Without WebGL it falls back to CSS bands.
*/

const VERTEX = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const FRAGMENT = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform float uSeed;
uniform float uGain;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.02 + vec2(11.7, 5.3);
    a *= 0.5;
  }
  return v;
}

// One aurora curtain: a wavy, crisp lower edge, a soft fade upwards, vertical rays and bright patches.
vec3 curtain(vec2 uv, float base, float scale, float speed, float seed, float strength) {
  float t = uTime * speed;
  float x = uv.x * scale + seed * 3.1;
  // Folded lower edge: a slow sweep, a shorter fold and noise, so the band never reads as a straight stripe.
  float edge = base
    + (fbm(vec2(x * 1.1, t * 0.07 + seed)) - 0.5) * 0.30
    + sin(x * 2.3 + t * 0.22 + seed) * 0.05
    + sin(x * 0.9 - t * 0.12) * 0.07;
  float d = uv.y - edge;
  float height = 0.14 + 0.26 * fbm(vec2(x * 0.5 + 4.0, t * 0.04 + seed));
  float body = smoothstep(-0.022, 0.008, d) * exp(-max(d, 0.0) / height * 2.2);

  float warp = fbm(vec2(x * 0.7, t * 0.1 + seed * 2.0));
  float rays = noise(vec2(x * 16.0 + warp * 7.0, t * 0.5 + seed));
  rays = 0.28 + 0.72 * rays * rays;
  rays *= 0.72 + 0.56 * noise(vec2(x * 55.0 + warp * 12.0, t * 0.25));

  float patch = smoothstep(0.3, 0.72, fbm(vec2(x * 0.22 - t * 0.02, seed * 1.7)));
  float haze = exp(-abs(d) * 9.0) * 0.08 * patch;
  float intensity = (body * rays * patch + haze) * strength;

  float h = clamp(d / (height * 1.8), 0.0, 1.0);
  vec3 col = mix(vec3(0.30, 1.0, 0.60), vec3(0.16, 0.78, 0.86), smoothstep(0.05, 0.5, h));
  col = mix(col, vec3(0.62, 0.38, 0.98), smoothstep(0.5, 1.0, h) * 0.85);
  col += vec3(0.55, 0.7, 0.55) * exp(-abs(d) * 90.0) * 0.6 * patch;
  return col * intensity;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes.y;
  vec3 c = vec3(0.0);
  c += curtain(uv, 0.62, 1.3, 0.45, uSeed + 1.0, 1.35);
  c += curtain(uv, 0.76, 2.0, 0.6, uSeed + 4.0, 0.8);
  c += curtain(uv, 0.52, 0.85, 0.3, uSeed + 8.0, 0.6);
  c *= smoothstep(0.06, 0.34, uv.y) * uGain;
  c = 1.0 - exp(-c * 1.7);
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
}
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const starColors = ["255,255,255", "222,232,255", "255,244,226", "205,222,255"];

function drawStars(canvas: HTMLCanvasElement, seed: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  const random = mulberry32(seed);
  const count = Math.round((width * height) / 1700);
  for (let i = 0; i < count; i++) {
    const x = random() * width;
    const y = Math.pow(random(), 1.35) * height; // denser towards the zenith
    const fade = 1 - y / height;
    const bright = random() < 0.018;
    const radius = bright ? 0.9 + random() * 0.8 : 0.25 + random() * 0.65;
    const alpha = (bright ? 0.85 : 0.25 + random() * 0.55) * (0.35 + 0.65 * fade);
    const color = starColors[Math.floor(random() * starColors.length)];
    if (bright) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 5);
      glow.addColorStop(0, `rgba(${color},${alpha * 0.45})`);
      glow.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius * 5, y - radius * 5, radius * 10, radius * 10);
    }
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${color},${alpha})`;
    ctx.fill();
  }
}

export function NightSky({ variant = "hero" }: { variant?: "hero" | "closing" }) {
  const auroraRef = useRef<HTMLCanvasElement>(null);
  const starsRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);
  const seed = variant === "hero" ? 7 : 19;

  useEffect(() => {
    const canvas = starsRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => drawStars(canvas, seed));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [seed]);

  useEffect(() => {
    const canvas = auroraRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power" });
    const vertex = gl && compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = gl && compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl?.createProgram();
    if (!gl || !vertex || !fragment || !program) {
      setFallback(true);
      return;
    }
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(program, "uRes");
    const uTime = gl.getUniformLocation(program, "uTime");
    gl.uniform1f(gl.getUniformLocation(program, "uSeed"), seed);
    // The hero sky is darker, so the screen-blended aurora needs more light to read as strongly.
    gl.uniform1f(gl.getUniformLocation(program, "uGain"), variant === "hero" ? 1.45 : 1.0);

    const scale = 0.5;
    const resize = () => {
      const width = Math.max(1, Math.round(canvas.clientWidth * scale));
      const height = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.uniform2f(uRes, width, height);
    };
    const render = (seconds: number) => {
      resize();
      gl.uniform1f(uTime, seconds);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let visible = true;
    let frame = 0;
    const start = performance.now() - 40_000; // start mid-motion rather than from a flat first frame
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (visible && !document.hidden) render((now - start) / 1000);
    };
    const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    intersection.observe(canvas);
    const resizeObserver = new ResizeObserver(() => reduceMotion && render(40));
    resizeObserver.observe(canvas);
    if (reduceMotion) render(40);
    else frame = requestAnimationFrame(loop);

    // Only stop the loop here. Forcing the context lost would break React's dev double-mount,
    // which reuses the same canvas and therefore the same context.
    return () => {
      cancelAnimationFrame(frame);
      intersection.disconnect();
      resizeObserver.disconnect();
    };
  }, [seed, variant]);

  const skyArea = variant === "hero" ? "inset-x-0 top-0 h-[80%]" : "inset-x-0 bottom-0 h-[78%]";

  return (
    <div aria-hidden="true" className={cn("sky", variant === "closing" && "sky-closing")}>
      <canvas ref={starsRef} className={cn("sky-stars-canvas absolute", skyArea)} />
      {fallback ? (
        <div className={cn("absolute", skyArea)}>
          <div className="aurora-band a" />
          <div className="aurora-band b" />
          <div className="aurora-band c" />
        </div>
      ) : (
        <canvas ref={auroraRef} className={cn("aurora-canvas absolute", skyArea)} />
      )}
      <div className="sky-grain" />
    </div>
  );
}
