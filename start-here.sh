#!/bin/bash

cat << "EOF"
================================================================================
   _____ _____ ___  ___  ___  ___ 
  / ____|  __ \|  \/  | |  \/  |
 | (___ | |__) | \  / | | \  / |
  \___ \|  ___/| |\/| | | |\/| |
  ____) | |    | |  | | | |  | |
 |_____/|_|    |_|  |_| |_|  |_|
                                  
 Stochastic Automated Market Maker
================================================================================

✓ SAMM program is BUILT and READY!

Program: target/deploy/spl_token_swap.so
Size: $(wc -c < target/deploy/spl_token_swap.so) bytes
Program ID: $(solana-keygen pubkey target/deploy/spl_token_swap-keypair.json)

================================================================================
CHOOSE YOUR PATH:
================================================================================

1. TEST LOCALLY (Recommended - FREE, takes 5 min)
   - No SOL needed
   - Validates everything works
   - Run: ./test-samm.sh local

2. DEPLOY TO DEVNET (For testing - FREE SOL from faucet)
   - Get SOL: https://faucet.solana.com/
   - Your address: $(solana address)
   - Run: ./deploy-samm.sh devnet

3. DEPLOY TO MAINNET (Production - costs ~3-5 SOL)
   - Fund your wallet first
   - Run: ./deploy-samm.sh mainnet

================================================================================
YOUR CURRENT STATUS:
================================================================================

Network: $(solana config get | grep "RPC URL" | awk '{print $3}')
Wallet: $(solana address)
Balance: $(solana balance)

EOF

if [[ "$(solana balance)" == "0 SOL" ]]; then
    echo "⚠️  You need SOL to deploy!"
    echo ""
    echo "For devnet: https://faucet.solana.com/"
    echo "For mainnet: Buy SOL and send to $(solana address)"
fi

echo ""
echo "================================================================================"
echo "QUICK COMMANDS:"
echo "================================================================================"
echo ""
echo "Test locally:        ./test-samm.sh local"
echo "Deploy to devnet:    ./deploy-samm.sh devnet"
echo "Deploy to mainnet:   ./deploy-samm.sh mainnet"
echo "Create pool:         cd token-swap/js && npm run create-pool"
echo "Read guide:          cat DEPLOYMENT-GUIDE.txt"
echo ""
echo "================================================================================"
echo "START HERE: ./test-samm.sh local"
echo "================================================================================"
echo ""



