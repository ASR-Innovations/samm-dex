#!/usr/bin/env node

/**
 * Diagnose SAMM Fee Calculation
 * Calculate expected vs actual fees
 */

// SAMM parameters
const BETA1 = -1.05;
const RMIN = 0.001; // 0.1%
const RMAX = 0.012; // 1.2%

function calculateSAMMFee(outputAmount, outputReserve, inputReserve) {
  // Calculate OA/RA ratio
  const oaRaRatio = outputAmount / inputReserve;
  
  // Calculate β1 × (OA/RA) + rmax
  const feeRate = BETA1 * oaRaRatio + RMAX;
  
  // Take max{rmin, β1×(OA/RA) + rmax}
  const finalFeeRate = Math.max(RMIN, feeRate);
  
  // Calculate fee as percentage of output
  const fee = outputAmount * finalFeeRate;
  
  return {
    oaRaRatio,
    feeRate,
    finalFeeRate,
    fee,
    feePercent: finalFeeRate * 100
  };
}

function calculateStandardAMMOutput(inputAmount, inputReserve, outputReserve) {
  // Standard AMM: output = (outputReserve * inputAmount) / (inputReserve + inputAmount)
  return (outputReserve * inputAmount) / (inputReserve + inputAmount);
}

console.log('🔬 SAMM Fee Diagnosis');
console.log('='.repeat(70));
console.log('');

// Test case: 100 USDC → SOL on 50k USDC / 500 SOL pool
const inputAmount = 100; // USDC
const inputReserve = 50000; // USDC
const outputReserve = 500; // SOL

console.log('Pool: 50,000 USDC / 500 SOL');
console.log(`Trade: ${inputAmount} USDC → ? SOL`);
console.log('');

// Calculate standard AMM output (no fees)
const standardOutput = calculateStandardAMMOutput(inputAmount, inputReserve, outputReserve);
console.log(`Standard AMM output (no fees): ${standardOutput.toFixed(6)} SOL`);
console.log('');

// Calculate SAMM fee on this output
const sammFee = calculateSAMMFee(standardOutput, outputReserve, inputReserve);

console.log('SAMM Fee Calculation:');
console.log(`  OA/RA ratio: ${sammFee.oaRaRatio.toFixed(6)}`);
console.log(`  β1 × (OA/RA) + rmax: ${sammFee.feeRate.toFixed(6)}`);
console.log(`  Final fee rate: ${sammFee.finalFeeRate.toFixed(6)} (${sammFee.feePercent.toFixed(2)}%)`);
console.log(`  Fee amount: ${sammFee.fee.toFixed(6)} SOL`);
console.log(`  Net output: ${(standardOutput - sammFee.fee).toFixed(6)} SOL`);
console.log('');

// What we actually got
const actualOutput = 0.1; // SOL
const actualFee = standardOutput - actualOutput;
const actualFeePercent = (actualFee / standardOutput) * 100;

console.log('Actual Results:');
console.log(`  Output received: ${actualOutput.toFixed(6)} SOL`);
console.log(`  Implied fee: ${actualFee.toFixed(6)} SOL (${actualFeePercent.toFixed(2)}%)`);
console.log('');

// Diagnosis
console.log('Diagnosis:');
if (Math.abs(actualOutput - (standardOutput - sammFee.fee)) < 0.01) {
  console.log('  ✅ SAMM fees are working correctly!');
} else {
  console.log(`  ❌ Fee mismatch!`);
  console.log(`     Expected: ${(standardOutput - sammFee.fee).toFixed(6)} SOL`);
  console.log(`     Got: ${actualOutput.toFixed(6)} SOL`);
  console.log(`     Difference: ${Math.abs(actualOutput - (standardOutput - sammFee.fee)).toFixed(6)} SOL`);
  
  // Check if it's 10x off
  if (Math.abs(actualOutput * 10 - (standardOutput - sammFee.fee)) < 0.01) {
    console.log('  ⚠️  Output is 10x too small - possible decimal/scaling issue');
  }
  
  // Check if fee is being applied to wrong amount
  const feeOnInput = calculateSAMMFee(inputAmount, outputReserve, inputReserve);
  console.log(`\n  Testing if fee calculated on input instead:`);
  console.log(`     Fee on input: ${feeOnInput.fee.toFixed(6)}`);
  console.log(`     Would give output: ${(standardOutput - feeOnInput.fee).toFixed(6)} SOL`);
}
