#!/bin/bash
set -e

echo "======================================"
echo "SAMM Deployment Validation Script"
echo "======================================"
echo ""

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

NETWORK=${1:-devnet}

echo -e "${BLUE}Validating SAMM deployment for $NETWORK...${NC}"
echo ""

# Step 1: Validate program build
echo "Step 1: Validating program build..."
if [ -f "target/deploy/spl_token_swap.so" ]; then
    PROGRAM_SIZE=$(wc -c < target/deploy/spl_token_swap.so)
    echo -e "${GREEN}✓ Program binary found (${PROGRAM_SIZE} bytes)${NC}"
else
    echo -e "${RED}❌ Program binary not found${NC}"
    echo "Run: cd token-swap/program && cargo build-sbf"
    exit 1
fi

if [ -f "target/deploy/spl_token_swap-keypair.json" ]; then
    PROGRAM_ID=$(solana-keygen pubkey target/deploy/spl_token_swap-keypair.json)
    echo -e "${GREEN}✓ Program keypair found${NC}"
    echo "Program ID: $PROGRAM_ID"
else
    echo -e "${RED}❌ Program keypair not found${NC}"
    exit 1
fi

echo ""

# Step 2: Test SAMM fee structure
echo "Step 2: Testing SAMM fee structure..."
cd token-swap/program

if cargo test test_samm_fee_calculation_basic --quiet; then
    echo -e "${GREEN}✓ SAMM fee calculation test passed${NC}"
else
    echo -e "${RED}❌ SAMM fee calculation test failed${NC}"
    exit 1
fi

cd ../..
echo ""

# Step 3: Check network configuration
echo "Step 3: Checking network configuration..."

if [ "$NETWORK" = "devnet" ]; then
    RPC_URL="https://api.devnet.solana.com"
elif [ "$NETWORK" = "mainnet" ]; then
    RPC_URL="https://api.mainnet-beta.solana.com"
else
    echo -e "${RED}❌ Invalid network: $NETWORK${NC}"
    echo "Use: devnet or mainnet"
    exit 1
fi

echo "Network: $NETWORK"
echo "RPC URL: $RPC_URL"

# Test RPC connection
if curl -s -X POST -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"getVersion"}' $RPC_URL >/dev/null; then
    echo -e "${GREEN}✓ RPC connection successful${NC}"
else
    echo -e "${RED}❌ RPC connection failed${NC}"
    exit 1
fi

echo ""

# Step 4: Check wallet configuration
echo "Step 4: Checking wallet configuration..."

WALLET_ADDRESS=$(solana address 2>/dev/null || echo "")
if [ -n "$WALLET_ADDRESS" ]; then
    echo "Wallet address: $WALLET_ADDRESS"
    echo -e "${GREEN}✓ Wallet configured${NC}"
else
    echo -e "${RED}❌ No wallet configured${NC}"
    echo "Configure with: solana-keygen new"
    exit 1
fi

# Check balance
BALANCE=$(solana balance --url $RPC_URL 2>/dev/null || echo "0 SOL")
echo "Current balance: $BALANCE"

if [[ "$BALANCE" == "0 SOL" ]]; then
    echo -e "${YELLOW}⚠️  No SOL balance${NC}"
    if [ "$NETWORK" = "devnet" ]; then
        echo "Get devnet SOL from: https://faucet.solana.com/"
    else
        echo "Fund your wallet with SOL for mainnet deployment"
    fi
else
    echo -e "${GREEN}✓ Wallet has SOL balance${NC}"
fi

echo ""

# Step 5: Check program deployment status
echo "Step 5: Checking program deployment status..."

if solana program show $PROGRAM_ID --url $RPC_URL >/dev/null 2>&1; then
    echo -e "${GREEN}✓ SAMM program is deployed on $NETWORK${NC}"
    
    # Get program info
    PROGRAM_INFO=$(solana program show $PROGRAM_ID --url $RPC_URL 2>/dev/null)
    echo "Program deployment info:"
    echo "$PROGRAM_INFO" | grep -E "(Program Id|Owner|ProgramData Address|Authority|Last Deployed In Slot)" || true
    
else
    echo -e "${YELLOW}⚠️  SAMM program not deployed on $NETWORK${NC}"
    echo "Deploy with: ./deploy-samm.sh $NETWORK"
fi

echo ""

# Step 6: Validate deployment configuration
echo "Step 6: Validating deployment configuration..."

