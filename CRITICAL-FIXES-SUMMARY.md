# 🚨 CRITICAL FIXES FOR SAMM DEX

## Problem: Slippage Error (0x10)

Your swap is failing with:
```
Error: Swap instruction exceeds desired slippage limit
Program error: 0x10 (ExceededSlippage)
```

## Root Causes Found

### 1. ❌ WRONG TOKEN DECIMALS
**Your frontend is using 9 decimals for USDT, but it's actually 6 decimals!**

```javascript
// ❌ WRONG (what you have)
const USDT_DECIMALS = 9;

// ✅ CORRECT (what it should be)
const USDT_DECIMALS = 6;
```

**Verified on-chain:**
- USDC: 6 decimals ✅
- USDT: 6 decimals ✅ (NOT 9!)
- SOL: 9 decimals ✅
- ETH: 8 decimals ✅

### 2. ❌ INCORRECT SLIPPAGE CALCULATION

Your frontend is calculating minimum output incorrectly, causing it to be HIGHER than the actual output the program calculates.

## The Fix

### Step 1: Update Token Decimals

In your frontend code, find where you define token decimals and change:

```javascript
const TOKENS = {
  'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa': { 
    symbol: 'USDC', 
    decimals: 6 
  },
  'F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu': { 
    symbol: 'USDT', 
    decimals: 6  // ✅ CHANGE THIS FROM 9 TO 6
  },
  '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r': { 
    symbol: 'SOL', 
    decimals: 9 
  },
  '7K7yLbVHtvcP6zUk6KCCyedDLFuLdNu1eawvsL13LPd': { 
    symbol: 'ETH', 
    decimals: 8 
  },
};
```

### Step 2: Fix Swap Calculation

Replace your swap calculation function with this CORRECT version:

```javascript
function calculateSwapOutput(amountIn, reserveA, reserveB, slippageBps = 500) {
  // Use BigInt for precision
  const amountInBig = BigInt(amountIn);
  const reserveABig = BigInt(reserveA);
  const reserveBBig = BigInt(reserveB);

  // Step 1: Apply 0.3% trading fee (30 bps)
  const amountInWithFee = (amountInBig * 9970n) / 10000n;

  // Step 2: Constant product formula: Δy = (y * Δx_fee) / (x + Δx_fee)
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

### Step 3: Use Correct Minimum Output

When building your swap instruction, make sure you're using the `minimumOutput` from the calculation above:

```javascript
const { expectedOutput, minimumOutput } = calculateSwapOutput(
  amountIn,
  reserveA,
  reserveB,
  500 // 5% slippage = 500 bps
);

// Use minimumOutput in your swap instruction
const swapInstruction = createSwapInstruction(
  // ... other params ...
  amountIn,
  minimumOutput  // ✅ This MUST be from the calculation above
);
```

## Example: 121 USDC → USDT

With the CORRECT calculation:

```
Input: 121 USDC = 121,000,000 base units (6 decimals)
Reserves: 800,000,000,000 USDC / 800,000,000,000 USDT

Step 1: Apply 0.3% fee
  amountInWithFee = 121,000,000 * 9970 / 10000 = 120,637,000

Step 2: Calculate output
  expectedOutput = (800,000,000,000 * 120,637,000) / (800,000,000,000 + 120,637,000)
  expectedOutput = 120,618,811 base units
  expectedOutput = 120.618811 USDT (÷ 1e6, not 1e9!)

Step 3: Apply 5% slippage
  minimumOutput = 120,618,811 * 9500 / 10000
  minimumOutput = 114,587,870 base units
  minimumOutput = 114.587870 USDT

✅ This will work!
```

## Quick Test

To verify your fix is working:

1. Check token decimals:
```javascript
console.log('USDT decimals:', TOKENS['F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu'].decimals);
// Should print: 6
```

2. Test calculation:
```javascript
const result = calculateSwapOutput(
  121000000,  // 121 USDC
  800000000000n,  // 800k USDC reserve
  800000000000n,  // 800k USDT reserve
  500  // 5% slippage
);

console.log('Expected:', result.expectedOutput / 1e6, 'USDT');
console.log('Minimum:', result.minimumOutput / 1e6, 'USDT');
console.log('Valid:', result.minimumOutput <= result.expectedOutput);
// Should print:
// Expected: 120.618811 USDT
// Minimum: 114.58787 USDT
// Valid: true
```

3. Verify minimum < expected:
```javascript
if (minimumOutput > expectedOutput) {
  console.error('❌ ERROR: This will cause slippage error!');
} else {
  console.log('✅ Calculation is correct');
}
```

## Files to Update

1. **Your swap SDK/service file** - Update token decimals and calculation
2. **Your swap component** - Make sure it uses the fixed calculation
3. **Any token configuration files** - Update USDT decimals to 6

## After Fixing

Your swaps should work without the slippage error. The transaction will:
1. ✅ Calculate correct expected output
2. ✅ Calculate correct minimum output
3. ✅ Pass on-chain slippage check
4. ✅ Execute successfully

## Need Help?

If you're still getting errors after these fixes:

1. Check your console logs - what are the actual values being sent?
2. Verify reserves are being fetched correctly
3. Make sure you're using BigInt for all calculations
4. Confirm the minimum output is less than expected output

The fix is simple: **USDT has 6 decimals, not 9!** Update that and use the correct calculation formula.
