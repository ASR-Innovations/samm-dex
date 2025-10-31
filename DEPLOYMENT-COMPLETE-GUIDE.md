# 🚀 SAMM Complete Deployment Guide

## Overview

This guide covers deploying **2 production APIs** to your server:

1. **Router API** (Port 3000) - Trade routing and shard selection
2. **Liquidity API** (Port 3001) - Liquidity deposit routing

**Server**: 209.38.123.139  
**User**: root  
**Method**: SSH + rsync + PM2

---

## Prerequisites

### On Your Local Machine
- ✅ Node.js 18+ installed
- ✅ SSH access to server (private key)
- ✅ rsync installed
- ✅ Git repository cloned

### On Server (209.38.123.139)
- ✅ Node.js 18+ installed
- ✅ PM2 installed (`npm install -g pm2`)
- ✅ Ports 3000 and 3001 open
- ✅ Root or sudo access

---

## Quick Deployment (Automated)

### Option 1: Using Deployment Script

```bash
# Set environment variables
export REMOTE_HOST=209.38.123.139
export REMOTE_USER=root
export SSH_PRIVATE_KEY=~/.ssh/id_rsa

# Run deployment script
chmod +x deploy-to-server.sh
./deploy-to-server.sh
```

This will:
1. Build both APIs locally
2. Deploy to server via rsync
3. Start services with PM2
4. Verify health

### Option 2: Using GitHub Actions

1. Add secrets to your GitHub repository:
   - `SSH_PRIVATE_KEY`: Your SSH private key
   - `REMOTE_HOST`: 209.38.123.139
   - `REMOTE_USER`: root

2. Push to main branch:
```bash
git add .
git commit -m "Deploy SAMM APIs"
git push origin main
```

3. GitHub Actions will automatically deploy both APIs

---

## Manual Deployment (Step-by-Step)

### Step 1: Prepare Server

```bash
# SSH into server
ssh root@209.38.123.139

# Install Node.js (if not installed)
curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
apt-get install -y nodejs

# Install PM2
npm install -g pm2

# Create directories
mkdir -p /opt/samm/router
mkdir -p /opt/samm/liquidity

# Exit SSH
exit
```

### Step 2: Build Router API Locally

```bash
cd services/router

# Install dependencies
npm install

# Build TypeScript
npm run build

# Verify build
ls -la dist/
```

### Step 3: Deploy Router API

```bash
# From project root
rsync -avz -e "ssh" --delete \
  services/router/dist/ \
  services/router/node_modules/ \
  services/router/package.json \
  deployment-data/12-pools-devnet-1761849195877.json \
  root@209.38.123.139:/opt/samm/router/

# Create .env file on server
ssh root@209.38.123.139 << 'EOF'
cat > /opt/samm/router/.env << ENVEOF
PORT=3000
RPC_ENDPOINT=https://api.devnet.solana.com
PROGRAM_ID=6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z
REFRESH_INTERVAL=10000
C_THRESHOLD=0.1
ENABLE_CACHE=true
CACHE_TTL=30000
MAX_SHARDS_PER_PAIR=100
SKIP_INITIAL_DISCOVERY=false
ENVEOF
EOF

# Create PM2 config on server
ssh root@209.38.123.139 << 'EOF'
cat > /opt/samm/router/ecosystem.config.js << PMEOF
module.exports = {
  apps: [{
    name: 'samm-router',
    script: 'dist/index.js',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    }
  }]
};
PMEOF
EOF

# Start Router API
ssh root@209.38.123.139 << 'EOF'
cd /opt/samm/router
pm2 delete samm-router || true
pm2 start ecosystem.config.js
pm2 save
EOF
```

### Step 4: Build & Deploy Liquidity API

```bash
# Create Liquidity API locally
mkdir -p deploy/liquidity/src

# Copy liquidity router
cp services/liquidity-router/LiquidityRouter.ts deploy/liquidity/src/

# Create server file (see deploy-to-server.sh for full content)
# ... create index.ts, package.json, tsconfig.json

# Build
cd deploy/liquidity
npm install
npm run build
cd ../..

# Deploy
rsync -avz -e "ssh" --delete \
  deploy/liquidity/ \
  root@209.38.123.139:/opt/samm/liquidity/

# Start Liquidity API
ssh root@209.38.123.139 << 'EOF'
cd /opt/samm/liquidity
pm2 delete samm-liquidity || true
pm2 start ecosystem.config.js
pm2 save
pm2 startup systemd
EOF
```

---

## Verification

### Check Services Status

```bash
ssh root@209.38.123.139 "pm2 list"
```

Expected output:
```
┌─────┬──────────────────┬─────────┬─────────┬──────────┐
│ id  │ name             │ status  │ cpu     │ memory   │
├─────┼──────────────────┼─────────┼─────────┼──────────┤
│ 0   │ samm-router      │ online  │ 0%      │ 45.2mb   │
│ 1   │ samm-liquidity   │ online  │ 0%      │ 42.8mb   │
└─────┴──────────────────┴─────────┴─────────┴──────────┘
```

### Test APIs

```bash
# Test Router API
curl http://209.38.123.139:3000/api/health

# Expected response:
{
  "status": "healthy",
  "timestamp": "2025-10-31T...",
  "shardsDiscovered": 12,
  "uptime": 3600
}

# Test Liquidity API
curl http://209.38.123.139:3001/api/health

# Expected response:
{
  "status": "healthy",
  "service": "liquidity-api",
  "timestamp": "2025-10-31T...",
  "poolsLoaded": 12
}
```

