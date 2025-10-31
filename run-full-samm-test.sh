#!/bin/bash
set -e

echo "======================================"
echo "SAMM Full System Test"
echo "======================================"
echo ""

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

# Check prerequisites
echo -e "${BLUE}Checking prerequisites...${NC}"

if ! command -v node >/dev/null 2>&1; then
    echo -e "${RED}❌ Node.js not found${NC}"
    exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
    echo -e "${RED}❌ npm not found${NC}"
    exit 1
fi

echo -e "${GREEN}✓ Prerequisites OK${NC}"
echo ""

# Install dependencies
echo -e "${BLUE}Installing dependencies...${NC}"

# Install router service dependencies
if [ ! -d "services/router/node_modules" ]; then
    echo "Installing router service dependencies..."
    cd services/router
    npm install
    cd ../..
fi

# Install script dependencies
echo "Installing/updating script dependencies..."
cd scripts
npm install
cd ..

echo -e "${GREEN}✓ Dependencies installed${NC}"
echo ""

# Run full test
echo -e "${BLUE}Running full system test...${NC}"
echo ""

cd scripts
npm run full-test

echo ""
echo -e "${GREEN}======================================"
echo "Full System Test Complete!"
echo "======================================${NC}"
echo ""
echo "Check the following directories for results:"
echo "  - deployment-data/  : Pool deployment information"
echo "  - test-results/     : Test results and matrix data"
echo ""