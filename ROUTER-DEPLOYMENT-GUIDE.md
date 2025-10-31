# SAMM Router Service - Deployment Guide

## Quick Start

### 1. Configure Environment

```bash
cd services/router
cp .env.example .env
```

Edit `.env`:
```bash
PORT=3000
RPC_ENDPOINT=https://api.devnet.solana.com
PROGRAM_ID=6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z
REFRESH_INTERVAL=10000
C_THRESHOLD=0.1
ENABLE_CACHE=true
SKIP_INITIAL_DISCOVERY=false
```

### 2. Install & Build

```bash
npm install
npm run build
```

### 3. Start Service

```bash
npm start
```

Or use the deployment script:
```bash
chmod +x deploy-router.sh
./deploy-router.sh
```

---

## API Endpoints

### Health Check
```bash
GET http://localhost:3000/api/health
```

Response:
```json
{
  "status": "healthy",
  "timestamp": "2025-10-31T...",
  "shardsDiscovered": 12,
  "uptime": 3600
}
```

### Get All Shards
```bash
GET http://localhost:3000/api/shards
```

### Get Shards for Token Pair
```bash
GET http://localhost:3000/api/shards/pair/:tokenA/:tokenB
```

Example:
```bash
curl http://localhost:3000/api/shards/pair/BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa/7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r
```

### Route a Trade (Get Optimal Shard)
```bash
POST http://localhost:3000/api/route
Content-Type: application/json

{
  "tokenA": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
  "tokenB": "7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r",
  "inputToken": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
  "outputAmount": 1000000000
}
```

Response:
```json
{
  "success": true,
  "decision": {
    "shard": {
      "id": "DtSqAzu4bzXByKTo9tZEcBgjQ5SFzuSbPnNN49KUCn2V",
      "tokenA": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
      "tokenB": "7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r",
      "reserveA": 50050573000,
      "reserveB": 499500000000,
      "isSmallest": true
    },
    "reason": "Smallest shard - optimal for c-smaller-better property",
    "estimatedFee": 0.01131
  },
  "routingTime": 15
}
```

### Validate Trade Size
```bash
POST http://localhost:3000/api/validate
Content-Type: application/json

{
  "shardId": "DtSqAzu4bzXByKTo9tZEcBgjQ5SFzuSbPnNN49KUCn2V",
  "outputAmount": 1000000000
}
```

### Get Router Statistics
```bash
GET http://localhost:3000/api/stats
```

Response:
```json
{
  "totalShards": 12,
  "tokenPairs": 3,
  "routingDecisions": 156,
  "cacheHitRate": 0.45,
  "averageRoutingTime": 12.5,
  "uptime": 3600
}
```

---

## Testing the Router

### Test Script
```bash
# Create test script
cat > test-router-api.sh << 'EOF'
#!/bin/bash

BASE_URL="http://localhost:3000"

echo "Testing SAMM Router API"
echo "======================="
echo ""

# Health check
echo "1. Health Check:"
curl -s $BASE_URL/api/health | jq
echo ""

# Get all shards
echo "2. Get All Shards:"
curl -s $BASE_URL/api/shards | jq '.shards | length'
echo ""

# Get shards for USDC/SOL
echo "3. Get USDC/SOL Shards:"
curl -s "$BASE_URL/api/shards/pair/BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa/7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r" | jq
echo ""

# Route a trade
echo "4. Route Trade (10 USDC → SOL):"
curl -s -X POST $BASE_URL/api/route \
  -H "Content-Type: application/json" \
  -d '{
    "tokenA": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
    "tokenB": "7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r",
    "inputToken": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
    "outputAmount": 10000000
  }' | jq
echo ""

# Get stats
echo "5. Router Statistics:"
curl -s $BASE_URL/api/stats | jq
echo ""

echo "✅ All tests complete!"
EOF

chmod +x test-router-api.sh
./test-router-api.sh
```

---

## Integration Example

### JavaScript/TypeScript Client

