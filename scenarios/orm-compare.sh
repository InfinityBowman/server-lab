#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

TIMESTAMP=$(date +%Y%m%d-%H%M%S)
RESULTS_DIR="results/orm-compare-$TIMESTAMP"
mkdir -p "$RESULTS_DIR"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

log() { echo -e "${CYAN}[$(date +%H:%M:%S)]${NC} $1"; }
ok() { echo -e "${GREEN}[$(date +%H:%M:%S)]${NC} $1"; }

cleanup() {
  log "Cleaning up..."
  docker compose down -v 2>/dev/null || true
}
trap cleanup EXIT

ORMS=("drizzle" "prisma")
FRAMEWORK=${1:-fastify}

run_benchmark() {
  local orm=$1
  log "Testing ${BOLD}${orm}${NC} (framework: ${FRAMEWORK})..."

  # Clean start
  docker compose down -v 2>/dev/null || true

  # Boot with this ORM
  FRAMEWORK=$FRAMEWORK ORM=$orm docker compose up -d --build --wait 2>&1 | tail -1

  # Wait for health
  for i in $(seq 1 30); do
    if curl -sf http://localhost:3000/health > /dev/null 2>&1; then break; fi
    sleep 1
  done

  # Seed data
  curl -sf -X POST http://localhost:3000/seed -H 'Content-Type: application/json' -d '{"count":1000}' > /dev/null

  # Run baseline k6 test
  docker compose --profile test run --rm k6 run \
    -e BASE_URL=http://app:3000 \
    --summary-trend-stats="avg,min,med,max,p(50),p(95),p(99)" \
    /scripts/baseline.js > "$RESULTS_DIR/${orm}.txt" 2>&1 || true

  ok "${orm} benchmark complete"
  docker compose down -v 2>/dev/null || true
}

# Run each ORM
for orm in "${ORMS[@]}"; do
  run_benchmark "$orm"
  echo ""
done

# Display comparison
echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  ORM Comparison (${FRAMEWORK}) — ${TIMESTAMP}${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════════════${NC}"
echo ""
printf "  %-10s %10s %10s %10s %12s\n" "ORM" "p50" "p95" "p99" "req/s"
printf "  %-10s %10s %10s %10s %12s\n" "─────────" "──────" "──────" "──────" "────────"

for orm in "${ORMS[@]}"; do
  if [ -f "$RESULTS_DIR/${orm}.txt" ]; then
    p50=$(grep -oP 'p\(50\)=\K[\d.]+m?s' "$RESULTS_DIR/${orm}.txt" | head -1 || echo "N/A")
    p95=$(grep -oP 'p\(95\)=\K[\d.]+m?s' "$RESULTS_DIR/${orm}.txt" | head -1 || echo "N/A")
    p99=$(grep -oP 'p\(99\)=\K[\d.]+m?s' "$RESULTS_DIR/${orm}.txt" | head -1 || echo "N/A")
    rps=$(grep -oP 'http_reqs\.+:\s+\d+\s+\K[\d.]+' "$RESULTS_DIR/${orm}.txt" | head -1 || echo "N/A")
    printf "  %-10s %10s %10s %10s %12s\n" "$orm" "$p50" "$p95" "$p99" "${rps}/s"
  fi
done

echo ""
echo -e "  Results: ${CYAN}${RESULTS_DIR}/${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════════════${NC}"
