#!/usr/bin/env node

/**
 * Detailed SAMM Fee Analysis
 * Shows how the formula works across different shard sizes
 */

// SAMM parameters
const BETA1 = -1.05;
const RMIN = 0.001; // 0.1%
const RMAX = 0.012; // 1.2%

function calculateSAMMFeeRate(inputAmount, inputReserve) {
  // Calculate IA/RA ratio
  const iaRaRatio = inputAmount / inputReserve;
  
  // Calculate β1 × (IA/RA) + rmax
  const feeRate = BETA1 * iaRaRatio + RMAX;
  
  // Take max{rmin, β1×(IA/RA) + rmax}
  const finalFeeRate = Math.max(RMIN, feeRate);
  
  return {
    iaRaRatio,
    feeRate,
    finalFeeRate,
    feePercent: finalFeeRate * 100
  };
}

console.log('🔬 SAMM Fee Formula Analysis');
console.log('='.repeat(70));
console.log('');
console.log('Formula: tf_SAMM = IA × max{rmin, β1×(IA/RA) + rmax}');
console.log(`Parameters: β1 = ${BETA1}, rmax = ${RMAX} (${RMAX*100}%), rmin = ${RMIN} (${RMIN*100}%)`);
console.log('');

const inputAmount = 50; // 50 USDC
const shardSizes = [50000, 100000, 200000, 400000];

console.log(`Testing with ${inputAmount} USDC input across different shard sizes:`);
console.log('');

console.log('Shard Size → IA/RA → Fee Rate → Fee Amount');
console.log('-'.repeat(70));

const results = [];

shardSizes.forEach(shardSize => {
  const analysis = calculateSAMMFeeRate(inputAmount, shardSize);
  const feeAmount = inputAmount * analysis.finalFeeRate;
  const netAmount = inputAmount - feeAmount;
  
  results.push({
    shardSize,
    ...analysis,
    feeAmount,
    netAmount
  });
  
  console.log(`${shardSize.toLocaleString().padStart(10)} USDC → ${analysis.iaRaRatio.toFixed(6)} → ${(analysis.finalFeeRate * 100).toFixed(3)}% → ${feeAmount.toFixed(4)} USDC`);
});

console.log('');
console.log('='.repeat(70));
console.log('📊 ANALYSIS');
console.log('='.repeat(70));
console.log('');

// Compare smallest vs largest
const smallest = results[0];
const largest = results[results.length - 1];

console.log('Smallest Shard (50k USDC):');
console.log(`  IA/RA ratio: ${smallest.iaRaRatio.toFixed(6)}`);
console.log(`  Fee rate: ${(smallest.finalFeeRate * 100).toFixed(3)}%`);
console.log(`  Fee amount: ${smallest.feeAmount.toFixed(4)} USDC`);
console.log(`  Net amount: ${smallest.netAmount.toFixed(4)} USDC`);
console.log('');

console.log('Largest Shard (400k USDC):');
console.log(`  IA/RA ratio: ${largest.iaRaRatio.toFixed(6)}`);
console.log(`  Fee rate: ${(largest.finalFeeRate * 100).toFixed(3)}%`);
console.log(`  Fee amount: ${largest.feeAmount.toFixed(4)} USDC`);
console.log(`  Net amount: ${largest.netAmount.toFixed(4)} USDC`);
console.log('');

const feeSavings = largest.feeAmount - smallest.feeAmount;
const savingsPercent = (feeSavings / largest.feeAmount) * 100;

console.log('Comparison:');
console.log(`  Fee on smallest shard: ${smallest.feeAmount.toFixed(4)} USDC`);
console.log(`  Fee on largest shard:  ${largest.feeAmount.toFixed(4)} USDC`);
console.log(`  Savings: ${feeSavings.toFixed(4)} USDC (${savingsPercent.toFixed(2)}% less)`);
console.log('');

if (smallest.feeAmount < largest.feeAmount) {
  console.log('✅ c-smaller-better property HOLDS!');
  console.log('   Smaller shards have LOWER fees');
  console.log('   Traders are incentivized to use smaller shards');
} else {
  console.log('❌ c-smaller-better property VIOLATED');
  console.log('   Larger shards have lower fees');
}
console.log('');

console.log('How it works:');
console.log('  1. Smaller shards → Higher IA/RA ratio');
console.log('  2. Higher IA/RA × negative β1 → Lower fee rate');
console.log('  3. Lower fee rate → Better deal for traders!');
console.log('');

console.log('Why the on-chain test showed opposite:');
console.log('  The test measured USDC spent per SOL received (rate)');
console.log('  This includes both fees AND price impact');
console.log('  Price impact dominates for small trades, masking fee differences');
