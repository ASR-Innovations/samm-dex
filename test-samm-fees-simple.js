#!/usr/bin/env node

/**
 * Simple SAMM Fee Test
 * Query pool reserves and calculate expected output with SAMM fees
 */

const { Connection, PublicKey } = require('@solana/web3.js');
const { TokenSwap } = require('@solana/spl-token-swap');
const fs = require('fs');

const connection = new Connection('https://api.devnet.solana.com', 'confirmed');

// Load deployment
const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761839958617.json', 'utf8')
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);

console.log('🧪 SAMM Fee Calculation Test');
console.log('='.repeat(60));
console.log(`Program ID: ${SAMM_PROGRAM_ID.toBase58()}\n`);

async function getPoolInfo(poolAddress) {
  try {
    const accountInfo = await connection.getAccountInfo(new PublicKey(poolAddress));
    
    if (!accountInfo) {
      return null;
    }
    
    // Parse token swap state
    const data = accountInfo.data;
    
    // Token swap state layout (simplified)
    // We need to read the reserves from the token accounts
    return {
      exists: true,
      data: data
    };
  } catch (error) {
    console.error(`Error loading pool ${poolAddress}:`, error.message);
    return null;
  }
}

async function getTokenAccountBalance(tokenAccount) {
  try {
    const accountInfo = await connection.getAccountInfo(new PublicKey(tokenAccount));
    if (!accountInfo) return 0;
    
    // Token account data layout: amount is at bytes 64-72 (u64 little endian)
    const amount = accountInfo.data.readBigUInt64LE(64);
    return amount;
  } catch (error) {
    return 0n;
  }
}

// SAMM fee calculation function (from the Rust implementation)
function calculateSAMMFee(outputAmount, outputReserve, inputReserve) {
  if (outputAmount === 0n || outputReserve === 0n || inputReserve === 0n) {
    return 0n;
  }

  // SAMM parameters
  const BETA1_NUM = -105n;
  const BETA1_DEN = 100n;
  const RMIN_NUM = 1n;
  const RMIN_DEN = 1000n;
  const RMAX_NUM = 12n;
  const RMAX_DEN = 1000n;
  const SCALE = 1000000000000000000n; // 1e18

  // Calculate OA/RA ratio (scaled by 1e18)
  const oaRaRatio = (outputAmount * SCALE) / inputReserve;

  // Calculate β1 × (OA/RA)
  const beta1Term = (oaRaRatio * BETA1_NUM) / BETA1_DEN;

  // Calculate rmax scaled
  const rmaxScaled = (RMAX_NUM * SCALE) / RMAX_DEN;

  // Calculate β1 × (OA/RA) + rmax
  const feeRateScaled = beta1Term + rmaxScaled;

  // Calculate rmin scaled
  const rminScaled = (RMIN_NUM * SCALE) / RMIN_DEN;

  // Take max{rmin, β1×(OA/RA) + rmax}
  const finalFeeRate = feeRateScaled < rminScaled ? rminScaled : feeRateScaled;

  // Calculate fee: (RB/RA) × OA × fee_rate
  const fee = (outputReserve * outputAmount * finalFeeRate) / (inputReserve * SCALE);

  return fee;
}

// Standard constant product swap calculation
function calculateStandardSwap(inputAmount, inputReserve, outputReserve, feeNumerator, feeDenominator) {
  // Apply fee: input_after_fee = input * (1 - fee)
  const inputAfterFee = (inputAmount * (feeDenominator - feeNumerator)) / feeDenominator;
  
  // Constant product: output = (output_reserve * input_after_fee) / (input_reserve + input_after_fee)
  const outputAmount = (outputReserve * inputAfterFee) / (inputReserve + inputAfterFee);
  
  return outputAmount;
}

