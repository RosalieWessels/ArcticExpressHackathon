#!/usr/bin/env bash
set -euo pipefail

# Boat excludes most of ~/.cache from saved snapshots.
runtime="$HOME/.local/share/atelier-worker/v1"
mkdir -p "$runtime"

install_claude() {
  if [[ ! -x "$runtime/claude/node_modules/.bin/claude" ]]; then
    npm install --prefix "$runtime/claude" --no-audit --no-fund @anthropic-ai/claude-code@2.1.328
  fi
  DISABLE_AUTOUPDATER=1 "$runtime/claude/node_modules/.bin/claude" --version
}

if [[ "${1:-}" == claude ]]; then
  install_claude
  exit
fi

if [[ -f "$runtime/ready" ]]; then
  exit
fi

sudo -n apt-get update
sudo -n apt-get install -y ffmpeg python3-venv fonts-liberation
install_claude
python3 -m venv "$runtime/python"
"$runtime/python/bin/python" -m pip install --disable-pip-version-check faster-whisper==1.2.1 opencv-python-headless==4.10.0.84 'yt-dlp[default]'
HF_HUB_CACHE="$runtime/huggingface" "$runtime/python/bin/python" -c 'from faster_whisper import download_model; download_model("tiny.en")'
curl --fail --silent --show-error --location https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx -o "$runtime/face-detector.onnx"
printf '%s  %s\n' 8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4 "$runtime/face-detector.onnx" | sha256sum --check
npm install --prefix "$runtime/render" --no-audit --no-fund hyperframes@0.10.8 gsap@3.13.0
export DO_NOT_TRACK=1 HYPERFRAMES_NO_TELEMETRY=1
hyperframes="$runtime/render/node_modules/.bin/hyperframes"
"$hyperframes" browser ensure
browser="$(realpath "$("$hyperframes" browser path)")"
if [[ "$browser" == "$HOME/.cache/"* ]]; then
  mkdir -p "$runtime/browser"
  cp -a "$(dirname "$browser")/." "$runtime/browser/"
  browser="$runtime/browser/$(basename "$browser")"
fi
test -x "$browser"
printf '%s\n' "$browser" > "$runtime/browser-path"
# Fonts for creative edits (worker/creative-edit.ts), so they need no download at job time. Keep the list in sync.
mkdir -p "$runtime/fonts"
fetch_font() { curl --fail --silent --show-error --location "https://github.com/google/fonts/raw/main/$2" -o "$runtime/fonts/$1" || echo "Could not fetch $1"; }
fetch_font Poppins-Bold.ttf ofl/poppins/Poppins-Bold.ttf
fetch_font Poppins-ExtraBold.ttf ofl/poppins/Poppins-ExtraBold.ttf
fetch_font Poppins-Black.ttf ofl/poppins/Poppins-Black.ttf
fetch_font DMSerifDisplay-Italic.ttf ofl/dmserifdisplay/DMSerifDisplay-Italic.ttf
fetch_font Anton-Regular.ttf ofl/anton/Anton-Regular.ttf
fetch_font BebasNeue-Regular.ttf ofl/bebasneue/BebasNeue-Regular.ttf
fetch_font Montserrat.ttf ofl/montserrat/Montserrat%5Bwght%5D.ttf
fetch_font Inter.ttf ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf
fetch_font Caveat.ttf ofl/caveat/Caveat%5Bwght%5D.ttf
fetch_font PermanentMarker-Regular.ttf apache/permanentmarker/PermanentMarker-Regular.ttf
touch "$runtime/ready"
