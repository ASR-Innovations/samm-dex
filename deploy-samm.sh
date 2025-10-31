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
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration file path
CONFIG_DIR=".kiro/deployment"
CONFIG_FILE="$CONFIG_DIR/config.json"

# Create config directory if it doesn't exist
mkdir -p "$CONFIG_DIR"

# Default configuration
DEFAULT_CONFIG='{
  "networks": {
    "devnet": {
      "rpc_url": "https://api.devnet.solana.com",
      "min_balance_sol": 2.0,
      "deployment_cost_buffer": 0.5
    },
    "mainnet": {
      "rpc_url": "https://api.mainnet-beta.solana.com", 
      "min_balance_sol": 5.0,
      "deployment_cost_buffer": 1.0
    }
  },
  "program": {
    "name": "spl_token_swap",
    "path": "token-swap/program",
    "keypair_path": "target/deploy/spl_token_swap-keypair.json",
    "binary_path": "target/deploy/spl_token_swap.so"
  }
}'

# Create default config if it doesn't exist
if [ ! -f "$CONFIG_FILE" ]; then
    echo "$DEFAULT_CONFIG" > "$CONFIG_FILE"
    echo -e "${BLUE}Created default configuration at $CONFIG_FILE${NC}"
fi

# Parse command line arguments
NETWORK=${1:-devnet}
SKIP_CONFIRMATION=${2:-false}

# Validate network parameter
if [ "$NETWORK" != "devnet" ] && [ "$NETWORK" != "mainnet" ]; then
    echo -e "${RED}❌ Error: Invalid network '$NETWORK'. Use 'devnet' or 'mainnet'${NC}"
    exit 1
fi

# Load configuration
if command -v jq >/dev/null 2>&1; then
    RPC_URL=$(jq -r ".networks.$NETWORK.rpc_url" "$CONFIG_FILE")
    MIN_BALANCE=$(jq -r ".networks.$NETWORK.min_balance_sol" "$CONFIG_FILE")
    COST_BUFFER=$(jq -r ".networks.$NETWORK.deployment_cost_buffer" "$CONFIG_FILE")
    PROGRAM_PATH=$(jq -r ".program.path" "$CONFIG_FILE")
    KEYPAIR_PATH=$(jq -r ".program.keypair_path" "$CONFIG_FILE")
    BINARY_PATH=$(jq -r ".program.binary_path" "$CONFIG_FILE")
else
    echo -e "${YELLOW}⚠️  Warning: jq not found, using default values${NC}"
    if [ "$NETWORK" = "mainnet" ]; then
        RPC_URL="https://api.mainnet-beta.solana.com"
        MIN_BALANCE=5.0
        COST_BUFFER=1.0
    else
        RPC_URL="https://api.devnet.solana.com"
        MIN_BALANCE=2.0
        COST_BUFFER=0.5
    fi
    PROGRAM_PATH="token-swap/program"
    KEYPAIR_PATH="target/deploy/spl_token_swap-keypair.json"
    BINARY_PATH="target/deploy/spl_token_swap.so"
fi

if [ "$NETWORK" = "mainnet" ]; then
    echo -e "${RED}⚠️  WARNING: Deploying to MAINNET${NC}"
else
    echo -e "${GREEN}Deploying to DEVNET${NC}"
fi

echo "RPC URL: $RPC_URL"

# Function to check prerequisites
check_prerequisites() {
    echo -e "${BLUE}Checking prerequisites...${NC}"
    
    # Check if solana CLI is installed
    if ! command -v solana >/dev/null 2>&1; then
        echo -e "${RED}❌ Error: Solana CLI not found${NC}"
        echo "Install from: https://docs.solana.com/cli/install-solana-cli-tools"
        exit 1
    fi
    
    # Check if cargo is installed
    if ! command -v cargo >/dev/null 2>&1; then
        echo -e "${RED}❌ Error: Cargo not found${NC}"
        echo "Install Rust from: https://rustup.rs/"
        exit 1
    fi
    
    # Check if program directory exists
    if [ ! -d "$PROGRAM_PATH" ]; then
        echo -e "${RED}❌ Error: Program directory not found: $PROGRAM_PATH${NC}"
        exit 1
    fi
    
    echo -e "${GREEN}✓ Prerequisites check passed${NC}"
}

# Function to build the program
build_program() {
    echo ""
    echo "Step 1: Building the SAMM token swap program..."
    cd "$PROGRAM_PATH"
    
    # Clean previous build
    cargo clean
    
    # Build with SBF
    if ! cargo build-sbf; then
        echo -e "${RED}❌ Error: Build failed${NC}"
        exit 1
    fi
    
    cd - > /dev/null
    echo -e "${GREEN}✓ Build successful${NC}"
}

# Function to validate program binary
validate_program() {
    if [ ! -f "$BINARY_PATH" ]; then
        echo -e "${RED}❌ Error: Program binary not found: $BINARY_PATH${NC}"
        exit 1
    fi
    
    if [ ! -f "$KEYPAIR_PATH" ]; then
        echo -e "${RED}❌ Error: Program keypair not found: $KEYPAIR_PATH${NC}"
        exit 1
    fi
    
    # Get program ID
    PROGRAM_ID=$(solana-keygen pubkey "$KEYPAIR_PATH")
    echo "Program ID: $PROGRAM_ID"
    echo ""
}

