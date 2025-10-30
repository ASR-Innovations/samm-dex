#!/bin/bash
set -e

echo "======================================"
echo "SAMM Token Swap Deployment Script"
echo "======================================"
echo ""

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Check if we're deploying to devnet or mainnet
NETWORK=${1:-devnet}

if [ "$NETWORK" = "mainnet" ]; then
    RPC_URL="https://api.mainnet-beta.solana.com"
    echo -e "${RED}⚠️  WARNING: Deploying to MAINNET${NC}"
else
    RPC_URL="https://api.devnet.solana.com"
    echo -e "${GREEN}Deploying to DEVNET${NC}"
fi

echo ""
echo "Step 1: Building the SAMM token swap program..."
cd token-swap/program
cargo build-sbf
cd ../..

echo ""
echo -e "${GREEN}✓ Build successful${NC}"
echo ""

# Get program ID
PROGRAM_ID=$(solana-keygen pubkey target/deploy/spl_token_swap-keypair.json)
echo "Program ID: $PROGRAM_ID"
echo ""

# Check balance
echo "Step 2: Checking wallet balance..."
BALANCE=$(solana balance --url $RPC_URL)
echo "Current balance: $BALANCE"
echo ""

if [[ "$BALANCE" == "0 SOL" ]]; then
    echo -e "${RED}❌ Error: Insufficient balance${NC}"
    if [ "$NETWORK" = "devnet" ]; then
        echo "Get devnet SOL from: https://faucet.solana.com/"
    else
        echo "Please fund your wallet with SOL"
    fi
    echo "Your wallet address: $(solana address)"
    exit 1
fi

# Calculate deployment cost
echo "Step 3: Calculating deployment cost..."
PROGRAM_SIZE=$(wc -c < target/deploy/spl_token_swap.so)
echo "Program size: $PROGRAM_SIZE bytes"
COST=$(solana rent $PROGRAM_SIZE --url $RPC_URL | grep "Rent-exempt" | awk '{print $4}')
echo "Estimated deployment cost: ~$COST SOL + transaction fees"
echo ""

# Ask for confirmation
echo -e "${YELLOW}Ready to deploy to $NETWORK${NC}"
read -p "Continue? (y/n) " -n 1 -r
echo ""
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "Deployment cancelled"
    exit 1
fi

# Deploy
echo ""
echo "Step 4: Deploying program..."
solana program deploy \
    --url $RPC_URL \
    --program-id target/deploy/spl_token_swap-keypair.json \
    target/deploy/spl_token_swap.so

echo ""
echo -e "${GREEN}✓ Deployment successful!${NC}"
echo ""
echo "======================================"
echo "Program ID: $PROGRAM_ID"
echo "Network: $NETWORK"
echo "======================================"
echo ""
echo "Next steps:"
echo "1. Test the program with: ./test-samm.sh $NETWORK"
echo "2. Create a liquidity pool"
echo "3. Integrate with your frontend"
echo ""


