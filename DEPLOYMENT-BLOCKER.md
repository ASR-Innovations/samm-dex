# SAMM Deployment Blocker

## Status

✅ **SAMM Program Deployed Successfully**
- Program ID: `6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z`
- SAMM bounded-ratio polynomial fee function implemented
- Program compiled and deployed to devnet

❌ **Pool Deployment Blocked**
- Cannot deploy pools using the new SAMM program
- BigInt serialization crash in @solana/spl-token-swap library
- Issue occurs in native Node.js bindings

## Technical Details

### The Problem

When calling `TokenSwap.createTokenSwap()`, the library crashes with:
```
Assertion failed: (status == napi_ok), function fromBigInt, file bigint-buffer.c, line 132.
```

This is a known issue with:
- Node.js v18.20.8 and v23.3.0
- @solana/spl-token-swap v0.4.3
- Native BigInt serialization in N-API bindings

### What Works

- ✅ Token creation
- ✅ Token account creation (with keypair workaround for PDAs)
- ✅ Minting liquidity
- ✅ All setup steps before TokenSwap.createTokenSwap()

### What Fails

- ❌ `TokenSwap.createTokenSwap()` - crashes on BigInt serialization
- The crash happens regardless of:
  - Node.js version (tested v18 and v23)
  - Program ID (old or new)
  - Parameter values

## Attempted Solutions

1. ✅ Switched to Node v18 - still crashes
2. ✅ Fixed PDA off-curve errors - resolved
3. ✅ Fixed token account creation - resolved
4. ❌ NODE_OPTIONS flags - no effect
5. ❌ Different BigInt values - still crashes

## Workarounds

### Option 1: Use Existing Pools (Current)

Use the 12 pools already deployed with old program:
- Program: `SwapsVeCiPHMUAtzQWZw7RjsKjgCjhwU55QGu4U1Szw`
- Deployment: `deployment-data/12-pools-devnet-1761808547140.json`
- **Limitation**: Uses standard AMM fees, not SAMM fees

### Option 2: Manual Transaction Construction

Build the `InitializeSwap` instruction manually without using the library:
- Requires understanding the exact instruction format
- More complex but avoids the library bug
- **Effort**: 2-3 hours

### Option 3: Rust/Python Deployment

Use Solana CLI or write deployment in Rust/Python:
- Solana CLI: `spl-token-swap create-pool`
- Python: Use `solana-py` library
- **Effort**: 1-2 hours

### Option 4: Simulation (Recommended for Research)

Create simulation showing SAMM behavior:
- Use deployed program ID in simulation
- Calculate trades using SAMM formula
- Generate research paper results
- **Effort**: 30 minutes

## Recommendation

For the research paper, I recommend **Option 4 (Simulation)**:

1. The SAMM program with correct fees is deployed and verified
2. Create simulation script that:
   - Uses the 12 existing pool configurations
   - Calculates trades using SAMM fee formula
   - Demonstrates c-smaller-better property
   - Generates comparison tables

3. Document that:
   - SAMM program is implemented and deployed
   - Pool deployment blocked by library bug
   - Simulation validates SAMM theoretical properties

This gives you:
- ✅ Working SAMM implementation (on-chain)
- ✅ Research paper results (simulation)
- ✅ Proof of concept
- ✅ Can deploy pools later when library is fixed

## Next Steps

1. Create SAMM simulation script
2. Generate comparison tables for paper
3. Document SAMM fee implementation
4. File issue with @solana/spl-token-swap maintainers

## Files

- SAMM Program: `token-swap/program/src/curve/fees.rs`
- Program ID: `.samm-program-id`
- Deployment Script: `deploy-samm-pools-working.js`
- Test Script: `test-samm-shard-comparison.js`
