#!/bin/bash
# Run the Screener.in scraper and generate reports for all stocks.
#
# Usage: ./run_all.sh
#   or:  ./run_all.sh --headed  (to see the browser)

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLAYWRIGHT_DIR="$SCRIPT_DIR/playwright"
OUTPUT_DIR="$PLAYWRIGHT_DIR/output"

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Screener.in Scraper & Report Generator"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# ── Step 1: Run Playwright Scraper ──
echo ""
echo "📡 Step 1: Running Playwright scraper..."
cd "$PLAYWRIGHT_DIR"

HEADED_FLAG=""
if [ "$1" = "--headed" ]; then
    HEADED_FLAG="--headed"
fi

npx playwright test screener-scraper.spec.js $HEADED_FLAG

# ── Step 2: Generate Reports ──
echo ""
echo "📝 Step 2: Generating HTML reports..."

if [ ! -d "$OUTPUT_DIR" ]; then
    echo "❌ Error: No output directory found. Did the scraper run successfully?"
    exit 1
fi

REPORT_COUNT=0
for STOCK_DIR in "$OUTPUT_DIR"/*/; do
    STOCK_NAME=$(basename "$STOCK_DIR")
    XLSX="$STOCK_DIR/export.xlsx"
    SHAREHOLDING="$STOCK_DIR/shareholding.json"
    REPORT="$STOCK_DIR/report.html"

    if [ ! -f "$XLSX" ]; then
        echo "  ⚠️  Skipping $STOCK_NAME — no export.xlsx found"
        continue
    fi

    echo "  📊 Generating report for $STOCK_NAME..."

    ARGS="--xlsx $XLSX --output $REPORT"
    if [ -f "$SHAREHOLDING" ]; then
        ARGS="$ARGS --shareholding-json $SHAREHOLDING"
    fi

    python3 "$SCRIPT_DIR/generate_report.py" $ARGS
    REPORT_COUNT=$((REPORT_COUNT + 1))
done

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  ✅ Done! Generated $REPORT_COUNT reports."
echo "  📁 Reports saved in: $OUTPUT_DIR"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
