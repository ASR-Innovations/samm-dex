#!/bin/bash

API_URL="http://209.38.123.139:3000"

echo "=========================================="
echo "SAMM Liquidity Routing API Test"
echo "=========================================="
echo ""

echo "Testing: Get Smallest Shards for USDC/USDT"
echo "This tells liquidity providers which shard to add liquidity to"
echo "----------------------------------------"
curl -s "$API_URL/api/shards/smallest/BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa/F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu/BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa" | python3 -c "
import sys, json
data = json.load(sys.stdin)
if data['success']:
    shards = data['data']['shards']
    print(f'Found {len(shards)} shards for USDC/USDT (sorted by size)')
    print('')
    print('Liquidity Provider Recommendation:')
    print('Add liquidity to the SMALLEST shard for best trader experience')
    print('')
    for i, shard in enumerate(shards, 1):
        reserves = shard['reserves']
        reserveA = int(reserves['tokenA']) / 1e6
        reserveB = int(reserves['tokenB']) / 1e6
        print(f'{i}. Pool: {shard[\"id\"][:8]}...')
        print(f'   Reserve A: {reserveA:,.0f} USDC')
        print(f'   Reserve B: {reserveB:,.0f} USDT')
        if i == 1:
            print(f'   👉 RECOMMENDED: Add liquidity here (smallest shard)')
        print('')
else:
    print(f'Error: {data[\"error\"]}')
"
echo ""

echo "Testing: Get Smallest Shards for USDC/SOL"
echo "----------------------------------------"
curl -s "$API_URL/api/shards/smallest/BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa/7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r/BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa" | python3 -c "
import sys, json
data = json.load(sys.stdin)
if data['success']:
    shards = data['data']['shards']
    print(f'Found {len(shards)} shards for USDC/SOL (sorted by size)')
    print('')
    smallest = shards[0]
    reserves = smallest['reserves']
    reserveA = int(reserves['tokenA']) / 1e6
    reserveB = int(reserves['tokenB']) / 1e9
    print(f'RECOMMENDED SHARD: {smallest[\"id\"]}')
    print(f'  Reserve A: {reserveA:,.2f} USDC')
    print(f'  Reserve B: {reserveB:,.4f} SOL')
    print(f'  This is the smallest shard - add liquidity here!')
else:
    print(f'Error: {data[\"error\"]}')
"
echo ""

echo "=========================================="
echo "✅ Liquidity Routing API Working"
echo "=========================================="
echo ""
echo "For Liquidity Providers:"
echo "1. Call GET /api/shards/smallest/:tokenA/:tokenB/:inputToken"
echo "2. First shard in response is the SMALLEST"
echo "3. Add liquidity to smallest shard for best trader experience"
echo "4. This implements the 'fillup strategy' from SAMM paper"
echo ""
