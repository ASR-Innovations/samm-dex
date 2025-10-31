#!/bin/bash

echo "=========================================="
echo "SAMM Router Complete Test"
echo "=========================================="
echo ""

echo "1. Loading pools to router..."
node scripts/load-pools-to-router.js deployment-data/12-pools-devnet-1761808547140.json
echo ""

echo "2. Checking router stats..."
curl -s http://localhost:3000/api/stats | python3 -m json.tool
echo ""

echo "3. Listing all shards..."
curl -s http://localhost:3000/api/shards | python3 -m json.tool | head -100
echo ""

echo "4. Getting USDC/SOL shards..."
USDC="HH6vDmmyD1QvzZjWXi1aWQ8nvWZCptMZkEY6fwg5ZoqD"
SOL="Fpw1yC6uxxT3W8rimF58CGEQQEZWNDF9br4X6zq5Z7kV"
curl -s "http://localhost:3000/api/shards/pair/$USDC/$SOL" | python3 -m json.tool
echo ""

echo "=========================================="
echo "Test Complete!"
echo "=========================================="
