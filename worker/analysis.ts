// Media analysis shared by the Claude-directed previews: a trimmed opening,
// a Faster-Whisper transcript and per-frame face boxes. Everything runs in
// one job-scoped Python environment inside the Boat VM.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Box, FaceSample } from "./editing-rules.ts";
import { hasPreparedRuntime, runtimeHome } from "./runtime.ts";

const exec = promisify(execFile);
const pythonPackages = ["faster-whisper==1.2.1", "opencv-python-headless==4.10.0.84"];

// OpenCV Zoo's YuNet face detector (MIT). The hash pins the exact file.
const faceModelUrl = "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx";
const faceModelSha256 = "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4";

export interface Word { start: number; end: number; text: string }

const transcription = `
import json
import sys
import wave
import numpy as np
from faster_whisper import WhisperModel

with wave.open(sys.argv[1], "rb") as wav:
    samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float32) / 32768.0
model = WhisperModel("tiny.en", device="cpu", compute_type="int8", cpu_threads=2)
segments, _ = model.transcribe(samples, language="en", word_timestamps=True, beam_size=3)
print(json.dumps([
    {"start": round(word.start, 3), "end": round(word.end, 3), "text": word.word.strip()}
    for segment in segments for word in (segment.words or []) if word.word.strip()
]))
`;

// Samples the video at a fixed rate and prints the largest face per sample
// as a box normalized to the frame (0..1), or null when none is found.
const faceDetection = `
import json
import sys
import cv2

video, model, fps = sys.argv[1], sys.argv[2], float(sys.argv[3])
capture = cv2.VideoCapture(video)
rate = capture.get(cv2.CAP_PROP_FPS) or 30.0
step = max(1, round(rate / fps))
detector = None
samples = []
index = 0
while True:
    ok, frame = capture.read()
    if not ok:
        break
    if index % step == 0:
        height, width = frame.shape[:2]
        scale = 540.0 / width
        small = cv2.resize(frame, (540, round(height * scale)))
        if detector is None:
            detector = cv2.FaceDetectorYN.create(model, "", (small.shape[1], small.shape[0]), 0.6)
        _, faces = detector.detect(small)
        box = None
        if faces is not None and len(faces):
            x, y, w, h = max(faces, key=lambda face: face[2] * face[3])[:4]
            box = [float(x) / small.shape[1], float(y) / small.shape[0], float(w) / small.shape[1], float(h) / small.shape[0]]
        samples.append({"t": round(index / rate, 3), "box": box})
    index += 1
print(json.dumps(samples))
`;

/** Re-encodes the first seconds, upright and at most 1080 wide, and returns its size. */
export async function prepareOpening(source: string, output: string, seconds: number) {
  await exec("ffmpeg", [
    "-v", "error", "-nostdin", "-i", source, "-t", String(seconds),
    "-vf", "scale=trunc(min(1080\\,iw)/2)*2:-2,setsar=1",
    "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-movflags", "+faststart", output,
  ], { timeout: 120_000 });
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,duration", "-of", "json", output], { timeout: 20_000 });
  const { width, height, duration } = JSON.parse(stdout).streams[0] as { width: number; height: number; duration: string };
  return { width, height, duration: Math.min(seconds, Number(duration)) };
}

/** Creates the job's Python environment with Faster-Whisper and OpenCV and returns its interpreter. */
export async function pythonEnvironment(workspace: string) {
  if (await hasPreparedRuntime()) return join(runtimeHome, "python", "bin", "python");
  const environment = join(workspace, "python");
  try {
    await exec("python3", ["-m", "venv", environment], { timeout: 45_000 });
  } catch {
    await exec("sudo", ["-n", "apt-get", "update"], { timeout: 90_000 });
    await exec("sudo", ["-n", "apt-get", "install", "-y", "python3-venv"], { timeout: 90_000 });
    await exec("python3", ["-m", "venv", environment], { timeout: 45_000 });
  }
  const python = join(environment, "bin", "python");
  await exec(python, ["-m", "pip", "install", "--disable-pip-version-check", ...pythonPackages], { timeout: 5 * 60 * 1000 });
  return python;
}

export async function transcribe(python: string, video: string, workspace: string): Promise<Word[]> {
  const audio = await exec("ffprobe", [
    "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=index", "-of", "csv=p=0", video,
  ], { timeout: 20_000 });
  if (!audio.stdout.trim()) return [];
  const wav = join(workspace, "speech.wav");
  await exec("ffmpeg", ["-v", "error", "-nostdin", "-y", "-i", video, "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav], { timeout: 120_000 });
  const env = await hasPreparedRuntime()
    ? { ...process.env, HF_HUB_CACHE: join(runtimeHome, "huggingface"), HF_HUB_OFFLINE: "1" }
    : process.env;
  const { stdout } = await exec(python, ["-c", transcription, wav], { timeout: 3 * 60 * 1000, maxBuffer: 4 * 1024 * 1024, env });
  return JSON.parse(stdout) as Word[];
}

async function faceModel(workspace: string) {
  const cached = await hasPreparedRuntime() ? join(runtimeHome, "face-detector.onnx") : undefined;
  if (cached) {
    const bytes = await readFile(cached);
    if (createHash("sha256").update(bytes).digest("hex") !== faceModelSha256) {
      throw new Error("Face detection model in the Boat snapshot did not match its pinned hash.");
    }
    return cached;
  }
  const response = await fetch(faceModelUrl, { signal: AbortSignal.timeout(60_000) }).catch(() => undefined);
  if (!response?.ok) throw new Error("Face detection model download failed.");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== faceModelSha256) {
    throw new Error("Face detection model did not match its pinned hash.");
  }
  const path = join(workspace, "face-detector.onnx");
  await writeFile(path, bytes, { mode: 0o600 });
  return path;
}

/** Face boxes in pixels, sampled `fps` times a second. */
export async function detectFaces(python: string, video: string, workspace: string, width: number, height: number, fps = 4): Promise<FaceSample[]> {
  const model = await faceModel(workspace);
  const { stdout } = await exec(python, ["-c", faceDetection, video, model, String(fps)], { timeout: 3 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 });
  const samples: { t: number; box: number[] | null }[] = JSON.parse(stdout);
  return samples.map(({ t, box }) => ({
    t,
    box: box && ({ x: box[0] * width, y: box[1] * height, w: box[2] * width, h: box[3] * height } satisfies Box),
  }));
}
