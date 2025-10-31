# SAMM Deployment Configuration

This directory contains deployment configuration and information for the SAMM token swap program.

## Files

- `config.json` - Deployment configuration for different networks
- `deployment-devnet.json` - Deployment information for devnet (created after deployment)
- `deployment-mainnet.json` - Deployment information for mainnet (created after deployment)

## Configuration

The `config.json` file contains network-specific settings:

```json
{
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
}
```

## Usage

Deploy to devnet:
```bash
./deploy-samm.sh devnet
```

Deploy to mainnet:
```bash
./deploy-samm.sh mainnet
```

Skip confirmation prompt:
```bash
./deploy-samm.sh devnet true
```

## Prerequisites

- Solana CLI tools installed
- Rust and Cargo installed
- Sufficient SOL balance in wallet
- jq (optional, for JSON parsing)
- bc (optional, for balance calculations)