#!/bin/bash
set -e

echo "🚀 Deploying SAMM DEX APIs to production server..."

SERVER="root@209.38.123.139"
DEPLOY_DIR="/root/samm-dex"

echo "📦 Step 1: Building Router API..."
cd services/router
npm install
npm run build
cd ../..

echo "📦 Step 2: Building Liquidity API..."
cd services/liquidity-router
npm install
npm run build
cd ../..

echo "📤 Step 3: Copying files to server..."
ssh $SERVER "mkdir -p $DEPLOY_DIR"

# Copy router service
rsync -avz --exclude 'node_modules' services/router/ $SERVER:$DEPLOY_DIR/services/router/

# Copy liquidity service
rsync -avz --exclude 'node_modules' services/liquidity-router/ $SERVER:$DEPLOY_DIR/services/liquidity-router/

# Copy deployment data
rsync -avz deployment-data/ $SERVER:$DEPLOY_DIR/deployment-data/

echo "🔧 Step 4: Installing dependencies on server..."
ssh $SERVER << 'ENDSSH'
cd /root/samm-dex

# Install Router dependencies
cd services/router
npm install --production
cd ../..

# Install Liquidity dependencies
cd services/liquidity-router
npm install --production
cd ../..

# Install PM2 if not present
npm install -g pm2

echo "🛑 Stopping old services..."
pm2 delete samm-router 2>/dev/null || true
pm2 delete samm-liquidity 2>/dev/null || true

echo "🚀 Starting Router API on port 3000..."
cd services/router
pm2 start dist/index.js --name samm-router -- --port 3000
cd ../..

echo "🚀 Starting Liquidity API on port 3001..."
cd services/liquidity-router
pm2 start dist/index.js --name samm-liquidity -- --port 3001
cd ../..

pm2 save
pm2 startup

echo "✅ Services started!"
pm2 list

ENDSSH

echo ""
echo "✅ Deployment complete!"
echo ""
echo "🌐 Your APIs are now live at:"
echo "   Router API:    https://divisor.school:3000"
echo "   Liquidity API: https://divisor.school:3001"
echo ""
echo "📊 Test the APIs:"
echo "   curl https://divisor.school:3000/health"
echo "   curl https://divisor.school:3001/health"
echo ""
echo "🔍 Monitor logs:"
echo "   ssh $SERVER 'pm2 logs samm-router'"
echo "   ssh $SERVER 'pm2 logs samm-liquidity'"
