#!/usr/bin/env bash
# Prepares the OSRM road-network graph for Ethiopia.
#
# Run this once, from the repo root:   ./scripts/prepare-osrm.sh
# The extract is ~135 MB and the build needs about 4 GB of RAM free in Docker.
# On a slow connection the download is the long part; it resumes, so you can
# interrupt it and run this again. Meanwhile set OSRM_URL to the public demo
# server in .env to get real road routing straight away (see README).
# You can stop it with Ctrl+C and run it again: finished steps are skipped and
# a partial download resumes.
#
# Until it finishes, routing falls back to Haversine straight lines and the map
# labels its ETAs approximate (ADR-005, risk R4). Nothing else is affected.
set -euo pipefail

cd "$(dirname "$0")/../osrm"
PBF="ethiopia-latest.osm.pbf"
URL="https://download.geofabrik.de/africa/ethiopia-latest.osm.pbf"
# The official osrm-backend image is published for amd64 only. Naming the
# platform explicitly is correct on an Intel Mac and makes Apple Silicon use
# Rosetta instead of failing with "no matching manifest".
IMAGE="osrm/osrm-backend"
PLATFORM="--platform linux/amd64"

say() { printf "\n\033[1m==> %s\033[0m\n" "$1"; }

command -v docker >/dev/null || { echo "Docker is not on PATH. Open Docker Desktop first."; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker is not running. Open Docker Desktop first."; exit 1; }

# ---------------------------------------------------------------- download
if [ -f "$PBF" ] && [ "$(wc -c < "$PBF")" -gt 20000000 ]; then
  say "Map extract already downloaded ($(du -h "$PBF" | cut -f1))"
else
  say "Downloading the Ethiopia map extract (about 135 MB)"
  # macOS ships curl, not wget. -C - resumes a partial file.
  if command -v curl >/dev/null; then
    curl -L -C - -o "$PBF" "$URL"
  elif command -v wget >/dev/null; then
    wget -c -O "$PBF" "$URL"
  else
    echo "Neither curl nor wget is available."; exit 1
  fi
fi

# ---------------------------------------------------------------- build
# The three steps are the MLD pipeline: extract the road graph, partition it
# into cells, then precompute the cell weights that make queries fast.
run() { docker run --rm -t $PLATFORM -v "$PWD:/data" "$IMAGE" "$@"; }

if [ -f "ethiopia-latest.osrm.fileIndex" ]; then
  say "Step 1/3 extract - already done, skipping"
else
  say "Step 1/3 extract - this is the long one (20-40 min)"
  run osrm-extract -p /opt/car.lua "/data/$PBF"
fi

if [ -f "ethiopia-latest.osrm.partition" ]; then
  say "Step 2/3 partition - already done, skipping"
else
  say "Step 2/3 partition"
  run osrm-partition "/data/ethiopia-latest.osrm"
fi

if [ -f "ethiopia-latest.osrm.cell_metrics" ]; then
  say "Step 3/3 customize - already done, skipping"
else
  say "Step 3/3 customize"
  run osrm-customize "/data/ethiopia-latest.osrm"
fi

# ---------------------------------------------------------------- verify
say "Graph ready. Starting the routing service"
cd ..
docker compose up -d osrm
sleep 5

say "Checking that it answers a real route (Bole to Piassa)"
# Asked from tracking-dispatch, not from the osrm container: that is the client
# that actually has to reach it, and alpine images carry wget.
if docker compose exec -T tracking-dispatch \
     wget -qO- "http://osrm:5000/route/v1/driving/38.7900,8.9930;38.7470,9.0340?overview=false" \
     2>/dev/null | grep -q '"code":"Ok"'; then
  echo
  echo "OSRM is routing on real roads."
  echo "Restart tracking so it picks the service up:"
  echo
  echo "    docker compose restart tracking-dispatch"
  echo
  echo "Then place an order and check the response of /api/track/route-info"
  echo "- it should say  source: \"osrm\"  instead of  \"haversine\"."
else
  echo
  echo "The graph built but the service did not answer. Check its log:"
  echo "    docker compose logs osrm | tail -30"
  exit 1
fi
