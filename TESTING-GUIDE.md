# SAMM System Testing Guide

This guide explains how to deploy multiple pools, test the router service, and analyze the matrix data generated from routing decisions.

## Overview

The SAMM testing system includes:

1. **Multi-Pool Deployment**: Creates multiple token pairs with different shard configurations
2. **Router Service**: Routes trades to optimal shards using smallest-shard strategy
3. **Comprehensive Testing**: Executes various trade scenarios and tracks all metrics
4. **Matrix Data Generation**: Produces detailed analytics on routing decisions, fees, and performance

## Quick Start

### Run Full System Test

```bash
./run-full-samm-test.sh
```

This will:
1. Install all dependencies
2. Deploy multiple pools with different token pairs and shards
3. Start the router service
4. Execute comprehensive routing tests
5. Generate matrix data and visualizations
6. Clean up and produce final reports

## Manual Testing

### Step 1: Deploy Multiple Pools

```bash
cd scripts
npm install
npm run deploy-pools
```

This creates:
- **5 tokens**: USDC, SOL, ETH, BTC, BONK
- **11 pools** across 5 token pairs:
  - USDC/SOL: 3 shards (50K, 100K, 200K USDC)
  - USDC/ETH: 2 shards (75K, 150K USDC)
  - SOL/ETH: 2 shards (1K, 2K SOL)
  - USDC/BTC: 2 shards (250K, 500K USDC)
  - SOL/BONK: 3 shards (2.5K, 5K, 7.5K SOL)

Output: `deployment-data/pools-{network}-{timestamp}.json`

### Step 2: Start Router Service

```bash
cd services/router
npm install
npm run dev
```

The router service will:
- Discover all deployed shards
- Monitor their states in real-time
- Provide REST API for routing queries

API available at: `http://localhost:3000/api`

### Step 3: Run Routing Tests

```bash
cd scripts
npm run test-router deployment-data/pools-{network}-{timestamp}.json
```

This executes:
- **Small transactions** (< 0.5% of pool)
- **Medium transactions** (~1% of pool, near c-threshold)
- **Large transactions** (> c-threshold)
- **C-threshold boundary tests**
- **Multiple token pair tests**
- **High-frequency trading simulation** (10 rapid transactions)

Output:
- `test-results/router-test-{timestamp}.json` - Full test data
- `test-results/router-test-{timestamp}.csv` - Transaction data in CSV
- `test-results/router-test-{timestamp}-report.md` - Markdown report
- `test-results/router-test-{timestamp}-charts.txt` - ASCII visualizations

## Understanding the Matrix Data

### Test Results JSON Structure

```json
{
  "testRun": {
    "startTime": "2024-01-01T00:00:00.000Z",
    "endTime": "2024-01-01T00:05:00.000Z",
    "duration": 300000,
    "network": "devnet",
    "totalTransactions": 50
  },
  "transactions": [
    {
      "id": 1,
      "timestamp": "2024-01-01T00:00:01.000Z",
      "tokenPair": "USDC/SOL",
      "inputToken": "USDC",
      "inputAmount": "500",
      "selectedShard": "ShardAddress...",
      "shardNumber": 2,
      "shardLiquidityBefore": {
        "tokenA": "50000000000",
        "tokenB": "500000000000"
      },
      "expectedOutput": "4950000000",
      "estimatedFee": "12500000",
      "priceImpact": 0.0025,
      "satisfiesCThreshold": true,
      "routingTimeMs": 15,
      "reason": "Selected using smallest-shard strategy..."
    }
  ],
  "shardMetrics": [
    {
      "shardId": "ShardAddress...",
      "tokenPair": "USDC/SOL",
      "shardNumber": 2,
      "totalTransactions": 15,
      "totalVolumeIn": "7500000000",
      "totalVolumeOut": "74250000000",
      "totalFeesCollected": "187500000",
      "avgPriceImpact": 0.0035,
      "cThresholdViolations": 0
    }
  ],
  "routingAnalysis": {
    "smallestShardSelectionRate": 100,
    "avgRoutingTime": 12.5,
    "cThresholdComplianceRate": 95.5,
    "shardDistribution": {
      "USDC/SOL-Shard2": 15,
      "USDC/SOL-Shard1": 8,
      "USDC/ETH-Shard2": 10
    }
  },
  "feeAnalysis": {
    "totalFees": "625000000",
    "avgFeePerTransaction": "12500000",
    "minFee": "2500000",
    "maxFee": "125000000",
    "feesByTokenPair": {
      "USDC/SOL": "375000000",
      "USDC/ETH": "250000000"
    }
  }
}
```

