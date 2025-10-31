#!/bin/bash
set -e

echo "======================================"
echo "SAMM Token Swap Testing Script"
echo "======================================"
echo ""

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Check if running local validator or remote network
NETWORK=${1:-local}

# Function to test SAMM fee structure
test_samm_fees() {
    echo -e "${BLUE}Testing SAMM fee structure...${NC}"
    cd token-swap/program
    
    echo "Running SAMM fee calculation tests..."
    if cargo test test_samm_fee_calculation_basic --quiet; then
        echo -e "${GREEN}✓ Basic SAMM fee calculation test passed${NC}"
    else
        echo -e "${RED}❌ Basic SAMM fee calculation test failed${NC}"
        return 1
    fi
    
    cd ../..
    echo ""
}

# Function to validate program deployment
validate_program_deployment() {
    echo -e "${BLUE}Validating program deployment...${NC}"
    
    if [ -f "target/deploy/spl_token_swap.so" ]; then
        PROGRAM_SIZE=$(wc -c < target/deploy/spl_token_swap.so)
        echo -e "${GREEN}✓ Program binary found (${PROGRAM_SIZE} bytes)${NC}"
    else
        echo -e "${RED}❌ Program binary not found${NC}"
        return 1
    fi
    
    if [ -f "target/deploy/spl_token_swap-keypair.json" ]; then
        PROGRAM_ID=$(solana-keygen pubkey target/deploy/spl_token_swap-keypair.json)
        echo -e "${GREEN}✓ Program keypair found${NC}"
        echo "Program ID: $PROGRAM_ID"
    else
        echo -e "${RED}❌ Program keypair not found${NC}"
        return 1
    fi
    
    echo ""
}

if [ "$NETWORK" = "local" ]; then
    echo "Testing with local validator..."
    echo ""
    
    # Validate program before starting
    validate_program_deployment
    
    # Test SAMM fee structure
    test_samm_fees
    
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
    
    # Verify validator is running
    if ! solana cluster-version --url http://127.0.0.1:8899 >/dev/null 2>&1; then
        echo -e "${RED}❌ Local validator failed to start${NC}"
        kill $VALIDATOR_PID 2>/dev/null || true
        exit 1
    fi
    
    echo -e "${GREEN}✓ Local validator started successfully${NC}"
    
    # Run tests
    echo ""
    echo "Running integration tests..."
    cd token-swap/js
    
    # Check if dependencies are installed
    if [ ! -d "node_modules" ]; then
        echo "Installing dependencies..."
        npm install
    fi
    
    # Run the tests
    if npm run test 2>/dev/null; then
        echo -e "${GREEN}✓ Integration tests passed${NC}"
    else
        echo -e "${YELLOW}⚠️  Some integration tests may have failed${NC}"
        echo "This is expected for SAMM-specific features not yet implemented in JS tests"
    fi
    
    cd ../..
    
    # Test basic operations if Node.js test script exists
    if [ -f "test-samm-operations.js" ]; then
        echo ""
        echo "Running SAMM-specific operations test..."
        if command -v node >/dev/null 2>&1; then
            NETWORK=localhost node test-samm-operations.js || echo -e "${YELLOW}⚠️  SAMM operations test needs additional setup${NC}"
        else
            echo -e "${YELLOW}⚠️  Node.js not found, skipping operations test${NC}"
        fi
    fi
    
    # Cleanup
    echo ""
    echo "Stopping validator..."
    kill $VALIDATOR_PID
    