async function testPool(pool) {
  console.log(`\n📊 Pool: ${pool.poolAddress.slice(0,8)}...`);
  console.log(`   Liquidity: ${parseInt(pool.liquidityA).toLocaleString()} ${pool.tokenASymbol} / ${parseInt(pool.liquidityB).toLocaleString()} ${pool.tokenBSymbol}`);
  
  // Get actual reserves from token accounts
  const reserveA = await getTokenAccountBalance(pool.tokenAccountA);
  const reserveB = await getTokenAccountBalance(pool.tokenAccountB);
  
  const tokenADecimals = deploymentData.tokens.find(t => t.mint === pool.tokenA).decimals;
  const tokenBDecimals = deploymentData.tokens.find(t => t.mint === pool.tokenB).decimals;
  
  console.log(`   Actual reserves: ${Number(reserveA) / (10 ** tokenADecimals)} ${pool.tokenASymbol} / ${Number(reserveB) / (10 ** tokenBDecimals)} ${pool.tokenBSymbol}`);
  
  // Test trade: 100 USDC
  const tradeAmount = 100;
  const inputAmount = BigInt(tradeAmount * (10 ** tokenADecimals));
  
  // Calculate with standard AMM (0.25% fee)
  const standardOutput = calculateStandardSwap(inputAmount, reserveA, reserveB, 25n, 10000n);
  const standardOutputTokens = Number(standardOutput) / (10 ** tokenBDecimals);
  
  // Calculate with SAMM fees
  // First get output without fee
  const outputBeforeFee = (reserveB * inputAmount) / (reserveA + inputAmount);
  
  // Calculate SAMM fee
  const sammFee = calculateSAMMFee(outputBeforeFee, reserveB, reserveA);
  const sammOutput = outputBeforeFee - sammFee;
  const sammOutputTokens = Number(sammOutput) / (10 ** tokenBDecimals);
  
  console.log(`\n   ${tradeAmount} ${pool.tokenASymbol} trade:`);
  console.log(`   Standard AMM output: ${standardOutputTokens.toFixed(6)} ${pool.tokenBSymbol}`);
  console.log(`   SAMM output: ${sammOutputTokens.toFixed(6)} ${pool.tokenBSymbol}`);
  console.log(`   SAMM fee: ${Number(sammFee) / (10 ** tokenBDecimals)} ${pool.tokenBSymbol}`);
  
  // Calculate price impact
  const currentPrice = Number(reserveB) / Number(reserveA);
  const newPriceStandard = Number(reserveB - standardOutput) / Number(reserveA + inputAmount);
  const newPriceSAMM = Number(reserveB - sammOutput) / Number(reserveA + inputAmount);
  
  const priceImpactStandard = Math.abs(newPriceStandard - currentPrice) / currentPrice;
  const priceImpactSAMM = Math.abs(newPriceSAMM - currentPrice) / currentPrice;
  
  console.log(`   Standard price impact: ${(priceImpactStandard * 100).toFixed(3)}%`);
  console.log(`   SAMM price impact: ${(priceImpactSAMM * 100).toFixed(3)}%`);
  
  return {
    poolAddress: pool.poolAddress,
    shardSize: parseInt(pool.liquidityA),
    standardOutput: standardOutputTokens,
    sammOutput: sammOutputTokens,
    priceImpactStandard,
    priceImpactSAMM,
    sammFee: Number(sammFee) / (10 ** tokenBDecimals)
  };
}

async function main() {
  try {
    // Get USDC/SOL pools
    const usdcSolPools = deploymentData.pools
      .filter(p => p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL')
      .sort((a, b) => parseInt(a.liquidityA) - parseInt(b.liquidityA));
    
    console.log('Testing 100 USDC trade on all USDC/SOL shards\n');
    
    const results = [];
    
    for (const pool of usdcSolPools) {
      const result = await testPool(pool);
      results.push(result);
    }
    
    // Analysis
    console.log('\n' + '='.repeat(60));
    console.log('📈 SAMM Analysis:\n');
    
    console.log('SAMM Fee Comparison:');
    results.forEach(r => {
      console.log(`   ${r.shardSize.toLocaleString().padEnd(10)} USDC shard → ${r.sammFee.toFixed(6)} SOL fee (${(r.priceImpactSAMM * 100).toFixed(3)}% impact)`);
    });
    
    console.log('\nStandard AMM Comparison:');
    results.forEach(r => {
      console.log(`   ${r.shardSize.toLocaleString().padEnd(10)} USDC shard → ${(r.priceImpactStandard * 100).toFixed(3)}% impact`);
    });
    
    // Check SAMM property
    const smallestShard = results[0];
    const largestShard = results[results.length - 1];
    
    console.log('\n' + '='.repeat(60));
    console.log('SAMM c-smaller-better Property Test:\n');
    console.log(`Smallest shard (${smallestShard.shardSize.toLocaleString()} USDC):`);
    console.log(`   SAMM impact: ${(smallestShard.priceImpactSAMM * 100).toFixed(3)}%`);
    console.log(`   SAMM fee: ${smallestShard.sammFee.toFixed(6)} SOL`);
    
    console.log(`\nLargest shard (${largestShard.shardSize.toLocaleString()} USDC):`);
    console.log(`   SAMM impact: ${(largestShard.priceImpactSAMM * 100).toFixed(3)}%`);
    console.log(`   SAMM fee: ${largestShard.sammFee.toFixed(6)} SOL`);
    
    if (smallestShard.sammFee < largestShard.sammFee) {
      console.log('\n✅ SAMM VALIDATED: Smaller shards have LOWER fees!');
      console.log(`   Fee reduction: ${((1 - smallestShard.sammFee / largestShard.sammFee) * 100).toFixed(1)}%`);
    } else {
      console.log('\n⚠️  Unexpected: Larger shards have lower fees');
    }
    
    console.log('\n' + '='.repeat(60));
    
  } catch (error) {
    console.error('\n❌ Test failed:', error);
    console.error(error.stack);
    process.exit(1);
  }
}

main();
