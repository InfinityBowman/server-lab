#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

TIMESTAMP=$(date +%Y%m%d-%H%M%S)
RESULTS_DIR="results/rolling-update-$TIMESTAMP"
mkdir -p "$RESULTS_DIR"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

log() { echo -e "${CYAN}[$(date +%H:%M:%S)]${NC} $1"; }
warn() { echo -e "${YELLOW}[$(date +%H:%M:%S)]${NC} $1"; }
ok() { echo -e "${GREEN}[$(date +%H:%M:%S)]${NC} $1"; }
err() { echo -e "${RED}[$(date +%H:%M:%S)]${NC} $1"; }

cleanup() {
  log "Cleaning up..."
  docker compose -f docker-compose.yml -f docker-compose.multi.yml down -v 2>/dev/null || true
}
trap cleanup EXIT

# 1. Boot multi-instance stack
log "Starting multi-instance stack (3 replicas + nginx)..."
docker compose -f docker-compose.yml -f docker-compose.multi.yml up -d --build --wait 2>&1 | tail -3

# 2. Wait for health
log "Waiting for health check via nginx..."
for i in $(seq 1 30); do
  if curl -sf http://localhost:3000/health > /dev/null 2>&1; then
    ok "Load balancer is healthy"
    break
  fi
  sleep 1
done

# 3. Seed data
log "Seeding data..."
curl -sf -X POST http://localhost:3000/seed -H 'Content-Type: application/json' -d '{"count":1000}' > /dev/null
ok "Seeding complete"

# 4. Start k6 traffic
log "Starting sustained k6 traffic (50 VUs, 90s)..."
docker compose -f docker-compose.yml -f docker-compose.multi.yml --profile test run --rm k6 run \
  -e BASE_URL=http://nginx:3000 \
  --duration 90s --vus 50 \
  /scripts/baseline.js > "$RESULTS_DIR/k6-output.txt" 2>&1 &
K6_PID=$!

sleep 15
ok "Traffic stable for 15s"

# 5. Rolling restart — one container at a time
REPLICAS=$(docker compose -f docker-compose.yml -f docker-compose.multi.yml ps app --format json | python3 -c "import sys,json; [print(json.loads(l)['Name']) for l in sys.stdin]" 2>/dev/null || docker compose -f docker-compose.yml -f docker-compose.multi.yml ps app --quiet)

log "Beginning rolling restart..."
for container in $REPLICAS; do
  warn "Restarting $container..."
  docker restart "$container" 2>&1
  log "Waiting 5s before next restart..."
  sleep 5
  # Check if nginx is still serving
  if curl -sf http://localhost:3000/health > /dev/null 2>&1; then
    ok "Load balancer still responding after restarting $container"
  else
    err "Load balancer NOT responding after restarting $container"
  fi
done

ok "All replicas restarted"

# 6. Wait for k6
log "Waiting for k6 to complete..."
wait $K6_PID 2>/dev/null || true

echo ""
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
echo -e "${GREEN}  Rolling Update — Results${NC}"
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
echo -e "  Results saved to: ${CYAN}${RESULTS_DIR}/${NC}"
echo -e "  Check ${CYAN}${RESULTS_DIR}/k6-output.txt${NC} for error rates"
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
