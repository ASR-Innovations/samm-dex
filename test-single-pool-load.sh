#!/bin/bash

# Test loading a single pool to the router

echo "Testing single pool load..."
echo ""

# Create a minimal deployment data with just one pool
cat > /tmp/single-pool.json << 'EOF'
{
  "network": "devnet",
  "rpcUrl": "https://api.devnet.solana.com",
  "programId": "SwapsVeCiPHMUAtzQWZw7RjsKjgCjhwU55QGu4U1Szw",
  "pools": [
    {
      "poolAddress": "8BB2bDCpxGgPspffLRMoxtj42GdwLo662d8VyUYMXxu1",
      "tokenA": "HH6vDmmyD1QvzZjWXi1aWQ8nvWZCptMZkEY6fwg5ZoqD",
      "tokenB": "Fpw1yC6uxxT3W8rimF58CGEQQEZWNDF9br4X6zq5Z7kV",
      "tokenASymbol": "USDC",
      "tokenBSymbol": "SOL",
      "shardNumber": 1
    }
  ]
}
EOF

echo "Sending request to router..."
curl -X POST http://localhost:3000/api/shards/load \
  -H "Content-Type: application/json" \
  -d @/tmp/single-pool.json \
  -v

echo ""
echo ""
echo "Checking loaded shards..."
curl http://localhost:3000/api/shards

echo ""