if [ -f ".kiro/deployment/config.json" ]; then
    echo -e "${GREEN}✓ Deployment configuration found${NC}"
    
    if command -v jq >/dev/null 2>&1; then
        CONFIGURED_RPC=$(jq -r ".networks.$NETWORK.rpc_url" .kiro/deployment/config.json 2>/dev/null || echo "")
        if [ "$CONFIGURED_RPC" = "$RPC_URL" ]; then
            echo -e "${GREEN}✓ RPC URL matches configuration${NC}"
        else
            echo -e "${YELLOW}⚠️  RPC URL mismatch in configuration${NC}"
        fi
    fi
else
    echo -e "${YELLOW}⚠️  No deployment configuration found${NC}"
    echo "Run: ./deploy-samm.sh $NETWORK (will create configuration)"
fi

# Check for deployment info
DEPLOYMENT_FILE=".kiro/deployment/deployment-$NETWORK.json"
if [ -f "$DEPLOYMENT_FILE" ]; then
    echo -e "${GREEN}✓ Deployment info found: $DEPLOYMENT_FILE${NC}"
    
    if command -v jq >/dev/null 2>&1; then
        DEPLOYED_ID=$(jq -r ".program_id" "$DEPLOYMENT_FILE" 2>/dev/null || echo "")
        if [ "$DEPLOYED_ID" = "$PROGRAM_ID" ]; then
            echo -e "${GREEN}✓ Program ID matches deployment record${NC}"
        else
            echo -e "${YELLOW}⚠️  Program ID mismatch in deployment record${NC}"
        fi
    fi
else
    echo -e "${YELLOW}⚠️  No deployment info found${NC}"
fi

echo ""

# Step 7: Test basic operations (if deployed)
echo "Step 7: Testing basic operations..."

if solana program show $PROGRAM_ID --url $RPC_URL >/dev/null 2>&1; then
    echo "Program is deployed, testing basic operations..."
    
    # Check if JS dependencies are available
    if [ -d "token-swap/js/node_modules" ]; then
        echo -e "${GREEN}✓ JS dependencies found${NC}"
    else
        echo -e "${YELLOW}⚠️  JS dependencies not found${NC}"
        echo "Install with: cd token-swap/js && npm install"
    fi
    
    # Look for existing pool files
    POOL_FILES=$(ls token-swap/js/pool-$NETWORK-*.json 2>/dev/null | wc -l)
    if [ "$POOL_FILES" -gt 0 ]; then
        echo -e "${GREEN}✓ Found $POOL_FILES existing pool file(s)${NC}"
        LATEST_POOL=$(ls -t token-swap/js/pool-$NETWORK-*.json 2>/dev/null | head -n1)
        echo "Latest pool: $LATEST_POOL"
    else
        echo -e "${YELLOW}⚠️  No existing pools found${NC}"
        echo "Create with: cd token-swap/js && NETWORK=$NETWORK npm run create-pool"
    fi
    
else
    echo -e "${YELLOW}⚠️  Program not deployed, skipping operations test${NC}"
fi

echo ""

# Summary
echo "======================================"
echo "SAMM Deployment Validation Summary"
echo "======================================"

if [ -f "target/deploy/spl_token_swap.so" ] && \
   [ -f "target/deploy/spl_token_swap-keypair.json" ] && \
   [ -n "$WALLET_ADDRESS" ]; then
    
    if solana program show $PROGRAM_ID --url $RPC_URL >/dev/null 2>&1; then
        echo -e "${GREEN}✅ SAMM is ready for use on $NETWORK${NC}"
        echo ""
        echo "Next steps:"
        echo "1. Create liquidity pools: cd token-swap/js && NETWORK=$NETWORK npm run create-pool"
        echo "2. Test swaps: npm run test-swap pool-$NETWORK-*.json"
        echo "3. Monitor operations: ./test-samm.sh $NETWORK"
    else
        echo -e "${YELLOW}⚠️  SAMM is ready for deployment to $NETWORK${NC}"
        echo ""
        echo "Next steps:"
        echo "1. Deploy: ./deploy-samm.sh $NETWORK"
        echo "2. Create pools: cd token-swap/js && NETWORK=$NETWORK npm run create-pool"
        echo "3. Test operations: ./test-samm.sh $NETWORK"
    fi
else
    echo -e "${RED}❌ SAMM deployment validation failed${NC}"
    echo ""
    echo "Required actions:"
    if [ ! -f "target/deploy/spl_token_swap.so" ]; then
        echo "- Build program: cd token-swap/program && cargo build-sbf"
    fi
    if [ -z "$WALLET_ADDRESS" ]; then
        echo "- Configure wallet: solana-keygen new"
    fi
    if [[ "$BALANCE" == "0 SOL" ]]; then
        echo "- Fund wallet with SOL"
    fi
fi

echo ""