```typescript
import axios from 'axios';

const ROUTER_URL = 'http://localhost:3000';

// Get optimal shard for trade
async function getOptimalShard(
  tokenA: string,
  tokenB: string,
  inputToken: string,
  outputAmount: number
) {
  const response = await axios.post(`${ROUTER_URL}/api/route`, {
    tokenA,
    tokenB,
    inputToken,
    outputAmount,
  });
  
  return response.data.decision.shard;
}

// Execute swap with routing
async function executeSwapWithRouting(
  tokenA: string,
  tokenB: string,
  amount: number
) {
  // Get optimal shard
  const routing = await axios.post(`${ROUTER_URL}/api/route`, {
    tokenA,
    tokenB,
    inputToken: tokenA,
    outputAmount: amount,
  });
  
  const shard = routing.data.decision.shard;
  
  console.log(`Routing to shard: ${shard.id}`);
  console.log(`Estimated fee: ${routing.data.decision.estimatedFee}%`);
  console.log(`Reason: ${routing.data.decision.reason}`);
  
  // Execute swap on selected shard
  // ... your swap execution code here
  
  return shard;
}

// Example usage
const USDC = 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa';
const SOL = '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r';

executeSwapWithRouting(USDC, SOL, 10_000_000) // 10 USDC
  .then(shard => console.log('Swap executed on shard:', shard.id))
  .catch(err => console.error('Error:', err));
```

---

## Monitoring

### View Logs
```bash
# If running with npm start
# Logs are output to console

# If running as service
journalctl -u samm-router -f
```

### Metrics Endpoint
```bash
GET http://localhost:3000/api/stats
```

### Health Monitoring
```bash
# Simple health check script
while true; do
  curl -s http://localhost:3000/api/health | jq '.status'
  sleep 10
done
```

---

## Production Deployment

### Using PM2

```bash
# Install PM2
npm install -g pm2

# Start service
pm2 start npm --name "samm-router" -- start

# View logs
pm2 logs samm-router

# Monitor
pm2 monit

# Auto-restart on reboot
pm2 startup
pm2 save
```

### Using Docker

```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .
RUN npm run build

EXPOSE 3000

CMD ["npm", "start"]
```

Build and run:
```bash
docker build -t samm-router .
docker run -p 3000:3000 --env-file .env samm-router
```

### Using systemd

Create `/etc/systemd/system/samm-router.service`:
```ini
[Unit]
Description=SAMM Router Service
After=network.target

[Service]
Type=simple
User=samm
WorkingDirectory=/opt/samm-router
Environment=NODE_ENV=production
ExecStart=/usr/bin/npm start
Restart=always

[Install]
WantedBy=multi-user.target
```

Enable and start:
```bash
sudo systemctl enable samm-router
sudo systemctl start samm-router
sudo systemctl status samm-router
```

---

## Troubleshooting

### Router not discovering shards
- Check RPC endpoint is accessible
- Verify PROGRAM_ID is correct
- Check deployment file exists and is valid

### High latency
- Increase CACHE_TTL
- Use a faster RPC endpoint (Alchemy, QuickNode)
- Reduce REFRESH_INTERVAL

### Memory issues
- Reduce MAX_SHARDS_PER_PAIR
- Disable cache (ENABLE_CACHE=false)
- Increase Node.js memory: `NODE_OPTIONS=--max-old-space-size=4096`

---

## Configuration Reference

| Variable | Default | Description |
|----------|---------|-------------|
| PORT | 3000 | HTTP server port |
| RPC_ENDPOINT | devnet | Solana RPC endpoint |
| PROGRAM_ID | (required) | SAMM program ID |
| REFRESH_INTERVAL | 10000 | Shard refresh interval (ms) |
| C_THRESHOLD | 0.1 | Trade size threshold |
| ENABLE_CACHE | true | Enable routing cache |
| CACHE_TTL | 30000 | Cache TTL (ms) |
| MAX_SHARDS_PER_PAIR | 100 | Max shards per token pair |
| SKIP_INITIAL_DISCOVERY | false | Skip discovery on startup |

---

## Support

For issues or questions:
- GitHub: https://github.com/your-repo/samm
- Documentation: https://docs.samm.io
- Discord: https://discord.gg/samm
