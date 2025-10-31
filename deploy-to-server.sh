#!/bin/bash

# SAMM Server Deployment Script
# Deploys both Router API (port 3000) and Liquidity API (port 3001)

set -e

# Configuration
SERVER_HOST="${REMOTE_HOST:-209.38.123.139}"
SERVER_USER="${REMOTE_USER:-root}"
SSH_KEY="${SSH_PRIVATE_KEY:-~/.ssh/id_rsa}"

echo "🚀 SAMM Server Deployment"
echo "========================="
echo ""
echo "Server: $SERVER_USER@$SERVER_HOST"
echo ""

# Check if SSH key exists
if [ ! -f "$SSH_KEY" ]; then
    echo "❌ SSH key not found: $SSH_KEY"
    echo "Please set SSH_PRIVATE_KEY environment variable or place key at ~/.ssh/id_rsa"
    exit 1
fi

# Test SSH connection
echo "Testing SSH connection..."
ssh -i "$SSH_KEY" -o ConnectTimeout=10 "$SERVER_USER@$SERVER_HOST" "echo '✅ SSH connection successful'" || {
    echo "❌ SSH connection failed"
    exit 1
}

echo ""
echo "📦 Step 1: Preparing deployment packages..."
echo ""

# Create deployment directories
mkdir -p deploy/router deploy/liquidity

# Build Router API
echo "Building Router API..."
cd services/router
npm install
npm run build
cd ../..

# Copy Router files
cp -r services/router/dist deploy/router/
cp -r services/router/node_modules deploy/router/
cp services/router/package.json deploy/router/
cp deployment-data/12-pools-devnet-1761849195877.json deploy/router/deployment-data.json

# Create Router .env
cat > deploy/router/.env << EOF
PORT=3000
RPC_ENDPOINT=https://api.devnet.solana.com
PROGRAM_ID=6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z
REFRESH_INTERVAL=10000
C_THRESHOLD=0.1
ENABLE_CACHE=true
CACHE_TTL=30000
MAX_SHARDS_PER_PAIR=100
SKIP_INITIAL_DISCOVERY=false
EOF

# Create Router PM2 config
cat > deploy/router/ecosystem.config.js << EOF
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
EOF

echo "✅ Router API package ready"
echo ""

# Build Liquidity API
echo "Building Liquidity API..."

# Create Liquidity API structure
mkdir -p deploy/liquidity/src

# Copy liquidity router
cp services/liquidity-router/LiquidityRouter.ts deploy/liquidity/src/

# Create Liquidity API server
cat > deploy/liquidity/src/index.ts << 'EOFAPI'
import express from 'express';
import cors from 'cors';
import { Connection, PublicKey } from '@solana/web3.js';
import { LiquidityRouter } from './LiquidityRouter';
import * as dotenv from 'dotenv';
import fs from 'fs';

dotenv.config();

const app = express();
const PORT = parseInt(process.env.PORT || '3001');
const RPC_ENDPOINT = process.env.RPC_ENDPOINT || 'https://api.devnet.solana.com';
const PROGRAM_ID = process.env.PROGRAM_ID || '6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z';

app.use(cors());
app.use(express.json());

const connection = new Connection(RPC_ENDPOINT, 'confirmed');
const programId = new PublicKey(PROGRAM_ID);
const liquidityRouter = new LiquidityRouter(connection, programId);

const deploymentData = JSON.parse(fs.readFileSync('./deployment-data.json', 'utf8'));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'liquidity-api',
    timestamp: new Date().toISOString(),
    poolsLoaded: deploymentData.pools.length,
  });
});

app.post('/api/liquidity/route', async (req, res) => {
  try {
    const { tokenA, tokenB, depositAmount } = req.body;
    
    if (!tokenA || !tokenB || !depositAmount) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields'
      });
    }
    
    const shards = deploymentData.pools.filter(
      (p: any) => p.tokenA === tokenA && p.tokenB === tokenB
    );
    
    const recommendation = await liquidityRouter.getLiquidityRouting(
      { tokenA: new PublicKey(tokenA), tokenB: new PublicKey(tokenB) },
      shards,
      depositAmount
    );
    
    res.json({
      success: true,
      recommendation: {
        targetShard: recommendation.targetShard.shardId,
        reason: recommendation.reason,
        tokenAAmount: recommendation.tokenAAmount,
        tokenBAmount: recommendation.tokenBAmount,
        isSmallestShard: recommendation.isSmallestShard,
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/', (req, res) => {
  res.json({
    service: 'SAMM Liquidity API',
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      route: 'POST /api/liquidity/route',
    }
  });
});

