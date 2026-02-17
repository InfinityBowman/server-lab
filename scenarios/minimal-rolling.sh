#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

COMPOSE="docker compose -f docker-compose.minimal-rolling.yml"

TIMESTAMP=$(date +%Y%m%d-%H%M%S)
RESULTS_DIR="results/minimal-rolling-$TIMESTAMP"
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
  $COMPOSE --profile new --profile test down -v 2>/dev/null || true
}
trap cleanup EXIT

# ─── Phase 1: Boot with single instance (app-old) ────────────────────────────

log "Starting ${BOLD}single-instance${NC} stack (app-old + postgres + nginx)..."
$COMPOSE up -d --build --wait 2>&1 | tail -3

log "Waiting for nginx to be healthy..."
for i in $(seq 1 30); do
  if curl -sf http://localhost:3000/health > /dev/null 2>&1; then
    ok "App-old is healthy via nginx"
    break
  fi
  sleep 1
done

# Seed
log "Seeding data..."
curl -sf -X POST http://localhost:3000/seed -H 'Content-Type: application/json' -d '{"count":1000}' > /dev/null
ok "Seeding complete"

OLD_INSTANCE=$(curl -sf http://localhost:3000/health 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin).get('instanceId','unknown'))" 2>/dev/null || echo "unknown")
log "Old instance: ${BOLD}${OLD_INSTANCE}${NC}"

# ─── Phase 2: Start traffic ──────────────────────────────────────────────────

log "Starting k6 traffic (30 VUs, 120s)..."
$COMPOSE --profile test run --rm k6 run \
  -e BASE_URL=http://nginx:3000 \
  --duration 120s --vus 30 \
  --summary-trend-stats="avg,min,med,max,p(50),p(95),p(99)" \
  /scripts/baseline.js > "$RESULTS_DIR/k6-output.txt" 2>&1 &
K6_PID=$!

sleep 15
ok "Traffic stable for 15s — 1 instance serving all requests"

# ─── Phase 3: Spin up new instance ───────────────────────────────────────────

warn "═══ DEPLOYING — Step 1/4: spinning up new instance... ═══"
DEPLOY_START=$(date +%s)

$COMPOSE --profile new up -d --build app-new 2>&1 | tail -3

# Wait for app-new to be healthy
NEW_HEALTHY=false
for i in $(seq 1 30); do
  if docker compose -f docker-compose.minimal-rolling.yml exec -T app-new wget -q -O - http://localhost:3000/health > /dev/null 2>&1; then
    NEW_HEALTHY=true
    break
  fi
  sleep 1
done

if [ "$NEW_HEALTHY" = true ]; then
  ok "New instance is healthy"
else
  err "New instance failed health check!"
fi

NEW_INSTANCE=$(docker compose -f docker-compose.minimal-rolling.yml exec -T app-new wget -q -O - http://localhost:3000/health 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin).get('instanceId','unknown'))" 2>/dev/null || echo "unknown")
log "New instance: ${BOLD}${NEW_INSTANCE}${NC}"

# ─── Phase 4: Add new to nginx (both serving) ────────────────────────────────

warn "═══ Step 2/4: adding new instance to nginx (both serving)... ═══"
docker compose -f docker-compose.minimal-rolling.yml cp nginx/minimal-rolling-both.conf nginx:/etc/nginx/nginx.conf 2>&1
docker compose -f docker-compose.minimal-rolling.yml exec -T nginx nginx -s reload 2>&1
ok "Both instances now in nginx upstream"

# Let both serve together briefly so we can see round-robin
log "Both instances serving for 5s..."
for i in $(seq 1 5); do
  HIT=$(curl -sf http://localhost:3000/health 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin).get('instanceId','?'))" 2>/dev/null || echo "?")
  log "  Request $i → instance $HIT"
  sleep 1
done

# ─── Phase 5: Remove old from nginx (only new serving) ───────────────────────

warn "═══ Step 3/4: removing old instance from nginx... ═══"
docker compose -f docker-compose.minimal-rolling.yml cp nginx/minimal-rolling-new.conf nginx:/etc/nginx/nginx.conf 2>&1
docker compose -f docker-compose.minimal-rolling.yml exec -T nginx nginx -s reload 2>&1
ok "Nginx now routes only to new instance"

# ─── Phase 6: Stop old instance ──────────────────────────────────────────────

warn "═══ Step 4/4: stopping old instance... ═══"
$COMPOSE stop app-old 2>&1

DEPLOY_END=$(date +%s)
DEPLOY_TIME=$((DEPLOY_END - DEPLOY_START))

ok "═══ DEPLOY COMPLETE — old instance stopped (${DEPLOY_TIME}s total) ═══"

# Verify
POST_INSTANCE=$(curl -sf http://localhost:3000/health 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin).get('instanceId','unknown'))" 2>/dev/null || echo "unknown")
if [ "$POST_INSTANCE" = "$NEW_INSTANCE" ]; then
  ok "Confirmed: only new instance ($NEW_INSTANCE) is serving"
else
  warn "Expected $NEW_INSTANCE but got $POST_INSTANCE"
fi

# ─── Wait for k6 ─────────────────────────────────────────────────────────────

log "Letting remaining k6 traffic finish..."
wait $K6_PID 2>/dev/null || true

# ─── Results ──────────────────────────────────────────────────────────────────

cat > "$RESULTS_DIR/deploy-info.txt" <<EOF
Deploy Timestamp: $TIMESTAMP
Old Instance: $OLD_INSTANCE
New Instance: $NEW_INSTANCE
Total Deploy Time: ${DEPLOY_TIME}s
Deploy Method: minimal rolling (1 → 2 → 1)
Steps: spin up new → add to LB → drain old from LB → stop old
Double-instance window: ~10s (both running during transition)
EOF

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  Minimal Rolling Deploy (1→2→1) — Results${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo -e "  Deploy time:        ${BOLD}${DEPLOY_TIME}s${NC}"
echo -e "  Old instance:       ${OLD_INSTANCE}"
echo -e "  New instance:       ${NEW_INSTANCE}"
echo -e "  Double-instance:    ~10s (both serving during transition)"
echo -e "  Results:            ${CYAN}${RESULTS_DIR}/${NC}"
echo -e ""
echo -e "  Check ${CYAN}k6-output.txt${NC} — error rate should be zero"
echo -e "  since there was always at least one healthy instance."
echo -e "  Compare this to single-deploy to see the difference."
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