# Function to check wallet balance and estimate costs
check_balance_and_costs() {
    echo "Step 2: Checking wallet balance and estimating costs..."
    
    # Get current balance
    BALANCE_OUTPUT=$(solana balance --url "$RPC_URL" 2>/dev/null)
    if [ $? -ne 0 ]; then
        echo -e "${RED}❌ Error: Failed to connect to $NETWORK network${NC}"
        echo "Check your internet connection and RPC URL"
        exit 1
    fi
    
    BALANCE_SOL=$(echo "$BALANCE_OUTPUT" | awk '{print $1}')
    echo "Current balance: $BALANCE_OUTPUT"
    echo "Wallet address: $(solana address)"
    
    # Calculate deployment cost
    PROGRAM_SIZE=$(wc -c < "$BINARY_PATH")
    echo "Program size: $PROGRAM_SIZE bytes"
    
    # Get rent cost
    RENT_OUTPUT=$(solana rent "$PROGRAM_SIZE" --url "$RPC_URL" 2>/dev/null)
    if [ $? -eq 0 ]; then
        RENT_COST=$(echo "$RENT_OUTPUT" | grep "Rent-exempt" | awk '{print $4}')
        TOTAL_COST=$(echo "$RENT_COST + $COST_BUFFER" | bc -l 2>/dev/null || echo "$RENT_COST")
        echo "Estimated deployment cost: ~$RENT_COST SOL + $COST_BUFFER SOL buffer = $TOTAL_COST SOL"
    else
        echo -e "${YELLOW}⚠️  Warning: Could not calculate rent cost${NC}"
        TOTAL_COST=$MIN_BALANCE
    fi
    
    # Check if balance is sufficient
    if command -v bc >/dev/null 2>&1; then
        SUFFICIENT=$(echo "$BALANCE_SOL >= $TOTAL_COST" | bc -l)
        if [ "$SUFFICIENT" -eq 0 ]; then
            echo -e "${RED}❌ Error: Insufficient balance${NC}"
            echo "Required: $TOTAL_COST SOL, Available: $BALANCE_SOL SOL"
            if [ "$NETWORK" = "devnet" ]; then
                echo "Get devnet SOL from: https://faucet.solana.com/"
            else
                echo "Please fund your wallet with SOL"
            fi
            exit 1
        fi
    else
        echo -e "${YELLOW}⚠️  Warning: bc not found, skipping balance validation${NC}"
    fi
    
    echo -e "${GREEN}✓ Balance check passed${NC}"
    echo ""
}

# Run prerequisite checks
check_prerequisites

# Build the program
build_program

# Validate program files
validate_program

# Check balance and estimate costs
check_balance_and_costs

# Function to deploy the program
deploy_program() {
    # Ask for confirmation unless skipped
    if [ "$SKIP_CONFIRMATION" != "true" ]; then
        echo -e "${YELLOW}Ready to deploy to $NETWORK${NC}"
        echo "Program ID: $PROGRAM_ID"
        echo "Estimated cost: $TOTAL_COST SOL"
        read -p "Continue? (y/n) " -n 1 -r
        echo ""
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            echo "Deployment cancelled"
            exit 1
        fi
    fi

    echo ""
    echo "Step 3: Deploying program..."
    
    # Deploy with error handling
    if solana program deploy \
        --url "$RPC_URL" \
        --program-id "$KEYPAIR_PATH" \
        "$BINARY_PATH"; then
        
        echo ""
        echo -e "${GREEN}✓ Deployment successful!${NC}"
        
        # Verify deployment
        echo "Verifying deployment..."
        DEPLOYED_PROGRAM=$(solana program show "$PROGRAM_ID" --url "$RPC_URL" 2>/dev/null)
        if [ $? -eq 0 ]; then
            echo -e "${GREEN}✓ Program verification successful${NC}"
        else
            echo -e "${YELLOW}⚠️  Warning: Could not verify program deployment${NC}"
        fi
        
    else
        echo -e "${RED}❌ Deployment failed${NC}"
        exit 1
    fi
}

# Function to save deployment info
save_deployment_info() {
    DEPLOYMENT_INFO="{
  \"program_id\": \"$PROGRAM_ID\",
  \"network\": \"$NETWORK\",
  \"rpc_url\": \"$RPC_URL\",
  \"deployed_at\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",
  \"deployer\": \"$(solana address)\",
  \"program_size\": $PROGRAM_SIZE,
  \"estimated_cost\": \"$TOTAL_COST\"
}"
    
    DEPLOYMENT_FILE="$CONFIG_DIR/deployment-$NETWORK.json"
    echo "$DEPLOYMENT_INFO" > "$DEPLOYMENT_FILE"
    echo "Deployment info saved to: $DEPLOYMENT_FILE"
}

# Function to display final results
display_results() {
    echo ""
    echo "======================================"
    echo "SAMM Deployment Complete"
    echo "======================================"
    echo "Program ID: $PROGRAM_ID"
    echo "Network: $NETWORK"
    echo "RPC URL: $RPC_URL"
    echo "Deployer: $(solana address)"
    echo "======================================"
    echo ""
    echo "Next steps:"
    echo "1. Test the program with: ./test-samm.sh $NETWORK"
    echo "2. Create a liquidity pool"
    echo "3. Run SAMM fee validation: npm test --prefix token-swap/js"
    echo "4. Integrate with your frontend"
    echo ""
    echo "Configuration files:"
    echo "- Deployment config: $CONFIG_FILE"
    echo "- Deployment info: $CONFIG_DIR/deployment-$NETWORK.json"
    echo ""
}

# Main deployment flow
deploy_program
save_deployment_info
display_results



