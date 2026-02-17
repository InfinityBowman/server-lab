#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

TIMESTAMP=$(date +%Y%m%d-%H%M%S)
RESULTS_DIR="results/migration-under-load-$TIMESTAMP"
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
  docker compose down -v 2>/dev/null || true
}
trap cleanup EXIT

# 1. Boot the stack
log "Starting stack (Fastify + Drizzle + Postgres)..."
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
log "Seeding 10,000 records..."
curl -sf -X POST http://localhost:3000/seed -H 'Content-Type: application/json' -d '{"count":10000}' > /dev/null
ok "Seeding complete"

# 4. Start sustained k6 traffic in background
log "Starting sustained k6 traffic (100 VUs, 2 min)..."
docker compose --profile test run --rm k6 run \
  --out json=/scripts/../results/k6-output.json \
  -e BASE_URL=http://app:3000 \
  --duration 2m --vus 100 \
  /scripts/baseline.js > "$RESULTS_DIR/k6-output.txt" 2>&1 &
K6_PID=$!

sleep 15
warn "Traffic running for 15s — now applying migration..."

# 5. Apply ALTER TABLE migration under load
log "Applying: ALTER TABLE posts ADD COLUMN slug TEXT..."
MIGRATION_START=$(date +%s%N)
docker compose exec -T postgres psql -U postgres -d serverlab \
  -c "ALTER TABLE posts ADD COLUMN slug TEXT;" 2>&1 | tee "$RESULTS_DIR/migration-output.txt"
MIGRATION_END=$(date +%s%N)
MIGRATION_MS=$(( (MIGRATION_END - MIGRATION_START) / 1000000 ))
ok "Migration completed in ${MIGRATION_MS}ms"

# 6. Let traffic continue for another 30s
log "Letting traffic continue for 30s post-migration..."
sleep 30

# 7. Wait for k6 to finish
log "Waiting for k6 to complete..."
wait $K6_PID 2>/dev/null || true

# 8. Collect results
log "Collecting results to $RESULTS_DIR/"
docker compose --profile test run --rm k6 run \
  --summary-export /scripts/../results/summary.json \
  -e BASE_URL=http://app:3000 \
  --duration 10s --vus 5 \
  /scripts/baseline.js > "$RESULTS_DIR/k6-final.txt" 2>&1 || true

echo "$MIGRATION_MS" > "$RESULTS_DIR/migration-duration-ms.txt"

echo ""
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
echo -e "${GREEN}  Migration Under Load — Results${NC}"
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
echo -e "  Migration duration: ${CYAN}${MIGRATION_MS}ms${NC}"
echo -e "  Results saved to:   ${CYAN}${RESULTS_DIR}/${NC}"
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
