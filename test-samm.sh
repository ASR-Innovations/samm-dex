#!/bin/bash
set -e

echo "======================================"
echo "SAMM Token Swap Testing Script"
echo "======================================"
echo ""

# Check if running local validator or remote network
NETWORK=${1:-local}

if [ "$NETWORK" = "local" ]; then
    echo "Testing with local validator..."
    echo ""
    echo "Starting solana-test-validator in background..."
    
    # Kill any existing validator
    pkill -f solana-test-validator || true
    sleep 2
    
    # Start validator with the program
    solana-test-validator \
        --bpf-program SwapsVeCiPHMUAtzQWZw7RjsKjgCjhwU55QGu4U1Szw target/deploy/spl_token_swap.so \
        --reset \
        --quiet &
    
    VALIDATOR_PID=$!
    echo "Validator PID: $VALIDATOR_PID"
    
    # Wait for validator to start
    echo "Waiting for validator to start..."
    sleep 5
    
    # Run tests
    echo ""
    echo "Running integration tests..."
    cd token-swap/js
    npm run test:js
    
    # Cleanup
    echo ""
    echo "Stopping validator..."
    kill $VALIDATOR_PID
    
elif [ "$NETWORK" = "devnet" ]; then
    echo "Testing on devnet..."
    solana config set --url https://api.devnet.solana.com
    
    # You'll need to manually create pools and test swaps
    echo "For devnet testing, you need to:"
    echo "1. Create token mints"
    echo "2. Create a liquidity pool"
    echo "3. Test swaps"
    echo ""
    echo "Use the create-pool.ts script for this"
    
elif [ "$NETWORK" = "mainnet" ]; then
    echo "⚠️  Testing on mainnet - be careful!"
    solana config set --url https://api.mainnet-beta.solana.com
    
    echo "For mainnet testing, you need to:"
    echo "1. Create token mints"
    echo "2. Create a liquidity pool"
    echo "3. Test swaps with small amounts"
    echo ""
    
else
    echo "Usage: ./test-samm.sh [local|devnet|mainnet]"
    exit 1
fi

echo ""
echo "✓ Testing complete"


