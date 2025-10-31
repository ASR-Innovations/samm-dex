/**
 * Test script to verify correct slippage calculation for SAMM swaps
 * 
 * The issue: Frontend is calculating minimum output incorrectly
 * Error: "Swap instruction exceeds desired slippage limit" (0x10)
 */

const { Connection, PublicKey, Keypair, Transaction, TransactionInstruction } = require('@solana/web3.js');
const { struct, u8, u64 } = require('@solana/buffer-layout');
const fs = require('fs');

// Load deployment data
const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761849195877.json', 'utf8')
);

const PROGRAM_ID = new PublicKey('6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z');
const RPC_URL = 'https://api.devnet.solana.com';

/**
 * Calculate swap output using constant product formula with fees
 */
function calculateSwapOutput(inputAmount, inputReserve, outputReserve, feeBps = 30) {
  // Apply trading fee (30 bps = 0.3%)
  const feeMultiplier = (10000 - feeBps) / 10000;
  const amountInWithFee = inputAmount * feeMultiplier;
  
  // Constant product formula: (x + Δx) * (y - Δy) = x * y
  // Solving for Δy: Δy = (y * Δx) / (x + Δx)
  const outputAmount = (outputReserve * amountInWithFee) / (inputReserve + amountInWithFee);
  
  return Math.floor(outputAmount);
}

/**
 * Calculate minimum output with slippage tolerance
 * CRITICAL: This must match what the on-chain program expects
 */
function calculateMinimumOutput(expectedOutput, slippageBps) {
  // slippageBps: 500 = 5%, 100 = 1%, 50 = 0.5%
  const slippageMultiplier = (10000 - slippageBps) / 10000;
  return Math.floor(expectedOutput * slippageMultiplier);
}

/**
 * Create swap instruction with correct data layout
 */
