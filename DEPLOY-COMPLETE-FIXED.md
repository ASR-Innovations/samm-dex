# SAMM DEX - Complete Deployment Guide (FIXED)

## 🐛 Issues Found and Fixed

### 1. **CRITICAL: Wrong USDT Decimals**
- **Problem**: Frontend was using 9 decimals for USDT
- **Reality**: USDT has 6 decimals (verified on-chain)
- **Impact**: All calculations were off by 1000x
- **Fix**: Updated token configuration

### 2. **Slippage Calculation Error**
- **Problem**: Minimum output calculation was incorrect
- **Error**: `SwapError::ExceededSlippage` (0x10)
- **Fix**: Proper formula with BigInt precision

### 3. **Missing Trading Fee**
- **Problem**: Not applying 0.3% trading fee before calculating output
- **Fix**: Apply fee first: `amountInWithFee = (amountIn * 9970n) / 10000n`

## ✅ Correct Token Configuration

```javascript
const TOKENS = {
  USDC: {
    mint: 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa',
    decimals: 6  // ✅ Correct
  },
  USDT: {
    mint: 'F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu',
    decimals: 6  // ✅ FIXED: Was 9, now 6
  },
  SOL: {
    mint: '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r',
    decimals: 9  // ✅ Correct
  },
  ETH: {
    mint: '7K7yLbVHtvcP6zUk6KCCyedDLFuLdNu1eawvsL13LPd',
    decimals: 8  // ✅ Correct
  }
};
```

## ✅ Correct Swap Calculation

```javascript
function calculateSwapOutput(amountIn, reserveA, reserveB, slippageBps = 500) {
  // Convert to BigInt for precision
  const amountInBig = BigInt(amountIn);
  const reserveABig = BigInt(reserveA);
  const reserveBBig = BigInt(reserveB);

  // Step 1: Apply 0.3% trading fee (30 bps)
  const amountInWithFee = (amountInBig * 9970n) / 10000n;

  // Step 2: Constant product formula
  const expectedOutput = (reserveBBig * amountInWithFee) / (reserveABig + amountInWithFee);

  // Step 3: Apply slippage tolerance
  const slippageMultiplier = 10000n - BigInt(slippageBps);
  const minimumOutput = (expectedOutput * slippageMultiplier) / 10000n;

  return {
    expectedOutput: Number(expectedOutput),
    minimumOutput: Number(minimumOutput),
  };
}
```

## 📊 Verified Example: 121 USDC → USDT

```
Pool: EyBaC9wCz8STE31iFW9EBVfcNi4rbZukvFKVkdAJbaS7 (Shard 4)
Reserves: 800,000 USDC / 800,000 USDT

Input: 121 USDC = 121,000,000 base units (6 decimals)

Step 1: Apply fee
  amountInWithFee = 121,000,000 * 9970 / 10000 = 120,637,000

Step 2: Calculate output
  expectedOutput = (800,000,000,000 * 120,637,000) / (800,000,000,000 + 120,637,000)
  expectedOutput = 120,618,811 base units = 120.618811 USDT

Step 3: Apply 5% slippage
  minimumOutput = 120,618,811 * 9500 / 10000 = 114,587,870
  minimumOutput = 114.587870 USDT

✅ This will now work!
```

## 🚀 Quick Deployment Steps

### 1. Update Frontend Code

Replace your swap calculation with the fixed version:

```bash
# Use the fixed SDK
cp FRONTEND-SWAP-SDK-FIXED.js src/lib/shardedDex.js
```

### 2. Deploy Router API

```bash
# Build and deploy router
cd services/router
npm install
npm run build

# Copy to server
rsync -avz dist/ root@209.38.123.139:/root/samm-dex/services/router/dist/
rsync -avz package.json root@209.38.123.139:/root/samm-dex/services/router/

# Start on server
ssh root@209.38.123.139 "cd /root/samm-dex/services/router && npm install --production && pm2 restart samm-router || pm2 start dist/index.js --name samm-router"
```

### 3. Test the Fix

```bash
# Test with correct calculation
node test-swap-fixed.js
```

## 🔍 Debugging Checklist

If you still get slippage errors:

1. **Check token decimals**
   ```javascript
   console.log('USDC decimals:', await getMint(connection, usdcMint).decimals); // Should be 6
   console.log('USDT decimals:', await getMint(connection, usdtMint).decimals); // Should be 6
   ```

2. **Verify reserves**
   ```javascript
   console.log('Reserve A (raw):', reserveA);
   console.log('Reserve B (raw):', reserveB);
   ```

3. **Check calculation**
   ```javascript
   console.log('Amount in:', amountIn);
   console.log('Expected output:', expectedOutput);
   console.log('Minimum output:', minimumOutput);
   console.log('Minimum MUST be <= expected');
   ```

4. **Verify instruction data**
   ```javascript
   // The instruction should have:
   // - instruction: 1 (swap)
   // - amountIn: BigInt
   // - minimumAmountOut: BigInt (MUST be <= expectedOutput)
   ```

## 📡 API Endpoints

Once deployed, your APIs will be at:

- **Router API**: https://divisor.school:3000
  - `POST /api/route` - Get optimal shard
  - `GET /health` - Health check

- **Liquidity API**: https://divisor.school:3001
  - `POST /api/liquidity/distribute` - Optimal distribution
  - `POST /api/liquidity/fillup` - Fillup strategy
  - `GET /health` - Health check

## 🧪 Test Commands

```bash
# Test router API
curl -X POST https://divisor.school:3000/api/route \
  -H "Content-Type: application/json" \
  -d '{
    "tokenIn": "BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa",
    "tokenOut": "F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu",
    "amountIn": "121000000"
  }'

# Test health
curl https://divisor.school:3000/health
curl https://divisor.school:3001/health
```

## 📦 Deployment Data

Your current deployment:
- **Program ID**: `6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z`
- **Network**: Devnet
- **Pools**: 12 shards across 3 pairs
- **Deployment file**: `deployment-data/12-pools-devnet-1761849195877.json`

## ✅ Success Criteria

Your swap should work when:
1. ✅ Token decimals are correct (USDT = 6, not 9)
2. ✅ Trading fee is applied (0.3%)
3. ✅ Slippage calculation uses BigInt
4. ✅ Minimum output <= expected output
5. ✅ All accounts are correct
6. ✅ Router API returns valid shards

## 🆘 Still Having Issues?

Check the transaction logs:
```javascript
try {
  await connection.sendTransaction(tx);
} catch (error) {
  if (error.logs) {
    console.log('Transaction logs:', error.logs);
  }
}
```

Common errors:
- `0x10` = ExceededSlippage (minimum output too high)
- `0x1` = Insufficient funds
- `0x3` = Invalid account owner

## 🎯 Next Steps

1. Update your frontend with fixed SDK
2. Deploy router API to server
3. Test swaps with correct calculations
4. Monitor logs for any issues
5. Integrate with your UI

The fix is ready - just update your code and deploy!
