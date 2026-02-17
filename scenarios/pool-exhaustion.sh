#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

TIMESTAMP=$(date +%Y%m%d-%H%M%S)
RESULTS_DIR="results/pool-exhaustion-$TIMESTAMP"
mkdir -p "$RESULTS_DIR"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

log() { echo -e "${CYAN}[$(date +%H:%M:%S)]${NC} $1"; }
warn() { echo -e "${YELLOW}[$(date +%H:%M:%S)]${NC} $1"; }
ok() { echo -e "${GREEN}[$(date +%H:%M:%S)]${NC} $1"; }

cleanup() {
  log "Cleaning up..."
  docker compose down -v 2>/dev/null || true
}
trap cleanup EXIT

# 1. Boot with tiny pool
log "Starting stack with POOL_SIZE=5..."
POOL_SIZE=5 docker compose up -d --build --wait 2>&1 | tail -3

# 2. Wait for health
for i in $(seq 1 30); do
  if curl -sf http://localhost:3000/health > /dev/null 2>&1; then
    ok "App is healthy (pool_size=5)"
    break
  fi
  sleep 1
done

# 3. Seed
log "Seeding 5,000 records..."
curl -sf -X POST http://localhost:3000/seed -H 'Content-Type: application/json' -d '{"count":5000}' > /dev/null
ok "Seeding complete"

# 4. Ramp from 10 to 500 VUs
log "Ramping k6 from 10 → 500 VUs over 60s..."
docker compose --profile test run --rm k6 run \
  -e BASE_URL=http://app:3000 \
  /scripts/spike.js \
  --stage '10s:10,20s:200,20s:500,10s:500' \
  > "$RESULTS_DIR/k6-output.txt" 2>&1 || true

# 5. Also capture app logs for pool errors
docker compose logs app --since 2m > "$RESULTS_DIR/app-logs.txt" 2>&1

echo ""
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
echo -e "${GREEN}  Pool Exhaustion — Results${NC}"
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
echo -e "  Pool size:    ${CYAN}5${NC}"
echo -e "  Peak VUs:     ${CYAN}500${NC}"
echo -e "  Results:      ${CYAN}${RESULTS_DIR}/${NC}"
echo ""
warn "Check k6-output.txt for error rates at peak concurrency"
warn "Check app-logs.txt for pool timeout/exhaustion errors"
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