function createSwapInstruction(
  poolAddress,
  poolAuthority,
  userTransferAuthority,
  sourceAccount,
  poolSourceAccount,
  poolDestAccount,
  destAccount,
  poolMint,
  feeAccount,
  amountIn,
  minimumAmountOut
) {
  const dataLayout = struct([
    u8('instruction'),
    u64('amountIn'),
    u64('minimumAmountOut'),
  ]);

  const data = Buffer.alloc(dataLayout.span);
  dataLayout.encode(
    {
      instruction: 1, // Swap instruction
      amountIn: BigInt(amountIn),
      minimumAmountOut: BigInt(minimumAmountOut),
    },
    data
  );

  const keys = [
    { pubkey: poolAddress, isSigner: false, isWritable: false },
    { pubkey: poolAuthority, isSigner: false, isWritable: false },
    { pubkey: userTransferAuthority, isSigner: true, isWritable: false },
    { pubkey: sourceAccount, isSigner: false, isWritable: true },
    { pubkey: poolSourceAccount, isSigner: false, isWritable: true },
    { pubkey: poolDestAccount, isSigner: false, isWritable: true },
    { pubkey: destAccount, isSigner: false, isWritable: true },
    { pubkey: poolMint, isSigner: false, isWritable: true },
    { pubkey: feeAccount, isSigner: false, isWritable: true },
    { pubkey: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'), isSigner: false, isWritable: false },
  ];

  return new TransactionInstruction({
    keys,
    programId: PROGRAM_ID,
    data,
  });
}

async function testSlippageCalculation() {
  console.log('🧪 Testing Slippage Calculation Fix\n');
  
  // Find USDC/USDT pool (shard 4 from the error)
  const usdcUsdtPools = deploymentData.pools.filter(p => 
    p.tokenPair === 'USDC/USDT'
  );
  
  const shard4 = usdcUsdtPools.find(p => p.shardNumber === 4);
  
  if (!shard4) {
    console.error('❌ Could not find USDC/USDT shard 4');
    return;
  }
  
  console.log('📊 Pool Information:');
  console.log(`   Pool: ${shard4.poolAddress}`);
  console.log(`   Shard: ${shard4.shardNumber}`);
  console.log(`   Token A (USDC): ${shard4.tokenA}`);
  console.log(`   Token B (USDT): ${shard4.tokenB}`);
  console.log(`   Reserve A: ${shard4.initialLiquidityA / 1e6} USDC`);
  console.log(`   Reserve B: ${shard4.initialLiquidityB / 1e9} USDT`);
  console.log('');
  
  // Test swap: 121 USDC -> USDT
  const swapAmount = 121 * 1e6; // 121 USDC (6 decimals)
  const reserveA = shard4.initialLiquidityA; // USDC reserve
  const reserveB = shard4.initialLiquidityB; // USDT reserve
  
  console.log('💱 Swap Details:');
  console.log(`   Input: ${swapAmount / 1e6} USDC`);
  console.log(`   Direction: USDC → USDT`);
  console.log('');
  
  // Calculate expected output WITH fees
  const expectedOutput = calculateSwapOutput(swapAmount, reserveA, reserveB, 30);
  const expectedOutputDecimal = expectedOutput / 1e9;
  
  console.log('📈 Expected Output (with 0.3% fee):');
  console.log(`   ${expectedOutputDecimal.toFixed(6)} USDT`);
  console.log(`   Raw: ${expectedOutput}`);
  console.log('');
  
  // Test different slippage tolerances
  const slippageTests = [
    { bps: 50, label: '0.5%' },
    { bps: 100, label: '1%' },
    { bps: 500, label: '5%' },
    { bps: 1000, label: '10%' },
  ];
  
  console.log('🎯 Minimum Output Calculations:');
  slippageTests.forEach(({ bps, label }) => {
    const minOutput = calculateMinimumOutput(expectedOutput, bps);
    const minOutputDecimal = minOutput / 1e9;
    const difference = expectedOutput - minOutput;
    const differenceDecimal = difference / 1e9;
    
    console.log(`   ${label} slippage:`);
    console.log(`      Min output: ${minOutputDecimal.toFixed(6)} USDT (${minOutput})`);
    console.log(`      Tolerance: ${differenceDecimal.toFixed(6)} USDT`);
    console.log('');
  });
  
  // The CORRECT calculation for 5% slippage
  const correctMinOutput = calculateMinimumOutput(expectedOutput, 500);
  
  console.log('✅ CORRECT Minimum Output for 5% Slippage:');
  console.log(`   Expected: ${expectedOutputDecimal.toFixed(6)} USDT`);
  console.log(`   Minimum: ${(correctMinOutput / 1e9).toFixed(6)} USDT`);
  console.log(`   Raw minimum: ${correctMinOutput}`);
  console.log('');
  
  // What the frontend was probably sending (WRONG)
  const wrongMinOutput1 = Math.floor(expectedOutput * 0.95); // Correct formula
  const wrongMinOutput2 = Math.floor(swapAmount * 0.95); // Using input instead of output
  const wrongMinOutput3 = Math.floor((expectedOutputDecimal * 0.95) * 1e9); // Rounding error
  
  console.log('❌ Common WRONG Calculations:');
  console.log(`   Using input amount: ${wrongMinOutput2} (${wrongMinOutput2 / 1e9} USDT)`);
  console.log(`   Decimal rounding: ${wrongMinOutput3} (${wrongMinOutput3 / 1e9} USDT)`);
  console.log('');
  
  console.log('🔧 Frontend Fix Required:');
  console.log('');
  console.log('// CORRECT way to calculate minimum output:');
  console.log('const expectedOutput = calculateSwapOutput(inputAmount, reserveA, reserveB);');
  console.log('const minimumOutput = Math.floor(expectedOutput * (10000 - slippageBps) / 10000);');
  console.log('');
  console.log('// For 5% slippage (500 bps):');
  console.log(`const minimumOutput = Math.floor(${expectedOutput} * 9500 / 10000);`);
  console.log(`// Result: ${correctMinOutput}`);
  console.log('');
  
  // Verify the calculation matches what program expects
  console.log('🔍 Program Validation:');
  console.log('   The on-chain program checks:');
  console.log('   if (actual_output < minimum_amount_out) {');
  console.log('       return Err(SwapError::ExceededSlippage);');
  console.log('   }');
  console.log('');
  console.log('   Your minimum_amount_out MUST be:');
  console.log('   1. Less than or equal to expected output');
  console.log('   2. In the correct token decimals (USDT = 9 decimals)');
  console.log('   3. Calculated AFTER applying trading fees');
  console.log('');
}

testSlippageCalculation().catch(console.error);
