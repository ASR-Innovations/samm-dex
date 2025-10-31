#!/usr/bin/env node

/**
 * Test SAMM Principle: Smaller shards = better prices for small trades
 * 
 * This test validates that for the SAME trade size:
 * - Trading on a smaller shard results in LESS price impact
 * - Trading on a larger shard results in MORE price impact
 */

const { Connection, PublicKey } = require('@solana/web3.js');
const fs = require('fs');

async function testShardComparison() {
  console.log('🧪 SAMM Shard Comparison Test');
  console.log('='.repeat(60));
  console.log('Testing: Do smaller shards provide better prices?\n');
  
  // Load deployment data
  const deploymentFiles = fs.readdirSync('deployment-data')
    .filter(f => f.startsWith('12-pools-devnet'))
    .sort()
    .reverse();
  
  const deploymentData = JSON.parse(
    fs.readFileSync(`deployment-data/${deploymentFiles[0]}`, 'utf8')
  );
  
  // Get USDC/SOL pools (4 shards with different sizes)
  const usdcSolPools = deploymentData.pools.filter(p => 
    p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL'
  ).sort((a, b) => parseInt(a.liquidityA) - parseInt(b.liquidityA));
  
  console.log('📊 Available USDC/SOL Shards:');
  usdcSolPools.forEach((pool, i) => {
    const usdcLiq = parseInt(pool.liquidityA);
    const solLiq = parseInt(pool.liquidityB);
    console.log(`   ${i+1}. ${pool.poolAddress.slice(0,8)}... - ${usdcLiq.toLocaleString()} USDC / ${solLiq.toLocaleString()} SOL`);
  });
  
  // Test trade: 100 USDC
  const tradeAmount = 100;
  const tradeAmountRaw = BigInt(100 * 1e6);
  
  console.log(`\n💱 Testing ${tradeAmount} USDC trade on each shard:\n`);
  
  const results = [];
  
  for (let i = 0; i < usdcSolPools.length; i++) {
    const pool = usdcSolPools[i];
    const reserveA = BigInt(parseInt(pool.liquidityA) * 1e6); // Convert to raw amount with decimals
    const reserveB = BigInt(parseInt(pool.liquidityB) * 1e9); // Convert to raw amount with decimals
    
    // Calculate swap using constant product formula
    // dy = y * dx / (x + dx)
    // With 0.25% fee: dx_after_fee = dx * 0.9975
    const feeNumerator = BigInt(25);
    const feeDenominator = BigInt(10000);
    
    const inputAfterFee = tradeAmountRaw * (feeDenominator - feeNumerator) / feeDenominator;
    const outputAmount = reserveB * inputAfterFee / (reserveA + inputAfterFee);
    
    // Calculate price impact
    const currentPrice = Number(reserveB) / Number(reserveA);
    const newPrice = Number(reserveB - outputAmount) / Number(reserveA + tradeAmountRaw);
    const priceImpact = Math.abs(newPrice - currentPrice) / currentPrice;
    
    const outputSOL = Number(outputAmount) / 1e9;
    const effectivePrice = tradeAmount / outputSOL;
    
    results.push({
      shardSize: Number(reserveA) / 1e6,
      outputSOL,
      effectivePrice,
      priceImpact,
      pool
    });
    
    console.log(`Shard ${i+1} (${(Number(reserveA) / 1e6).toLocaleString()} USDC liquidity):`);
    console.log(`   Output: ${outputSOL.toFixed(6)} SOL`);
    console.log(`   Effective price: ${effectivePrice.toFixed(2)} USDC/SOL`);
    console.log(`   Price impact: ${(priceImpact * 100).toFixed(3)}%`);
    console.log('');
  }
  
  // Analysis
  console.log('='.repeat(60));
  console.log('📊 SAMM Analysis:\n');
  
  // Sort by price impact (lower is better)
  const sortedByImpact = [...results].sort((a, b) => a.priceImpact - b.priceImpact);
  
  console.log('Ranking by Price Impact (best to worst):');
  sortedByImpact.forEach((r, i) => {
    console.log(`   ${i+1}. ${r.shardSize.toLocaleString()} USDC shard → ${(r.priceImpact * 100).toFixed(3)}% impact`);
  });
  
  console.log('');
  
  // Check if smaller shards have lower price impact
  const smallestShard = results[0];
  const largestShard = results[results.length - 1];
  
  console.log('Comparison:');
  console.log(`   Smallest shard (${smallestShard.shardSize.toLocaleString()} USDC): ${(smallestShard.priceImpact * 100).toFixed(3)}% impact`);
  console.log(`   Largest shard (${largestShard.shardSize.toLocaleString()} USDC): ${(largestShard.priceImpact * 100).toFixed(3)}% impact`);
  console.log('');
  
  if (smallestShard.priceImpact < largestShard.priceImpact) {
    console.log('✅ SAMM PRINCIPLE VALIDATED!');
    console.log('   Smaller shards provide BETTER prices (lower impact) for small trades');
    console.log(`   Improvement: ${((largestShard.priceImpact - smallestShard.priceImpact) / largestShard.priceImpact * 100).toFixed(1)}% better`);
  } else {
    console.log('❌ SAMM PRINCIPLE VIOLATED!');
    console.log('   Smaller shards should have lower price impact');
  }
  
  console.log('');
  console.log('='.repeat(60));
  
  // Test with different trade sizes
  console.log('\n📈 Testing multiple trade sizes:\n');
  
  const tradeSizes = [10, 100, 1000, 5000];
  
  for (const size of tradeSizes) {
    const tradeRaw = BigInt(size * 1e6);
    
    // Calculate for smallest and largest shard
    const smallResults = calculateSwap(
      BigInt(parseInt(usdcSolPools[0].liquidityA) * 1e6),
      BigInt(parseInt(usdcSolPools[0].liquidityB) * 1e9),
      tradeRaw
    );
    
    const largeResults = calculateSwap(
      BigInt(parseInt(usdcSolPools[3].liquidityA) * 1e6),
      BigInt(parseInt(usdcSolPools[3].liquidityB) * 1e9),
      tradeRaw
    );
    
    const advantage = ((largeResults.priceImpact - smallResults.priceImpact) / largeResults.priceImpact * 100);
    
    console.log(`${size} USDC trade:`);
    console.log(`   Small shard: ${(smallResults.priceImpact * 100).toFixed(3)}% impact`);
    console.log(`   Large shard: ${(largeResults.priceImpact * 100).toFixed(3)}% impact`);
    console.log(`   Advantage: ${advantage.toFixed(1)}% better on small shard`);
    console.log('');
  }
}

function calculateSwap(reserveA, reserveB, inputAmount) {
  const feeNumerator = BigInt(25);
  const feeDenominator = BigInt(10000);
  
  const inputAfterFee = inputAmount * (feeDenominator - feeNumerator) / feeDenominator;
  const outputAmount = reserveB * inputAfterFee / (reserveA + inputAfterFee);
  
  const currentPrice = Number(reserveB) / Number(reserveA);
  const newPrice = Number(reserveB - outputAmount) / Number(reserveA + inputAmount);
  const priceImpact = Math.abs(newPrice - currentPrice) / currentPrice;
  
  return {
    outputAmount,
    priceImpact
  };
}

testShardComparison().catch(console.error);
