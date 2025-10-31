# SAMM Quick Start Guide

## What's Been Built

### ✅ Complete Router Service
- Discovers and monitors multiple SAMM shards
- Routes trades to smallest shards (research paper strategy)
- Validates c-threshold compliance
- REST API for frontend integration
- Real-time metrics and caching

### ✅ Multi-Pool Deployment System
- Creates 5 tokens (USDC, SOL, ETH, BTC, BONK)
- Deploys 11 pools across 5 token pairs
- Multiple shards per pair with different sizes
- Saves deployment data for analysis

### ✅ Comprehensive Testing Framework
- Tests small, medium, and large transactions
- Validates c-threshold boundary conditions
- Simulates high-frequency trading
- Generates detailed matrix data

### ✅ Matrix Data Generation
- Transaction-level tracking
- Shard metrics (volume, fees, impact)
- Routing analysis (distribution, compliance)
- Fee analysis (total, average, by pair)
- CSV, JSON, Markdown, and ASCII chart outputs

## Run Complete Test (One Command)

```bash
./run-full-samm-test.sh
```

This will:
1. ✅ Install dependencies
2. ✅ Deploy 11 pools with multiple shards
3. ✅ Start router service
4. ✅ Execute 50+ test transactions
5. ✅ Generate matrix data and reports
6. ✅ Create visualizations

**Time**: ~5-10 minutes  
**Output**: `test-results/` directory with all data

## What You'll See

### Console Output
```
✅ TX 1: USDC/SOL | USDC 500 → Shard 2 | Fee: 12500000 | Impact: 0.0025% | C-OK: ✓
✅ TX 2: USDC/ETH | USDC 375 → Shard 2 | Fee: 9375000 | Impact: 0.0020% | C-OK: ✓
✅ TX 3: SOL/ETH | SOL 5 → Shard 2 | Fee: 125000000 | Impact: 0.0050% | C-OK: ✓
...
```

### Generated Files

#### 1. Deployment Data
`deployment-data/pools-devnet-{timestamp}.json`
- All token addresses
- All pool addresses
- Liquidity amounts
- Shard configurations

#### 2. Test Results (JSON)
`test-results/router-test-{timestamp}.json`
- Every transaction detail
- Shard metrics
- Routing analysis
- Fee analysis

#### 3. Test Results (CSV)
`test-results/router-test-{timestamp}.csv`
- Spreadsheet-ready format
- Easy to analyze in Excel/Google Sheets

#### 4. Test Report (Markdown)
`test-results/router-test-{timestamp}-report.md`
- Human-readable summary
- Tables and statistics
- Transaction details

#### 5. ASCII Charts
`test-results/router-test-{timestamp}-charts.txt`
- Shard distribution visualization
- Fee distribution chart
- Price impact histogram

## Example Matrix Data

### Shard Distribution
```
USDC/SOL-Shard2    ████████████████████████████████ 15 (30.0%)
USDC/SOL-Shard1    ████████████████ 8 (16.0%)
USDC/ETH-Shard2    ████████████████████ 10 (20.0%)
SOL/ETH-Shard2     ████████████ 6 (12.0%)
```

**Analysis**: Most trades go to Shard 2 (smallest) ✅

### Fee Collection
```
Token Pair | Total Fees | Avg Fee | Transactions
-----------|------------|---------|-------------
USDC/SOL   | 375000000  | 25000000| 15
USDC/ETH   | 250000000  | 25000000| 10
SOL/ETH    | 150000000  | 25000000| 6
```

**Analysis**: Consistent fee rates across pairs ✅

### C-Threshold Compliance
```
Total Transactions: 50
C-Threshold Compliant: 48 (96%)
C-Threshold Violations: 2 (4%)
```

**Analysis**: High compliance rate ✅

### Routing Performance
```
Average Routing Time: 12.5ms
Min Routing Time: 8ms
Max Routing Time: 25ms
Cache Hit Rate: 85%
```

**Analysis**: Fast routing decisions ✅

## Manual Testing Steps

### 1. Deploy Pools
```bash
cd scripts
npm install
npm run deploy-pools
```

**Output**: `deployment-data/pools-devnet-{timestamp}.json`

### 2. Start Router
```bash
cd services/router
npm install
npm run dev
```

**API**: http://localhost:3000/api

### 3. Run Tests
```bash
cd scripts
npm run test-router ../deployment-data/pools-devnet-{timestamp}.json
```

**Output**: `test-results/` directory

## API Examples

