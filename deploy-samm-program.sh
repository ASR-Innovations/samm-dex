#!/bin/bash

# Deploy SAMM Token Swap Program with correct fee structure
# This script deploys the updated program with SAMM bounded-ratio polynomial fees

set -e

echo "🚀 Deploying SAMM Token Swap Program"
echo "======================================"
echo ""

# Check if we're on devnet
CLUSTER=$(solana config get | grep "RPC URL" | awk '{print $3}')
echo "Current cluster: $CLUSTER"

if [[ ! "$CLUSTER" =~ "devnet" ]]; then
    echo "⚠️  Warning: Not on devnet!"
    read -p "Continue anyway? (y/n) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
fi

# Check balance
BALANCE=$(solana balance | awk '{print $1}')
echo "Current balance: $BALANCE SOL"

if (( $(echo "$BALANCE < 5" | bc -l) )); then
    echo "❌ Insufficient balance. Need at least 5 SOL for deployment."
    echo "   Run: solana airdrop 5"
    exit 1
fi

# Build the program
echo ""
echo "📦 Building SAMM program..."
cargo build-bpf --manifest-path token-swap/program/Cargo.toml

# Check if .so file exists
SO_FILE="target/deploy/spl_token_swap.so"
if [ ! -f "$SO_FILE" ]; then
    echo "❌ Build failed: $SO_FILE not found"
    exit 1
fi

echo "✅ Build successful"

# Deploy the program
echo ""
echo "🚀 Deploying program to devnet..."
PROGRAM_ID=$(solana program deploy $SO_FILE --url devnet --output json | jq -r '.programId')

if [ -z "$PROGRAM_ID" ] || [ "$PROGRAM_ID" == "null" ]; then
    echo "❌ Deployment failed"
    exit 1
fi

echo "✅ Program deployed successfully!"
echo ""
echo "Program ID: $PROGRAM_ID"
echo ""

# Save program ID to file
echo "$PROGRAM_ID" > .samm-program-id
echo "Program ID saved to .samm-program-id"

# Show program info
echo ""
echo "📊 Program Info:"
solana program show $PROGRAM_ID --url devnet

echo ""
echo "======================================"
echo "✅ SAMM Program Deployment Complete!"
echo "======================================"
echo ""
echo "Next steps:"
echo "1. Update deployment scripts to use new program ID: $PROGRAM_ID"
echo "2. Deploy 12 pools using: node deploy-samm-pools-with-new-program.js"
echo "3. Test SAMM fee behavior"
echo ""
