#!/bin/bash
set -e

echo "======================================"
echo "SAMM Simple Test (Without Full Orchestration)"
echo "======================================"
echo ""

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}This script will guide you through testing SAMM manually${NC}"
echo ""

# Step 1: Check if pools are deployed
echo "Step 1: Check for deployed pools"
echo "---------------------------------"

if ls deployment-data/pools-*.json 1> /dev/null 2>&1; then
    LATEST_DEPLOYMENT=$(ls -t deployment-data/pools-*.json | head -1)
    echo -e "${GREEN}✓ Found existing deployment: $LATEST_DEPLOYMENT${NC}"
    echo ""
    read -p "Use this deployment? (y/n) " -n 1 -r
    echo ""
    
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        echo "Deploying new pools..."
        cd scripts
        npm install
        npx ts-node deploy-multiple-pools.ts
        cd ..
        LATEST_DEPLOYMENT=$(ls -t deployment-data/pools-*.json | head -1)
    fi
else
    echo -e "${YELLOW}No existing deployments found${NC}"
    echo "Deploying new pools..."
    cd scripts
    npm install
    npx ts-node deploy-multiple-pools.ts
    cd ..
    LATEST_DEPLOYMENT=$(ls -t deployment-data/pools-*.json | head -1)
fi

echo ""
echo -e "${GREEN}Using deployment: $LATEST_DEPLOYMENT${NC}"
echo ""

# Step 2: Start router service
echo "Step 2: Start Router Service"
echo "-----------------------------"
echo ""
echo -e "${YELLOW}Please start the router service in a separate terminal:${NC}"
echo ""
echo "  cd services/router"
echo "  npm install"
echo "  npm run dev"
echo ""
read -p "Press Enter when router service is running..."
echo ""

# Step 3: Wait for router to be ready
echo "Checking if router service is ready..."
MAX_ATTEMPTS=10
for i in $(seq 1 $MAX_ATTEMPTS); do
    if curl -s http://localhost:3000/api/health > /dev/null 2>&1; then
        echo -e "${GREEN}✓ Router service is ready${NC}"
        break
    fi
    
    if [ $i -eq $MAX_ATTEMPTS ]; then
        echo -e "${RED}❌ Router service not responding${NC}"
        echo "Please make sure it's running on port 3000"
        exit 1
    fi
    
    echo "Waiting... ($i/$MAX_ATTEMPTS)"
    sleep 2
done

echo ""

# Step 4: Run tests
echo "Step 3: Run Router Tests"
echo "------------------------"
echo ""

cd scripts
npx ts-node test-router-with-pools.ts "../$LATEST_DEPLOYMENT"
cd ..

echo ""
echo -e "${GREEN}======================================"
echo "Test Complete!"
echo "======================================${NC}"
echo ""
echo "Results saved in: test-results/"
echo ""
echo "View results:"
echo "  - JSON: test-results/router-test-*.json"
echo "  - CSV: test-results/router-test-*.csv"
echo "  - Report: test-results/router-test-*-report.md"
echo "  - Charts: test-results/router-test-*-charts.txt"
echo ""