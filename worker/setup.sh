#!/usr/bin/env bash
set -euo pipefail

# Dependency preflight for a Boat image. Pin and install production dependencies
# in the image/bootstrap once the provider worker is implemented.
for program in node npm python3 ffmpeg ffprobe; do
  command -v "$program" >/dev/null || {
    printf 'Missing worker dependency: %s\n' "$program" >&2
    exit 1
  }
done
printf 'Worker tools available. Install the pinned Claude, HyperFrames and Faster-Whisper dependencies in the worker image.\n'
