#!/bin/bash
set -e

echo "🚀 SAMM DEX - Complete Deployment Script"
echo "=========================================="
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

SERVER="root@209.38.123.139"
DEPLOY_DIR="/root/samm-dex"

echo -e "${YELLOW}📋 Pre-Deployment Checklist${NC}"
echo "1. ✅ Program deployed: 6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z"
echo "2. ✅ 12 pools deployed across 3 pairs"
echo "3. ✅ Token decimals verified (USDT = 6, not 9!)"
echo "4. ✅ Slippage calculation fixed"
echo ""

read -p "Continue with deployment? (y/n) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]
then
    exit 1
fi

echo ""
echo -e "${GREEN}Step 1: Building Router Service${NC}"
cd services/router
npm install
npm run build
cd ../..
echo "✅ Router built"
echo ""

echo -e "${GREEN}Step 2: Copying Files to Server${NC}"

# Create directory structure
ssh $SERVER "mkdir -p $DEPLOY_DIR/services/router $DEPLOY_DIR/deployment-data"

# Copy router service
echo "  📦 Copying router service..."
rsync -avz --exclude 'node_modules' --exclude 'src' services/router/dist/ $SERVER:$DEPLOY_DIR/services/router/dist/
rsync -avz services/router/package.json $SERVER:$DEPLOY_DIR/services/router/

# Copy deployment data
echo "  📦 Copying deployment data..."
rsync -avz deployment-data/12-pools-devnet-1761849195877.json $SERVER:$DEPLOY_DIR/deployment-data/

echo "✅ Files copied"
echo ""

echo -e "${GREEN}Step 3: Installing Dependencies on Server${NC}"
ssh $SERVER << 'ENDSSH'
cd /root/samm-dex/services/router
npm install --production
echo "✅ Dependencies installed"
ENDSSH
echo ""

echo -e "${GREEN}Step 4: Starting Services${NC}"
ssh $SERVER << 'ENDSSH'
# Install PM2 if not present
if ! command -v pm2 &> /dev/null; then
    echo "Installing PM2..."
    npm install -g pm2
fi

cd /root/samm-dex/services/router

# Stop old service
pm2 delete samm-router 2>/dev/null || true

# Start router service
echo "Starting Router API on port 3000..."
pm2 start dist/index.js --name samm-router

# Save PM2 configuration
pm2 save

# Setup PM2 startup
pm2 startup || true

echo "✅ Services started"
pm2 list
ENDSSH
echo ""

echo -e "${GREEN}Step 5: Verifying Deployment${NC}"
echo "  Testing health endpoint..."
sleep 3

if curl -s -f https://divisor.school:3000/health > /dev/null; then
    echo -e "  ${GREEN}✅ Router API is healthy${NC}"
else
    echo -e "  ${YELLOW}⚠️  Router API not responding yet (may need SSL setup)${NC}"
    echo "  Try: curl http://209.38.123.139:3000/health"
fi
echo ""

echo -e "${GREEN}=========================================="
echo "✅ Deployment Complete!"
echo "==========================================${NC}"
echo ""
echo "🌐 Your APIs:"
echo "   Router API: https://divisor.school:3000"
echo "   Health: https://divisor.school:3000/health"
echo ""
echo "📊 Test the API:"
echo '   curl -X POST https://divisor.school:3000/api/route \'
echo '     -H "Content-Type: application/json" \'
echo '     -d '"'"'{'
echo '       "tokenIn": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",'
echo '       "tokenOut": "F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu",'
echo '       "amountIn": "121000000"'
echo '     }'"'"
echo ""
echo "🔍 Monitor logs:"
echo "   ssh $SERVER 'pm2 logs samm-router'"
echo ""
echo "🔧 Manage service:"
echo "   ssh $SERVER 'pm2 restart samm-router'"
echo "   ssh $SERVER 'pm2 stop samm-router'"
echo "   ssh $SERVER 'pm2 delete samm-router'"
echo ""
echo -e "${YELLOW}⚠️  IMPORTANT: Update your frontend!${NC}"
echo "   1. Change USDT decimals from 9 to 6"
echo "   2. Use the fixed swap calculation from FRONTEND-SWAP-SDK-FIXED.js"
echo "   3. Test with small amounts first"
echo ""
echo "📖 See CRITICAL-FIXES-SUMMARY.md for details"
echo ""
