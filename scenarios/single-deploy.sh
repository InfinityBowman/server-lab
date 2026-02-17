#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

TIMESTAMP=$(date +%Y%m%d-%H%M%S)
RESULTS_DIR="results/single-deploy-$TIMESTAMP"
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
  docker compose down -v 2>/dev/null || true
}
trap cleanup EXIT

# 1. Boot single-instance stack
log "Starting single-instance stack (app + postgres)..."
docker compose up -d --build --wait 2>&1 | tail -3

# 2. Wait for health
log "Waiting for health check..."
for i in $(seq 1 30); do
  if curl -sf http://localhost:3000/health > /dev/null 2>&1; then
    ok "App is healthy"
    break
  fi
  sleep 1
done

# 3. Seed data
log "Seeding data..."
curl -sf -X POST http://localhost:3000/seed -H 'Content-Type: application/json' -d '{"count":1000}' > /dev/null
ok "Seeding complete"

# 4. Start k6 traffic — long enough to cover the deploy
log "Starting k6 traffic (30 VUs, 120s)..."
docker compose --profile test run --rm k6 run \
  -e BASE_URL=http://app:3000 \
  --duration 120s --vus 30 \
  --summary-trend-stats="avg,min,med,max,p(50),p(95),p(99)" \
  /scripts/baseline.js > "$RESULTS_DIR/k6-output.txt" 2>&1 &
K6_PID=$!

# 5. Let traffic stabilize
sleep 15
ok "Traffic stable for 15s"

# 6. Record pre-deploy health
PRE_HEALTH=$(curl -sf http://localhost:3000/health 2>/dev/null || echo '{"status":"unreachable"}')
PRE_INSTANCE=$(echo "$PRE_HEALTH" | python3 -c "import sys,json; print(json.load(sys.stdin).get('instanceId','unknown'))" 2>/dev/null || echo "unknown")
log "Pre-deploy instance: ${BOLD}${PRE_INSTANCE}${NC}"

# 7. Simulate the deploy — stop, rebuild, start (like pushing to a single EC2)
warn "═══ DEPLOYING — stopping app container... ═══"
DEPLOY_START=$(date +%s)

docker compose stop app 2>&1
log "App container stopped. Rebuilding..."

docker compose build app 2>&1 | tail -3
log "Rebuild complete. Starting app..."

docker compose up -d app 2>&1
log "App container started. Waiting for health..."

# 8. Measure downtime — poll until healthy
DOWNTIME_CHECKS=0
until curl -sf http://localhost:3000/health > /dev/null 2>&1; do
  DOWNTIME_CHECKS=$((DOWNTIME_CHECKS + 1))
  if [ $DOWNTIME_CHECKS -gt 60 ]; then
    err "App did not come back healthy within 60s!"
    break
  fi
  sleep 1
done

DEPLOY_END=$(date +%s)
DOWNTIME=$((DEPLOY_END - DEPLOY_START))

if curl -sf http://localhost:3000/health > /dev/null 2>&1; then
  ok "═══ DEPLOY COMPLETE — app is back (${DOWNTIME}s downtime) ═══"
else
  err "═══ DEPLOY FAILED — app not responding ═══"
fi

# 9. Verify new instance
POST_HEALTH=$(curl -sf http://localhost:3000/health 2>/dev/null || echo '{"status":"unreachable"}')
POST_INSTANCE=$(echo "$POST_HEALTH" | python3 -c "import sys,json; print(json.load(sys.stdin).get('instanceId','unknown'))" 2>/dev/null || echo "unknown")
log "Post-deploy instance: ${BOLD}${POST_INSTANCE}${NC}"

if [ "$PRE_INSTANCE" != "$POST_INSTANCE" ]; then
  ok "Instance ID changed — confirms new process started"
else
  warn "Instance ID unchanged — container may have been reused"
fi

# 10. Let remaining traffic run
log "Letting remaining k6 traffic finish..."
wait $K6_PID 2>/dev/null || true

# 11. Save deploy metadata
cat > "$RESULTS_DIR/deploy-info.txt" <<EOF
Deploy Timestamp: $TIMESTAMP
Pre-deploy Instance: $PRE_INSTANCE
Post-deploy Instance: $POST_INSTANCE
Total Downtime: ${DOWNTIME}s
Deploy Method: stop → rebuild → start (single instance)
EOF

# 12. Summary
echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  Single-Instance Deploy — Results${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
echo -e "  Downtime:           ${BOLD}${DOWNTIME}s${NC}"
echo -e "  Pre-deploy:         ${PRE_INSTANCE}"
echo -e "  Post-deploy:        ${POST_INSTANCE}"
echo -e "  Results:            ${CYAN}${RESULTS_DIR}/${NC}"
echo -e ""
echo -e "  Check ${CYAN}k6-output.txt${NC} for failed requests during downtime."
echo -e "  The error rate shows how many users got errors while"
echo -e "  the app was down — this is what your users would see."
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
