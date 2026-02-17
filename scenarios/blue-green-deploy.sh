#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

COMPOSE="docker compose -f docker-compose.blue-green.yml"

TIMESTAMP=$(date +%Y%m%d-%H%M%S)
RESULTS_DIR="results/blue-green-deploy-$TIMESTAMP"
mkdir -p "$RESULTS_DIR"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

log() { echo -e "${CYAN}[$(date +%H:%M:%S)]${NC} $1"; }
warn() { echo -e "${YELLOW}[$(date +%H:%M:%S)]${NC} $1"; }
ok() { echo -e "${GREEN}[$(date +%H:%M:%S)]${NC} $1"; }
err() { echo -e "${RED}[$(date +%H:%M:%S)]${NC} $1"; }

cleanup() {
  log "Cleaning up..."
  $COMPOSE --profile green --profile test down -v 2>/dev/null || true
}
trap cleanup EXIT

# ─── Phase 1: Boot "blue" environment ────────────────────────────────────────

log "Starting ${BOLD}blue${NC} environment (app-blue + postgres + nginx)..."
$COMPOSE up -d --build --wait 2>&1 | tail -3

log "Waiting for nginx to be healthy..."
for i in $(seq 1 30); do
  if curl -sf http://localhost:3000/health > /dev/null 2>&1; then
    ok "Blue environment is healthy via nginx"
    break
  fi
  sleep 1
done

# Seed data
log "Seeding data..."
curl -sf -X POST http://localhost:3000/seed -H 'Content-Type: application/json' -d '{"count":1000}' > /dev/null
ok "Seeding complete"

# Record blue instance
BLUE_HEALTH=$(curl -sf http://localhost:3000/health 2>/dev/null || echo '{}')
BLUE_INSTANCE=$(echo "$BLUE_HEALTH" | python3 -c "import sys,json; print(json.load(sys.stdin).get('instanceId','unknown'))" 2>/dev/null || echo "unknown")
log "Blue instance: ${BOLD}${BLUE_INSTANCE}${NC}"

# ─── Phase 2: Start traffic ──────────────────────────────────────────────────

log "Starting k6 traffic (30 VUs, 120s)..."
$COMPOSE --profile test run --rm k6 run \
  -e BASE_URL=http://nginx:3000 \
  --duration 120s --vus 30 \
  --summary-trend-stats="avg,min,med,max,p(50),p(95),p(99)" \
  /scripts/baseline.js > "$RESULTS_DIR/k6-output.txt" 2>&1 &
K6_PID=$!

sleep 15
ok "Traffic stable for 15s"

# ─── Phase 3: Spin up "green" environment ─────────────────────────────────────

warn "═══ DEPLOYING — spinning up green instance... ═══"
DEPLOY_START=$(date +%s)

$COMPOSE --profile green up -d --build app-green 2>&1 | tail -3
log "Green container starting..."

# Wait for green to be healthy (hit it directly via docker network)
GREEN_HEALTHY=false
for i in $(seq 1 30); do
  if docker compose -f docker-compose.blue-green.yml exec -T app-green wget -q -O - http://localhost:3000/health > /dev/null 2>&1; then
    GREEN_HEALTHY=true
    break
  fi
  sleep 1
done

if [ "$GREEN_HEALTHY" = true ]; then
  ok "Green instance is healthy"
else
  err "Green instance failed health check!"
fi

GREEN_INSTANCE=$(docker compose -f docker-compose.blue-green.yml exec -T app-green wget -q -O - http://localhost:3000/health 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin).get('instanceId','unknown'))" 2>/dev/null || echo "unknown")
log "Green instance: ${BOLD}${GREEN_INSTANCE}${NC}"

# ─── Phase 4: Flip nginx to green ────────────────────────────────────────────

warn "Flipping nginx upstream from blue → green..."
docker compose -f docker-compose.blue-green.yml cp nginx/blue-green-green.conf nginx:/etc/nginx/nginx.conf 2>&1
docker compose -f docker-compose.blue-green.yml exec -T nginx nginx -s reload 2>&1

DEPLOY_END=$(date +%s)
SWITCH_TIME=$((DEPLOY_END - DEPLOY_START))

# Verify we're hitting green
sleep 1
POST_INSTANCE=$(curl -sf http://localhost:3000/health 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin).get('instanceId','unknown'))" 2>/dev/null || echo "unknown")

if [ "$POST_INSTANCE" = "$GREEN_INSTANCE" ]; then
  ok "═══ SWITCH COMPLETE — nginx now routes to green (${SWITCH_TIME}s total) ═══"
else
  warn "Post-switch instance ($POST_INSTANCE) doesn't match green ($GREEN_INSTANCE)"
fi

# ─── Phase 5: Tear down blue ─────────────────────────────────────────────────

log "Stopping old blue instance..."
$COMPOSE stop app-blue 2>&1
ok "Blue instance stopped — only green is serving"

# ─── Phase 6: Wait for k6 ────────────────────────────────────────────────────

log "Letting remaining k6 traffic finish..."
wait $K6_PID 2>/dev/null || true

# ─── Results ──────────────────────────────────────────────────────────────────

cat > "$RESULTS_DIR/deploy-info.txt" <<EOF
Deploy Timestamp: $TIMESTAMP
Blue Instance: $BLUE_INSTANCE
Green Instance: $GREEN_INSTANCE
Total Deploy Time: ${SWITCH_TIME}s (spin up green + health check + nginx reload)
Deploy Method: blue-green (spin up new, flip LB, tear down old)
EOF

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  Blue-Green Deploy — Results${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════${NC}"
echo -e "  Deploy time:        ${BOLD}${SWITCH_TIME}s${NC} (green spin-up + flip)"
echo -e "  Blue instance:      ${BLUE_INSTANCE}"
echo -e "  Green instance:     ${GREEN_INSTANCE}"
echo -e "  Results:            ${CYAN}${RESULTS_DIR}/${NC}"
echo -e ""
echo -e "  Check ${CYAN}k6-output.txt${NC} — the error rate should be"
echo -e "  near-zero since nginx switched atomically."
echo -e "${GREEN}═══════════════════════════════════════════════════════${NC}"