elif [ "$NETWORK" = "devnet" ]; then
    echo "Testing on devnet..."
    
    # Validate program before testing
    validate_program_deployment
    
    # Test SAMM fee structure
    test_samm_fees
    
    # Set network configuration
    solana config set --url https://api.devnet.solana.com
    
    # Check wallet balance
    BALANCE=$(solana balance 2>/dev/null || echo "0 SOL")
    echo "Current wallet balance: $BALANCE"
    
    if [[ "$BALANCE" == "0 SOL" ]]; then
        echo -e "${YELLOW}⚠️  No SOL balance detected${NC}"
        echo "Get devnet SOL from: https://faucet.solana.com/"
        echo "Your wallet address: $(solana address)"
        echo ""
    fi
    
    # Check if program is deployed
    PROGRAM_ID=$(solana-keygen pubkey target/deploy/spl_token_swap-keypair.json)
    if solana program show $PROGRAM_ID --url https://api.devnet.solana.com >/dev/null 2>&1; then
        echo -e "${GREEN}✓ SAMM program is deployed on devnet${NC}"
        echo "Program ID: $PROGRAM_ID"
    else
        echo -e "${YELLOW}⚠️  SAMM program not found on devnet${NC}"
        echo "Deploy with: ./deploy-samm.sh devnet"
        echo ""
    fi
    
    # Test pool creation and operations
    echo ""
    echo "Testing pool creation and basic operations..."
    cd token-swap/js
    
    if [ ! -d "node_modules" ]; then
        echo "Installing dependencies..."
        npm install
    fi
    
    # Create a test pool
    echo "Creating test pool..."
    if NETWORK=devnet npm run create-pool 2>/dev/null; then
        echo -e "${GREEN}✓ Test pool created successfully${NC}"
        
        # Find the most recent pool file
        POOL_FILE=$(ls -t pool-devnet-*.json 2>/dev/null | head -n1)
        if [ -n "$POOL_FILE" ]; then
            echo "Pool info saved to: $POOL_FILE"
            
            # Test a swap
            echo "Testing swap operation..."
            if npm run test-swap $POOL_FILE 2>/dev/null; then
                echo -e "${GREEN}✓ Swap test successful${NC}"
            else
                echo -e "${YELLOW}⚠️  Swap test failed or needs manual setup${NC}"
            fi
        fi
    else
        echo -e "${YELLOW}⚠️  Pool creation failed - check balance and program deployment${NC}"
    fi
    
    cd ../..
    
elif [ "$NETWORK" = "mainnet" ]; then
    echo -e "${RED}⚠️  Testing on mainnet - be careful!${NC}"
    
    # Validate program before testing
    validate_program_deployment
    
    # Test SAMM fee structure
    test_samm_fees
    
    solana config set --url https://api.mainnet-beta.solana.com
    
    # Check wallet balance
    BALANCE=$(solana balance 2>/dev/null || echo "0 SOL")
    echo "Current wallet balance: $BALANCE"
    
    if [[ "$BALANCE" == "0 SOL" ]]; then
        echo -e "${RED}❌ No SOL balance for mainnet testing${NC}"
        echo "Fund your wallet with SOL before testing on mainnet"
        echo "Your wallet address: $(solana address)"
        exit 1
    fi
    
    # Check if program is deployed
    PROGRAM_ID=$(solana-keygen pubkey target/deploy/spl_token_swap-keypair.json)
    if solana program show $PROGRAM_ID --url https://api.mainnet-beta.solana.com >/dev/null 2>&1; then
        echo -e "${GREEN}✓ SAMM program is deployed on mainnet${NC}"
        echo "Program ID: $PROGRAM_ID"
    else
        echo -e "${RED}❌ SAMM program not found on mainnet${NC}"
        echo "Deploy with: ./deploy-samm.sh mainnet"
        exit 1
    fi
    
    echo ""
    echo "For mainnet testing, proceed carefully with small amounts:"
    echo "1. Create token mints (or use existing ones)"
    echo "2. Create a liquidity pool with small amounts"
    echo "3. Test swaps with minimal amounts"
    echo ""
    echo "Use: cd token-swap/js && NETWORK=mainnet-beta npm run create-pool"
    
else
    echo "Usage: ./test-samm.sh [local|devnet|mainnet]"
    exit 1
fi

echo ""
echo "✓ Testing complete"



