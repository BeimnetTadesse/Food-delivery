#!/usr/bin/env bash
# Acceptance criterion 3: "throughput improves measurably when a service is
# scaled from one replica to two."
#
# Runs the same scenario twice - once with one replica of the service it
# exercises, once with two - and prints the two results side by side.
#
#   ./tests/k6/compare.sh checkout     # scales order-payment    (write path)
#   ./tests/k6/compare.sh browse       # scales restaurant-menu  (cached reads)
#
# Each run is about 7 minutes, so the whole thing takes ~15 minutes. Close other
# applications first: k6 and the stack share the same laptop, and a browser
# eating CPU shows up as latency in these numbers.
set -euo pipefail
cd "$(dirname "$0")/../.."

SCENARIO="${1:-checkout}"
SCRIPT="tests/k6/${SCENARIO}.js"
[ -f "$SCRIPT" ] || { echo "No such scenario: $SCRIPT"; exit 1; }

# Scale the service the scenario actually exercises. Scaling order-payment while
# running the browse scenario would prove nothing - browse never calls it.
case "$SCENARIO" in
  checkout) SERVICE=order-payment ;;
  browse)   SERVICE=restaurant-menu ;;
  *)        SERVICE="${2:-order-payment}" ;;
esac

OUT="tests/k6/results"
mkdir -p "$OUT"

if command -v k6 >/dev/null; then
  run_k6() { k6 run -e BASE=http://localhost --summary-export="$1" "$SCRIPT"; }
else
  echo "k6 is not installed locally; using the Docker image."
  echo "Note: it then shares this laptop's CPU with the stack, which inflates latency."
  echo "A local install gives cleaner numbers:  brew install k6"
  NET="$(docker compose ps --format '{{.Name}}' | head -1 | sed 's/-[^-]*-[0-9]*$//')_default"
  run_k6() {
    docker run --rm -i --network "$NET" -v "$PWD/$OUT:/out" grafana/k6 \
      run -e BASE=http://gateway --summary-export="/out/$(basename "$1")" - < "$SCRIPT"
  }
fi

banner() { printf "\n\033[1m================ %s ================\033[0m\n" "$1"; }

banner "Run 1 of 2: $SERVICE at ONE replica"
docker compose up -d --scale "$SERVICE=1" >/dev/null
echo "Waiting 20s for the service to settle..."
sleep 20
run_k6 "$OUT/${SCENARIO}-1replica.json" || echo "(thresholds failed - the numbers are still recorded)"

banner "Run 2 of 2: $SERVICE at TWO replicas"
docker compose up -d --scale "$SERVICE=2" >/dev/null
echo "Waiting 20s for both replicas to settle..."
sleep 20
run_k6 "$OUT/${SCENARIO}-2replica.json" || echo "(thresholds failed - the numbers are still recorded)"

banner "Comparison"
node - "$OUT/${SCENARIO}-1replica.json" "$OUT/${SCENARIO}-2replica.json" "$SCENARIO" "$SERVICE" <<'NODE'
const fs = require("fs");
const [a, b, scenario, service] = process.argv.slice(2);
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const one = read(a), two = read(b);

const num = (v) => (typeof v === "number" ? v : NaN);
const dur = (s) => s.metrics?.http_req_duration ?? {};
const row = (label, x, y, unit = "", better = "lower") => {
  const d = ((y - x) / x) * 100;
  const arrow = Math.abs(d) < 2 ? "~" :
    (better === "lower" ? (d < 0 ? "better" : "worse") : (d > 0 ? "better" : "worse"));
  console.log(
    label.padEnd(26) +
    String(num(x).toFixed(1) + unit).padStart(12) +
    String(num(y).toFixed(1) + unit).padStart(12) +
    String((d >= 0 ? "+" : "") + d.toFixed(1) + "%").padStart(10) +
    "  " + arrow
  );
};

console.log(`\nScenario: ${scenario}   Scaled service: ${service}\n`);
console.log("metric".padEnd(26) + "1 replica".padStart(12) + "2 replicas".padStart(12) + "change".padStart(10));
console.log("-".repeat(62));
row("requests/second", one.metrics?.http_reqs?.rate ?? NaN, two.metrics?.http_reqs?.rate ?? NaN, "", "higher");
row("p95 latency", dur(one)["p(95)"], dur(two)["p(95)"], " ms");
row("median latency", dur(one).med, dur(two).med, " ms");
row("mean latency", dur(one).avg, dur(two).avg, " ms");
row("failed requests", (one.metrics?.http_req_failed?.value ?? 0) * 100,
                       (two.metrics?.http_req_failed?.value ?? 0) * 100, " %");

const target = (m, label) => {
  const p95 = dur(m)["p(95)"], fail = (m.metrics?.http_req_failed?.value ?? 0) * 100;
  console.log(`\n${label}: p95 ${p95 < 300 ? "MEETS" : "MISSES"} NFR-02 (<300 ms), ` +
              `errors ${fail < 1 ? "MEET" : "MISS"} NFR-03 (<1%)`);
};
target(one, "1 replica ");
target(two, "2 replicas");
console.log(`\nRaw summaries: ${a}\n               ${b}`);
console.log("Put the requests/second row in the report - that is acceptance criterion 3.\n");
NODE