app.listen(PORT, () => {
  console.log(`🌊 SAMM Liquidity API running on port ${PORT}`);
});
EOFAPI

# Create package.json
cat > deploy/liquidity/package.json << 'EOF'
{
  "name": "samm-liquidity-api",
  "version": "1.0.0",
  "main": "dist/index.js",
  "scripts": {
    "build": "tsc",
    "start": "node dist/index.js"
  },
  "dependencies": {
    "@solana/web3.js": "^1.87.6",
    "@solana/spl-token": "^0.3.9",
    "express": "^4.18.2",
    "cors": "^2.8.5",
    "dotenv": "^16.3.1"
  },
  "devDependencies": {
    "@types/express": "^4.17.20",
    "@types/cors": "^2.8.15",
    "@types/node": "^20.9.0",
    "typescript": "^5.2.2"
  }
}
EOF

# Create tsconfig.json
cat > deploy/liquidity/tsconfig.json << 'EOF'
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "lib": ["ES2020"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules"]
}
EOF

# Build Liquidity API
cd deploy/liquidity
npm install
npm run build
cd ../..

# Copy deployment data
cp deployment-data/12-pools-devnet-1761849195877.json deploy/liquidity/deployment-data.json

# Create Liquidity .env
cat > deploy/liquidity/.env << EOF
PORT=3001
RPC_ENDPOINT=https://api.devnet.solana.com
PROGRAM_ID=6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z
EOF

# Create Liquidity PM2 config
cat > deploy/liquidity/ecosystem.config.js << EOF
module.exports = {
  apps: [{
    name: 'samm-liquidity',
    script: 'dist/index.js',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 3001
    }
  }]
};
EOF

echo "✅ Liquidity API package ready"
echo ""

# Deploy to server
echo "📤 Step 2: Deploying to server..."
echo ""

# Create directories on server
ssh -i "$SSH_KEY" "$SERVER_USER@$SERVER_HOST" "mkdir -p /opt/samm/router /opt/samm/liquidity"

# Deploy Router API
echo "Deploying Router API..."
rsync -avz -e "ssh -i $SSH_KEY" --delete deploy/router/ "$SERVER_USER@$SERVER_HOST:/opt/samm/router/"

# Deploy Liquidity API
echo "Deploying Liquidity API..."
rsync -avz -e "ssh -i $SSH_KEY" --delete deploy/liquidity/ "$SERVER_USER@$SERVER_HOST:/opt/samm/liquidity/"

echo "✅ Files deployed"
echo ""

# Install PM2 and start services
echo "🔧 Step 3: Starting services..."
echo ""

ssh -i "$SSH_KEY" "$SERVER_USER@$SERVER_HOST" << 'EOFREMOTE'
# Install PM2 if not installed
if ! command -v pm2 &> /dev/null; then
    echo "Installing PM2..."
    npm install -g pm2
fi

# Start Router API
echo "Starting Router API (port 3000)..."
cd /opt/samm/router
pm2 delete samm-router 2>/dev/null || true
pm2 start ecosystem.config.js
pm2 save

# Start Liquidity API
echo "Starting Liquidity API (port 3001)..."
cd /opt/samm/liquidity
pm2 delete samm-liquidity 2>/dev/null || true
pm2 start ecosystem.config.js
pm2 save

# Setup PM2 startup
pm2 startup systemd -u root --hp /root

echo ""
echo "Waiting for services to start..."
sleep 5

# Check health
echo ""
echo "Checking Router API..."
curl -f http://localhost:3000/api/health || echo "⚠️  Router API not responding"

echo ""
echo "Checking Liquidity API..."
curl -f http://localhost:3001/api/health || echo "⚠️  Liquidity API not responding"

echo ""
echo "PM2 Status:"
pm2 list
EOFREMOTE

echo ""
echo "✅ Deployment complete!"
echo ""
echo "Services:"
echo "  Router API:     http://$SERVER_HOST:3000"
echo "  Liquidity API:  http://$SERVER_HOST:3001"
echo ""
echo "Test endpoints:"
echo "  curl http://$SERVER_HOST:3000/api/health"
echo "  curl http://$SERVER_HOST:3001/api/health"
echo ""