### Test Routing

```bash
# Test trade routing
curl -X POST http://209.38.123.139:3000/api/route \
  -H "Content-Type: application/json" \
  -d '{
    "tokenA": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
    "tokenB": "7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r",
    "inputToken": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
    "outputAmount": 10000000
  }'

# Test liquidity routing
curl -X POST http://209.38.123.139:3001/api/liquidity/route \
  -H "Content-Type: application/json" \
  -d '{
    "tokenA": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
    "tokenB": "7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r",
    "depositAmount": 10000
  }'
```

---

## API Documentation

### Router API (Port 3000)

#### Endpoints

**GET /api/health**
```bash
curl http://209.38.123.139:3000/api/health
```

**GET /api/shards**
```bash
curl http://209.38.123.139:3000/api/shards
```

**POST /api/route**
```bash
curl -X POST http://209.38.123.139:3000/api/route \
  -H "Content-Type: application/json" \
  -d '{
    "tokenA": "USDC_MINT",
    "tokenB": "SOL_MINT",
    "inputToken": "USDC_MINT",
    "outputAmount": 10000000
  }'
```

Response:
```json
{
  "success": true,
  "decision": {
    "shard": {
      "id": "DtSqAzu4bzXByKTo9tZEcBgjQ5SFzuSbPnNN49KUCn2V",
      "isSmallest": true
    },
    "reason": "Smallest shard - optimal for c-smaller-better",
    "estimatedFee": 0.01131
  }
}
```

### Liquidity API (Port 3001)

#### Endpoints

**GET /api/health**
```bash
curl http://209.38.123.139:3001/api/health
```

**POST /api/liquidity/route**
```bash
curl -X POST http://209.38.123.139:3001/api/liquidity/route \
  -H "Content-Type: application/json" \
  -d '{
    "tokenA": "USDC_MINT",
    "tokenB": "SOL_MINT",
    "depositAmount": 10000
  }'
```

Response:
```json
{
  "success": true,
  "recommendation": {
    "targetShard": "DtSqAzu4bzXByKTo9tZEcBgjQ5SFzuSbPnNN49KUCn2V",
    "reason": "Smallest shard - fillup strategy",
    "tokenAAmount": 5000,
    "tokenBAmount": 49.9,
    "isSmallestShard": true
  }
}
```

---

## Monitoring

### View Logs

```bash
# Router API logs
ssh root@209.38.123.139 "pm2 logs samm-router"

# Liquidity API logs
ssh root@209.38.123.139 "pm2 logs samm-liquidity"

# All logs
ssh root@209.38.123.139 "pm2 logs"
```

### Monitor Performance

```bash
ssh root@209.38.123.139 "pm2 monit"
```

### Check Resource Usage

```bash
ssh root@209.38.123.139 "pm2 status"
```

---

## Maintenance

### Restart Services

```bash
# Restart Router API
ssh root@209.38.123.139 "pm2 restart samm-router"

# Restart Liquidity API
ssh root@209.38.123.139 "pm2 restart samm-liquidity"

# Restart all
ssh root@209.38.123.139 "pm2 restart all"
```

### Stop Services

```bash
ssh root@209.38.123.139 "pm2 stop samm-router samm-liquidity"
```

### Update Deployment

```bash
# Re-run deployment script
./deploy-to-server.sh

# Or push to GitHub (if using Actions)
git push origin main
```

---

## Troubleshooting

### Service Won't Start

```bash
# Check logs
ssh root@209.38.123.139 "pm2 logs samm-router --lines 50"

# Check if port is in use
ssh root@209.38.123.139 "lsof -i :3000"

# Kill process on port
ssh root@209.38.123.139 "kill -9 \$(lsof -t -i:3000)"
```

### API Not Responding

```bash
# Check if service is running
ssh root@209.38.123.139 "pm2 status"

# Check firewall
ssh root@209.38.123.139 "ufw status"

# Allow ports
ssh root@209.38.123.139 "ufw allow 3000 && ufw allow 3001"
```

### High Memory Usage

```bash
# Restart with memory limit
ssh root@209.38.123.139 << 'EOF'
pm2 delete samm-router
pm2 start /opt/samm/router/ecosystem.config.js --max-memory-restart 500M
EOF
```

---

## Security Checklist

- ✅ Use SSH keys (not passwords)
- ✅ Configure firewall (ufw)
- ✅ Use HTTPS (nginx reverse proxy)
- ✅ Set up rate limiting
- ✅ Enable PM2 monitoring
- ✅ Regular backups
- ✅ Update dependencies

---

## Production Checklist

- ✅ Both APIs deployed and running
- ✅ Health checks passing
- ✅ PM2 configured for auto-restart
- ✅ Logs being collected
- ✅ Monitoring in place
- ✅ Firewall configured
- ✅ SSL/TLS configured (optional)
- ✅ Backup strategy defined

---

## Support

### Logs Location
- Router: `/opt/samm/router/`
- Liquidity: `/opt/samm/liquidity/`
- PM2 logs: `~/.pm2/logs/`

### Useful Commands
```bash
# View all PM2 processes
pm2 list

# View logs
pm2 logs

# Monitor resources
pm2 monit

# Restart all
pm2 restart all

# Save PM2 config
pm2 save

# Setup startup script
pm2 startup
```

---

**Deployment Complete!** 🎉

Your SAMM APIs are now live at:
- **Router API**: http://209.38.123.139:3000
- **Liquidity API**: http://209.38.123.139:3001