### Get Smallest Shards
```bash
curl http://localhost:3000/api/shards/smallest/USDC_MINT/SOL_MINT/USDC_MINT
```

### Route a Trade
```bash
curl -X POST http://localhost:3000/api/route \
  -H "Content-Type: application/json" \
  -d '{
    "tokenA": "USDC_MINT",
    "tokenB": "SOL_MINT",
    "inputToken": "USDC_MINT",
    "inputAmount": "1000000000",
    "trader": "TRADER_PUBKEY"
  }'
```

### Get Statistics
```bash
curl http://localhost:3000/api/stats
```

## Key Metrics to Track

### 1. Routing Decisions
- ✅ Are trades going to smallest shards?
- ✅ Is random selection working for equal-sized shards?
- ✅ Are routing times fast (< 20ms)?

### 2. C-Threshold Compliance
- ✅ What percentage of trades satisfy OA/RA ≤ 0.0104?
- ✅ Which trades violate c-threshold?
- ✅ Are violations expected (large trades)?

### 3. Fee Collection
- ✅ Are fees calculated correctly?
- ✅ Do smaller shards collect more fees?
- ✅ Are fees proportional to trade size?

### 4. Price Impact
- ✅ What's the average price impact?
- ✅ Are large trades having higher impact?
- ✅ Is impact within acceptable ranges?

### 5. Shard Distribution
- ✅ How are trades distributed across shards?
- ✅ Is the distribution following smallest-shard strategy?
- ✅ Are all shards being utilized?

## Expected Results

### Smallest-Shard Strategy ✅
- Most trades routed to shards with smallest RA values
- USDC/SOL: Shard 2 (50K) gets most trades
- USDC/ETH: Shard 2 (75K) gets most trades
- SOL/ETH: Shard 2 (1K) gets most trades

### C-Non-Splitting Property ✅
- Small trades (< 0.5%): 100% compliance
- Medium trades (~1%): 95%+ compliance
- Large trades (> 1.04%): Expected violations

### Fee Behavior ✅
- Base fee: 0.25% (25/10000)
- Consistent across similar trade sizes
- Proportional to trade amount

### Performance ✅
- Routing time: < 20ms average
- Cache hit rate: 70-90%
- No routing failures

## Troubleshooting

### Router Service Won't Start
```bash
# Check if port 3000 is in use
lsof -i :3000

# Kill existing process
kill -9 <PID>

# Restart router
cd services/router && npm run dev
```

### No Pools Found
```bash
# Verify deployment file exists
ls deployment-data/

# Check deployment data
cat deployment-data/pools-devnet-*.json

# Verify PROGRAM_ID in router .env
cat services/router/.env
```

### Tests Failing
```bash
# Check router service is running
curl http://localhost:3000/api/health

# Verify deployment file path
ls deployment-data/pools-devnet-*.json

# Check logs
tail -f services/router/logs/*.log
```

## Next Steps

### 1. Analyze Results
- Review matrix data in `test-results/`
- Check shard distribution patterns
- Verify c-threshold compliance
- Analyze fee collection

### 2. Frontend Integration
- Use router API endpoints
- Display routing decisions to users
- Show expected output and fees
- Implement trade execution

### 3. Continue Implementation
- Task 3: Pool Manager (dynamic shard creation)
- Task 4: Rebalancer (price equilibrium)
- Task 5: Stress testing
- Task 6: Production deployment

## Files to Review

### Most Important
1. `test-results/router-test-{timestamp}-report.md` - Human-readable summary
2. `test-results/router-test-{timestamp}.csv` - Spreadsheet analysis
3. `test-results/router-test-{timestamp}-charts.txt` - Visual charts

### For Deep Analysis
1. `test-results/router-test-{timestamp}.json` - Complete data
2. `deployment-data/pools-devnet-{timestamp}.json` - Pool configuration

### Documentation
1. `TESTING-GUIDE.md` - Complete testing guide
2. `DEPLOYMENT-STATUS.md` - Current status
3. `services/router/README.md` - Router service docs

## Summary

You now have:
- ✅ **11 pools** deployed across 5 token pairs
- ✅ **Multiple shards** per pair with different sizes
- ✅ **Router service** that routes to smallest shards
- ✅ **Comprehensive tests** with 50+ transactions
- ✅ **Matrix data** tracking all metrics
- ✅ **Visualizations** showing distribution and fees

**Run the test and review the results to see the complete SAMM system in action!**

```bash
./run-full-samm-test.sh
```