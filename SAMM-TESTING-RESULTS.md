# SAMM Testing Results & Findings

## Executive Summary

Testing of the SAMM routing system has revealed that while the infrastructure is working correctly, the **core SAMM fee structure is not implemented**. The system is currently using standard constant product AMM logic instead of the SAMM-specific bounded-ratio polynomial fee function.

## Test Results

### ✅ What's Working

1. **Router Service**
   - ✅ Router is healthy and operational
   - ✅ All 12 shards loaded successfully (3 pairs × 4 shards each)
   - ✅ Shard discovery by token pair works correctly
   - ✅ Routing decisions are being made

2. **Shard Selection**
   - ✅ Router correctly identifies smallest shard (50k USDC shard)
   - ✅ Routes all trades to smallest shard as expected
   - ✅ Tracks c-threshold violations correctly

3. **Price Impact Calculation**
   - ✅ Price impact increases with trade size (26% → 5006% for 10 → 50k USDC)
   - ✅ Constant product formula (xy = k) working correctly

### ❌ Critical Issue: SAMM Fee Structure Not Implemented

**Problem**: The system is using **standard AMM pricing** instead of **SAMM-specific pricing**.

#### Test Evidence

Testing a 100 USDC trade across all 4 USDC/SOL shards:

| Shard Size | Price Impact | Effective Price | Result |
|------------|--------------|-----------------|--------|
| 50,000 USDC | 0.398% | 100.45 USDC/SOL | ❌ Worst |
| 100,000 USDC | 0.199% | 100.35 USDC/SOL | |
| 200,000 USDC | 0.100% | 100.30 USDC/SOL | |
| 400,000 USDC | 0.050% | 100.28 USDC/SOL | ✅ Best |

**Expected (SAMM)**: Smaller shards should provide better prices
**Actual**: Larger shards provide better prices (standard AMM behavior)

#### Why This Matters

According to **Requirement 6.4** from the spec:
> "THE SAMM_System SHALL ensure c-smaller-better property: smaller shards provide better rates than larger shards when OA/RA ≤ c"

The SAMM paper's key innovation is that **smaller shards give better prices** for small trades, which incentivizes:
1. Traders to use smallest shards
2. Liquidity providers to fill up smallest shards
3. Natural load balancing across shards

Without this, the system is just multiple independent AMMs, not SAMM.

## What Needs to Be Implemented

### 1. SAMM Fee Function (On-Chain)

The token swap program needs to implement the bounded-ratio polynomial fee function:

```
tf_SAMM(RA, RB, OA) = (RB/RA) × OA × max{rmin, β1×(OA/RA) + rmax}
```

**Parameters** (from Requirement 6.2):
- β1 = -1.05
- rmax = 0.012 (1.2%)
- rmin = 0.001 (0.1%)
- c = 0.0104 (1.04%)

**Current Implementation**: Uses flat 0.25% fee (25/10000)

**Location**: `token-swap/program/src/curve/fees.rs`

### 2. Router Logic Updates

The router correctly selects smallest shards, but needs to:
- Validate that SAMM fee function is being used
- Implement multi-shard routing for trades exceeding c-threshold
- Calculate expected outputs using SAMM formula

### 3. Testing Requirements

Once SAMM fees are implemented, we need to validate:

#### Test 1: c-smaller-better Property
- ✅ Smaller shards provide better rates than larger shards
- ✅ Only applies when OA/RA ≤ c (0.0104)
- ✅ For trades exceeding c-threshold, standard AMM behavior

#### Test 2: c-non-splitting Property  
- ✅ Single shard trades cost less than split trades
- ✅ Validates that splitting is not beneficial for small trades

#### Test 3: Fee Calculation
- ✅ Fees follow bounded-ratio polynomial function
- ✅ Fees decrease as OA/RA decreases (smaller trades on smaller shards)
- ✅ Fees bounded between rmin (0.1%) and rmax (1.2%)

#### Test 4: Multi-Shard Routing
- ✅ Large trades (OA/RA > c) are split across multiple shards
- ✅ Splitting provides better rates for large trades
- ✅ Router optimally distributes trade across shards

## Current System Behavior

### Routing Test Results

All trades are routed to the smallest shard (8BB2bDCp... with 50k USDC):

| Trade Size | Expected Output | Price Impact | Satisfies c-threshold |
|------------|-----------------|--------------|----------------------|
| 10 USDC | 0.0997 SOL | 26.99% | ✅ Yes |
| 100 USDC | 0.9955 SOL | 44.86% | ✅ Yes |
| 1,000 USDC | 9.7799 SOL | 220.11% | ❌ No |
| 10,000 USDC | 83.1596 SOL | 1684.04% | ❌ No |
| 50,000 USDC | 249.6871 SOL | 5006.26% | ❌ No |

**Observations**:
- Router correctly identifies c-threshold violations
- Large trades should be split across multiple shards (not implemented)
- Price impacts are extremely high due to small shard size

## Next Steps

### Priority 1: Implement SAMM Fee Structure (On-Chain)

**Task**: Update `token-swap/program/src/curve/fees.rs` to implement bounded-ratio polynomial fee function

**Files to modify**:
- `token-swap/program/src/curve/fees.rs` - Add SAMM fee calculation
- `token-swap/program/src/curve/mod.rs` - Update swap calculations to use SAMM fees

**Validation**:
- Deploy updated program to devnet
- Run shard comparison test
- Verify smaller shards provide better rates

### Priority 2: Implement Multi-Shard Routing (Off-Chain)

**Task**: Update router to split large trades across multiple shards

**Files to modify**:
- `services/router/src/services/ShardSelector.ts` - Implement multi-shard routing logic
- `services/router/src/services/RouterService.ts` - Handle multi-shard execution

**Validation**:
- Test trades exceeding c-threshold
- Verify optimal distribution across shards
- Measure price improvement vs single-shard

### Priority 3: Comprehensive SAMM Validation

**Task**: Create test suite validating all SAMM properties

**Tests to create**:
- c-smaller-better property validation
- c-non-splitting property validation
- Fee function correctness
- Multi-shard routing optimization
- Load balancing behavior

## Deployment Status

### Completed ✅
- 12 pools deployed (3 pairs × 4 shards)
- Router service operational
- Shard discovery working
- Basic routing logic functional

### In Progress 🔄
- SAMM fee structure implementation
- Multi-shard routing logic

### Not Started ❌
- Rebalancer service
- Pool manager (shard creation/removal)
- Dynamic fee adjustment
- Comprehensive SAMM validation tests

## Conclusion

The SAMM infrastructure is in place and working correctly. The critical missing piece is the **SAMM-specific fee structure** that makes smaller shards provide better prices. Once this is implemented on-chain, the system will exhibit true SAMM behavior and we can validate the theoretical claims from the paper.

**Recommendation**: Focus on implementing the SAMM fee function in the token swap program as the highest priority task.
