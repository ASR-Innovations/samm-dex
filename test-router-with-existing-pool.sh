#!/bin/bash

echo "=========================================="
echo "Testing Router with Existing SAMM Pool"
echo "=========================================="
echo ""

# Existing pool from devnet
POOL_ADDRESS="7opjpjfRDmwfewswuGzJi7DHckGJQUDbBARYobEu7E93"

echo "Pool Address: $POOL_ADDRESS"
echo ""

# Wait for router
echo "Waiting for router service..."
for i in {1..30}; do
  if curl -s http://localhost:3000/api/health > /dev/null 2>&1; then
    echo "✅ Router service is ready"
    break
  fi
  sleep 1
done

echo ""

# Load the pool manually
echo "Loading pool to router..."
curl -s -X POST http://localhost:3000/api/shards/load \
  -H "Content-Type: application/json" \
  -d '{
    "pools": [{
      "poolAddress": "'$POOL_ADDRESS'"
    }]
  }' | python3 -m json.tool

echo ""
echo ""

# Get router stats
echo "Router Statistics:"
curl -s http://localhost:3000/api/stats | python3 -m json.tool

echo ""
echo ""

# Get all shards
echo "All Shards:"
curl -s http://localhost:3000/api/shards | python3 -m json.tool

echo ""