### Key Metrics Explained

#### Transaction Metrics
- **inputAmount**: Amount of input token (scaled by decimals)
- **expectedOutput**: Expected output amount after fees
- **estimatedFee**: SAMM fee charged for the trade
- **priceImpact**: Percentage impact on pool price
- **satisfiesCThreshold**: Whether trade satisfies c-non-splitting property (OA/RA ≤ 0.0104)
- **routingTimeMs**: Time taken to route the trade

#### Shard Metrics
- **totalTransactions**: Number of trades routed to this shard
- **totalVolumeIn**: Total input volume
- **totalVolumeOut**: Total output volume
- **totalFeesCollected**: Total fees collected by this shard
- **avgPriceImpact**: Average price impact across all trades
- **cThresholdViolations**: Number of trades exceeding c-threshold

#### Routing Analysis
- **smallestShardSelectionRate**: Percentage of trades routed to smallest shards
- **avgRoutingTime**: Average time to make routing decision
- **cThresholdComplianceRate**: Percentage of trades within c-threshold
- **shardDistribution**: Distribution of trades across shards

#### Fee Analysis
- **totalFees**: Total fees collected across all trades
- **avgFeePerTransaction**: Average fee per trade
- **minFee/maxFee**: Fee range
- **feesByTokenPair**: Fees broken down by token pair

## Analyzing Results

### 1. Verify Smallest-Shard Strategy

Check `shardDistribution` to ensure trades are routed to smallest shards:

```
USDC/SOL-Shard2: 15 transactions (smallest shard with 50K USDC)
USDC/SOL-Shard1: 8 transactions (medium shard with 100K USDC)
USDC/SOL-Shard3: 2 transactions (largest shard with 200K USDC)
```

Expected: Most transactions should go to Shard2 (smallest).

### 2. Verify C-Threshold Compliance

Check `cThresholdComplianceRate`:
- **> 90%**: Good - most trades are within c-threshold
- **< 70%**: Review trade sizes - may need adjustment

### 3. Analyze Fee Distribution

Compare fees across shards:
- Smaller shards should collect more fees (more transactions)
- Fee rates should be consistent for similar trade sizes
- Larger trades should have proportionally higher fees

### 4. Check Price Impact

Review `avgPriceImpact` per shard:
- Small trades: < 0.5% impact
- Medium trades: 0.5% - 2% impact
- Large trades: > 2% impact

### 5. Routing Performance

Check `avgRoutingTime`:
- **< 20ms**: Excellent
- **20-50ms**: Good
- **> 50ms**: May need optimization

## Visualizations

### Shard Distribution Chart

```
USDC/SOL-Shard2    ████████████████████████████████ 15 (30.0%)
USDC/SOL-Shard1    ████████████████ 8 (16.0%)
USDC/ETH-Shard2    ████████████████████ 10 (20.0%)
SOL/ETH-Shard2     ████████████ 6 (12.0%)
USDC/BTC-Shard2    ████████ 4 (8.0%)
SOL/BONK-Shard2    ██████████████ 7 (14.0%)
```

### Fee Distribution Chart

```
USDC/SOL    ████████████████████████████████ 375000000
USDC/ETH    █████████████████████ 250000000
SOL/ETH     ████████████ 150000000
USDC/BTC    ████████ 100000000
SOL/BONK    ██████████████ 175000000
```

### Price Impact Distribution

```
0% - 0.5%     ████████████████████████████████ 25
0.5% - 1%     ████████████████████ 15
1% - 2%       ████████ 6
2% - 5%       ████ 3
5% - 10%      ██ 1
10%+          █ 0
```

