#!/usr/bin/env bash
# Leave the original untouched. Bound the bitrate for Workers' per-file limit.
set -euo pipefail
mkdir -p dist
ffmpeg -nostdin -y -loglevel error -i apps/mitchellhynes.com/public/videos/reviewgpt.mp4 \
  -c:v libx264 -preset fast -crf 21 -maxrate 2100k -bufsize 4200k -pix_fmt yuv420p \
  -vf fps=30 -movflags +faststart dist/reviewgpt.mp4
