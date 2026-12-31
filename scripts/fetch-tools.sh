#!/usr/bin/env bash
# Downloads the pinned command-line tools that get bundled into the app.
# Every file is checked against its SHA-256 before it is used.
set -euo pipefail
cd "$(dirname "$0")/.."

YT=https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.12
DENO=https://github.com/denoland/deno/releases/download/v2.9.10
FF=https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

fetch() { # url sha256 target
  curl -fsSL -o "$tmp/$3" "$1"
  echo "$2  $tmp/$3" | shasum -a 256 -c - >/dev/null || { echo "Checksum mismatch: $3" >&2; return 1; }
  echo "ok $3"
}

pids=()
fetch $YT/yt-dlp_macos 1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619 yt-dlp & pids+=($!)
fetch $YT/yt-dlp.exe 4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6 yt-dlp.exe & pids+=($!)
fetch $DENO/deno-aarch64-apple-darwin.zip ca251cc3a3e5372d6e3e45fe897f618b85b810996d23397d5c07c2581e7d0b85 deno-mac.zip & pids+=($!)
fetch $DENO/deno-x86_64-pc-windows-msvc.zip a450f28de01bcad49005eb4a1963883e871c19a0a1f642292882e5d079f3482d deno-win.zip & pids+=($!)
fetch $FF/ffmpeg-darwin-arm64.gz 8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa ffmpeg.gz & pids+=($!)
fetch $FF/ffprobe-darwin-arm64.gz d986a8ec7b030899fe66a8a288ed809a3543338705a3ce178cfb85869c5d80be ffprobe.gz & pids+=($!)
fetch $FF/ffmpeg-win32-x64.gz 8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77 ffmpeg.exe.gz & pids+=($!)
fetch $FF/ffprobe-win32-x64.gz f309e6223ad89d2fe54bccd420a7709b66fd27540674e92309578ed491a43c8d ffprobe.exe.gz & pids+=($!)
for p in "${pids[@]}"; do wait "$p"; done

mkdir -p vendor/mac vendor/win
gunzip "$tmp"/*.gz
unzip -qo "$tmp/deno-mac.zip" deno -d vendor/mac
unzip -qo "$tmp/deno-win.zip" deno.exe -d vendor/win
mv "$tmp/yt-dlp" "$tmp/ffmpeg" "$tmp/ffprobe" vendor/mac/
mv "$tmp/yt-dlp.exe" "$tmp/ffmpeg.exe" "$tmp/ffprobe.exe" vendor/win/
chmod +x vendor/mac/*