## Expected Results

### Smallest-Shard Strategy Validation

✅ **Expected**: Trades should be routed to shards with smallest RA values
- USDC/SOL: Most trades to Shard2 (50K USDC)
- USDC/ETH: Most trades to Shard2 (75K USDC)
- SOL/ETH: Most trades to Shard2 (1K SOL)

### C-Non-Splitting Property

✅ **Expected**: Trades within c-threshold (1.04%) should not be split
- Small trades (< 0.5%): 100% compliance
- Medium trades (~1%): 95%+ compliance
- Large trades (> 1.04%): May violate c-threshold

### Fee Behavior

✅ **Expected**: SAMM fees should follow the formula
- Base fee: 0.25% (25/10000)
- Dynamic adjustment based on trade size
- Larger trades relative to pool size have higher effective fees

### Routing Performance

✅ **Expected**: Fast routing decisions
- Average routing time: < 20ms
- Cache hit rate: 70-90% (with caching enabled)
- No routing failures for valid trades

## Troubleshooting

### No Pools Found

**Issue**: Router service reports no shards found

**Solution**:
1. Verify pools were deployed: Check `deployment-data/` directory
2. Verify PROGRAM_ID matches in router service `.env`
3. Check RPC endpoint is accessible
4. Restart router service

### Routing Failures

**Issue**: Trades fail to route

**Solution**:
1. Check pool liquidity is sufficient
2. Verify token addresses are correct
3. Check trade amount is reasonable
4. Review router service logs

### Incorrect Shard Selection

**Issue**: Trades not routed to smallest shards

**Solution**:
1. Verify shard discovery is working
2. Check shard reserve amounts in deployment data
3. Review router service logs for selection logic
4. Verify c-threshold configuration

### High C-Threshold Violations

**Issue**: Many trades exceed c-threshold

**Solution**:
1. Reduce trade sizes in test scenarios
2. Increase pool liquidity
3. Adjust c-threshold value (if appropriate)
4. Review trade size distribution

## Integration with Frontend

Once testing is complete, integrate the router service with your frontend:

```typescript
// Example frontend integration
import { PublicKey } from '@solana/web3.js';

const ROUTER_API = 'http://localhost:3000/api';

async function routeTrade(
  tokenA: string,
  tokenB: string,
  inputToken: string,
  amount: number
) {
  const response = await fetch(`${ROUTER_API}/route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tokenA,
      tokenB,
      inputToken,
      inputAmount: amount.toString(),
      minOutputAmount: '0',
      trader: walletPublicKey.toBase58()
    })
  });

  const result = await response.json();
  
  if (result.success) {
    // Use result.data.shard for trade execution
    // Display result.data.expectedOutput to user
    // Show result.data.priceImpact as slippage
    return result.data;
  } else {
    throw new Error(result.error);
  }
}
```

## Next Steps

After completing the tests:

1. **Review Matrix Data**: Analyze all metrics and verify expected behavior
2. **Optimize Configuration**: Adjust c-threshold, cache settings based on results
3. **Deploy Additional Shards**: Add more shards for high-volume pairs
4. **Implement Pool Manager**: Add dynamic shard creation/removal (Task 3)
5. **Implement Rebalancer**: Add price equilibrium maintenance (Task 4)
6. **Frontend Integration**: Connect router service to trading interface
7. **Production Deployment**: Deploy to mainnet with proper monitoring

## Support

For issues or questions:
1. Check router service logs
2. Review test results and matrix data
3. Verify deployment configuration
4. Check network connectivity and RPC endpoints

## Files Generated

After running tests, you'll have:

```
deployment-data/
  └── pools-devnet-{timestamp}.json

test-results/
  ├── router-test-{timestamp}.json
  ├── router-test-{timestamp}.csv
  ├── router-test-{timestamp}-report.md
  └── router-test-{timestamp}-charts.txt
```

These files contain all the matrix data needed to analyze routing behavior, fee collection, and system performance.