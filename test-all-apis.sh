#!/bin/bash

API_URL="http://209.38.123.139:3000"

echo "=========================================="
echo "SAMM Router API - Complete Test Suite"
echo "=========================================="
echo ""

echo "1. Testing Root Endpoint"
echo "----------------------------------------"
curl -s $API_URL | python3 -m json.tool
echo ""

echo "2. Testing Health Check"
echo "----------------------------------------"
curl -s $API_URL/api/health | python3 -m json.tool
echo ""

echo "3. Testing Stats"
echo "----------------------------------------"
curl -s $API_URL/api/stats | python3 -m json.tool
echo ""

echo "4. Testing Get All Shards"
echo "----------------------------------------"
curl -s $API_URL/api/shards | python3 -c "
import sys, json
data = json.load(sys.stdin)
print(f'Total Shards: {data[\"data\"][\"count\"]}')
print('')
for i, shard in enumerate(data['data']['shards'], 1):
    pair = shard['tokenPair']
    reserves = shard['reserves']
    print(f'{i}. Pool: {shard[\"id\"][:8]}...')
    print(f'   Pair: {pair[\"tokenA\"][:8]}/{pair[\"tokenB\"][:8]}')
    print(f'   Reserve A: {reserves[\"tokenA\"]}')
    print(f'   Reserve B: {reserves[\"tokenB\"]}')
    print('')
"
echo ""

echo "5. Testing Route - USDC to USDT (121 USDC)"
echo "----------------------------------------"
curl -s -X POST $API_URL/api/route \
  -H "Content-Type: application/json" \
  -d '{
    "tokenA": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
    "tokenB": "F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu",
    "inputToken": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
    "inputAmount": "121000000",
    "trader": "HzkaW8LY5uDaDpSvEscSEcrTnngSgwAvsQZzVzCk6TvX"
  }' | python3 -c "
import sys, json
data = json.load(sys.stdin)
if data['success']:
    shard = data['data']['shard']
    print(f'Selected Shard: {shard[\"id\"]}')
    print(f'Expected Output: {int(data[\"data\"][\"expectedOutput\"]) / 1e6} USDT')
    print(f'Price Impact: {data[\"data\"][\"priceImpact\"] * 100:.2f}%')
    print(f'Reason: {data[\"data\"][\"reason\"]}')
    print('')
    print('For Frontend:')
    expected = int(data['data']['expectedOutput'])
    minimum = int(expected * 0.95)
    print(f'  Expected Output (raw): {expected}')
    print(f'  Minimum Output (5% slippage): {minimum}')
    print(f'  Pool Address: {shard[\"address\"]}')
else:
    print(f'Error: {data[\"error\"]}')
"
echo ""

echo "6. Testing Route - USDC to SOL (50 USDC)"
echo "----------------------------------------"
curl -s -X POST $API_URL/api/route \
  -H "Content-Type: application/json" \
  -d '{
    "tokenA": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
    "tokenB": "7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r",
    "inputToken": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
    "inputAmount": "50000000",
    "trader": "HzkaW8LY5uDaDpSvEscSEcrTnngSgwAvsQZzVzCk6TvX"
  }' | python3 -c "
import sys, json
data = json.load(sys.stdin)
if data['success']:
    shard = data['data']['shard']
    print(f'Selected Shard: {shard[\"id\"]}')
    print(f'Expected Output: {int(data[\"data\"][\"expectedOutput\"]) / 1e9} SOL')
    print(f'Price Impact: {data[\"data\"][\"priceImpact\"] * 100:.2f}%')
    print(f'Pool Address: {shard[\"address\"]}')
else:
    print(f'Error: {data[\"error\"]}')
"
echo ""

echo "7. Testing Get Shards for Specific Pair (USDC/USDT)"
echo "----------------------------------------"
curl -s "$API_URL/api/shards/pair/BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa/F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu" | python3 -c "
import sys, json
data = json.load(sys.stdin)
if data['success']:
    print(f'Found {data[\"data\"][\"count\"]} shards for USDC/USDT')
    for i, shard in enumerate(data['data']['shards'], 1):
        reserves = shard['reserves']
        print(f'{i}. {shard[\"id\"][:8]}... - Reserve A: {int(reserves[\"tokenA\"]) / 1e6} USDC, Reserve B: {int(reserves[\"tokenB\"]) / 1e6} USDT')
else:
    print(f'Error: {data[\"error\"]}')
"
echo ""

echo "=========================================="
echo "✅ All API Tests Complete"
echo "=========================================="
echo ""
echo "API is running at: $API_URL"
echo "Total Shards Loaded: 12"
echo "Token Pairs: USDC/SOL, USDC/USDT, ETH/SOL"
echo ""
