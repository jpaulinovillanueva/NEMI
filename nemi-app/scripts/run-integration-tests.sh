#!/bin/bash
# ========================================================================
# SUPABASE LOCAL INTEGRATION TEST RUNNER
# ========================================================================
# This script runs all integration tests against local Supabase
# 
# Prerequisites:
# - npm run supabase:start (Supabase running locally)
# - npm run supabase:reset (Database reset with migrations)
# - Test users created and IDs noted
#
# Usage:
# chmod +x scripts/run-integration-tests.sh
# ./scripts/run-integration-tests.sh

set -e

echo "=========================================="
echo "NEMI Integration Test Suite"
echo "=========================================="
echo ""

# Check if Supabase is running
echo "Checking Supabase local status..."
if npx supabase status > /dev/null 2>&1; then
  echo "✓ Supabase is running"
else
  echo "✗ Supabase is not running. Start it with: npm run supabase:start"
  exit 1
fi

echo ""
echo "Running test suites..."
echo ""

# Unit tests (don't need Supabase)
echo "1️⃣  Unit Tests (Validators)"
npm run test:unit || { echo "✗ Unit tests failed"; exit 1; }
echo ""

# TypeScript check
echo "2️⃣  TypeScript Check"
npm run typecheck || { echo "✗ TypeScript errors found"; exit 1; }
echo ""

# Linting
echo "3️⃣  Linting"
npm run lint || { echo "✗ Linting errors found"; exit 1; }
echo ""

# Build
echo "4️⃣  Build"
npm run build || { echo "✗ Build failed"; exit 1; }
echo ""

# Integration tests (require Supabase)
echo "5️⃣  Integration Tests"
echo "   Note: These tests require manual setup."
echo "   See: tests/integration/SETUP.md"
echo ""

# SQL tests
echo "   - RLS policies: See tests/sql/rls-verification.sql"
echo "   - Concurrency: See tests/sql/concurrency.sql"
echo "   - Cancelations: See tests/sql/cancelations.sql"
echo "   - Offline: See tests/sql/offline.sql"
echo "   - Multizone: See tests/sql/multizone.sql"
echo ""

echo "=========================================="
echo "✓ All executable tests passed!"
echo ""
echo "Remaining tests require:"
echo "  1. Supabase local running (npm run supabase:start)"
echo "  2. Migrations applied (npm run supabase:reset)"
echo "  3. Test users created"
echo "  4. Manual SQL execution or Playwright E2E"
echo "=========================================="
