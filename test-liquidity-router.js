#!/usr/bin/env node

/**
 * Test Liquidity Router
 * 
 * Validates the fillup strategy implementation:
 * 1. Identifies smallest shards correctly
 * 2. Provides optimal liquidity routing recommendations
 * 3. Validates liquidity distribution balance
 */

const { Connection, PublicKey } = require('@solana/web3.js');
const { getAccount } = require('@solana/spl-token');
const fs = require('fs');

// Load deployment data
const deploymentFile = process.argv[2] || 'deployment-data/12-pools-devnet-1761849195877.json';
const deploymentData = JSON.parse(fs.readFileSync(deploymentFile, 'utf8'));

const connection = new Connection(deploymentData.rpcUrl, 'confirmed');

/**
 * Get shard liquidity information
 */
async function getShardLiquidity(shards) {
  const shardLiquidity = [];

  for (const shard of shards) {
    try {
      const tokenAAccount = await getAccount(
        connection,
        new PublicKey(shard.tokenAccountA)
      );
      const tokenBAccount = await getAccount(
        connection,
        new PublicKey(shard.tokenAccountB)
      );

      const decimalsA = shard.tokenASymbol === 'USDC' || shard.tokenASymbol === 'USDT' ? 6 : 
                        shard.tokenASymbol === 'ETH' ? 8 : 9;
      const decimalsB = shard.tokenBSymbol === 'SOL' ? 9 : 6;

      const reserveA = Number(tokenAAccount.amount) / Math.pow(10, decimalsA);
      const reserveB = Number(tokenBAccount.amount) / Math.pow(10, decimalsB);

      // Calculate USD value (assuming tokenA is stablecoin or using SOL price)
      let totalLiquidityUSD;
      if (shard.tokenASymbol === 'USDC' || shard.tokenASymbol === 'USDT') {
        totalLiquidityUSD = reserveA * 2; // 50/50 split
      } else if (shard.tokenASymbol === 'ETH') {
        totalLiquidityUSD = reserveA * 2000 * 2; // Assume $2000 per ETH
      } else {
        totalLiquidityUSD = reserveA * 100 * 2; // Assume $100 per SOL
      }

      shardLiquidity.push({
        shardId: shard.poolAddress,
        shardNumber: shard.shardNumber,
        tokenASymbol: shard.tokenASymbol,
        tokenBSymbol: shard.tokenBSymbol,
        reserveA,
        reserveB,
        totalLiquidityUSD,
        shareOfTotal: 0, // Will calculate after
      });
    } catch (error) {
      console.error(`Error fetching shard ${shard.poolAddress}:`, error.message);
    }
  }

  // Calculate share of total
  const totalLiquidity = shardLiquidity.reduce((sum, s) => sum + s.totalLiquidityUSD, 0);
  shardLiquidity.forEach(s => {
    s.shareOfTotal = (s.totalLiquidityUSD / totalLiquidity) * 100;
  });

  return shardLiquidity;
}

/**
 * Identify smallest shards
 */
function identifySmallestShards(shards) {
  if (shards.length === 0) return [];

  const sorted = [...shards].sort((a, b) => a.reserveA - b.reserveA);
  const minReserve = sorted[0].reserveA;
  
  return sorted.filter(s => Math.abs(s.reserveA - minReserve) < 0.01);
}

/**
 * Calculate fillup strategy recommendation
 */
function calculateFillupStrategy(shards, depositAmountUSD) {
  const smallestShards = identifySmallestShards(shards);
  const totalLiquidity = shards.reduce((sum, s) => sum + s.totalLiquidityUSD, 0);
  const averageLiquidity = totalLiquidity / shards.length;

  const recommendations = [];

  if (smallestShards.length === 1) {
    const target = smallestShards[0];
    const ratio = target.reserveA / target.reserveB;
    
    recommendations.push({
      shard: target,
      reason: 'Smallest shard - optimal for fillup strategy',
      tokenAAmount: depositAmountUSD / 2,
      tokenBAmount: (depositAmountUSD / 2) / ratio,
      priority: 1,
    });
  } else {
    const amountPerShard = depositAmountUSD / smallestShards.length;
    
    smallestShards.forEach((shard, index) => {
      const ratio = shard.reserveA / shard.reserveB;
      
      recommendations.push({
        shard,
        reason: `One of ${smallestShards.length} equally-sized smallest shards`,
        tokenAAmount: amountPerShard / 2,
        tokenBAmount: (amountPerShard / 2) / ratio,
        priority: 1,
      });
    });
  }

  return {
    recommendations,
    smallestShards,
    totalLiquidity,
    averageLiquidity,
  };
}

/**
 * Display liquidity distribution
 */
function displayLiquidityDistribution(shards, pair) {
  console.log(`\n📊 Liquidity Distribution for ${pair}`);
  console.log(`${'='.repeat(80)}\n`);

  const sorted = [...shards].sort((a, b) => a.reserveA - b.reserveA);
  const totalLiquidity = shards.reduce((sum, s) => sum + s.totalLiquidityUSD, 0);
  const avgLiquidity = totalLiquidity / shards.length;

  console.log(`Total Liquidity: $${totalLiquidity.toLocaleString()}`);
  console.log(`Average per Shard: $${avgLiquidity.toLocaleString()}`);
  console.log(`Number of Shards: ${shards.length}\n`);

  console.log(`Shard | ${sorted[0].tokenASymbol.padEnd(6)} Reserve | ${sorted[0].tokenBSymbol.padEnd(6)} Reserve | USD Value    | % of Total`);
  console.log(`${'─'.repeat(80)}`);

  sorted.forEach(shard => {
    const marker = shard.reserveA === sorted[0].reserveA ? '🎯' : '  ';
    console.log(
      `${marker} ${shard.shardNumber}   | ` +
      `${shard.reserveA.toLocaleString().padStart(12)} | ` +
      `${shard.reserveB.toLocaleString().padStart(12)} | ` +
      `$${shard.totalLiquidityUSD.toLocaleString().padStart(11)} | ` +
      `${shard.shareOfTotal.toFixed(2).padStart(6)}%`
    );
  });

  console.log('');
}

/**
 * Display fillup strategy recommendations
 */
function displayFillupStrategy(strategy, depositAmount) {
  console.log(`\n💡 Fillup Strategy Recommendation`);
  console.log(`${'='.repeat(80)}\n`);

  console.log(`Deposit Amount: $${depositAmount.toLocaleString()}\n`);

  console.log(`Smallest Shards (Fillup Targets):`);
  strategy.smallestShards.forEach(shard => {
    console.log(`  🎯 Shard ${shard.shardNumber}: ${shard.reserveA.toLocaleString()} ${shard.tokenASymbol}`);
  });

  console.log(`\nRecommended Deposits:\n`);

  strategy.recommendations.forEach((rec, index) => {
    console.log(`${index + 1}. Shard ${rec.shard.shardNumber}`);
    console.log(`   Reason: ${rec.reason}`);
    console.log(`   Deposit: ${rec.tokenAAmount.toFixed(2)} ${rec.shard.tokenASymbol} + ${rec.tokenBAmount.toFixed(6)} ${rec.shard.tokenBSymbol}`);
    console.log(`   Current liquidity: $${rec.shard.totalLiquidityUSD.toLocaleString()}`);
    console.log(`   After deposit: $${(rec.shard.totalLiquidityUSD + rec.tokenAAmount * 2).toLocaleString()}`);
    console.log('');
  });

  // Check balance
  const maxShare = Math.max(...strategy.smallestShards.map(s => s.shareOfTotal));
  const isBalanced = maxShare <= 40;

  console.log(`Distribution Balance: ${isBalanced ? '✅ Balanced' : '⚠️  Imbalanced'}`);
  console.log(`  Largest shard: ${maxShare.toFixed(2)}% of total liquidity`);
  console.log(`  Target: ≤40% per shard\n`);
}

async function main() {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`🧪 LIQUIDITY ROUTER TEST`);
  console.log(`${'='.repeat(80)}`);
  console.log(`\nDeployment: ${deploymentFile}`);
  console.log(`Program ID: ${deploymentData.programId}\n`);

  // Group pools by pair
  const poolsByPair = {};
  deploymentData.pools.forEach(pool => {
    const pair = `${pool.tokenASymbol}/${pool.tokenBSymbol}`;
    if (!poolsByPair[pair]) {
      poolsByPair[pair] = [];
    }
    poolsByPair[pair].push(pool);
  });

  // Test each pair
  for (const [pair, pools] of Object.entries(poolsByPair)) {
    console.log(`\n${'─'.repeat(80)}`);
    console.log(`Testing ${pair}`);
    console.log(`${'─'.repeat(80)}`);

    // Get liquidity info
    const shards = await getShardLiquidity(pools);
    
    if (shards.length === 0) {
      console.log(`❌ No shards available for ${pair}\n`);
      continue;
    }

    // Display distribution
    displayLiquidityDistribution(shards, pair);

    // Test different deposit amounts
    const depositAmounts = [1000, 10000, 50000]; // USD

    for (const amount of depositAmounts) {
      const strategy = calculateFillupStrategy(shards, amount);
      displayFillupStrategy(strategy, amount);
    }
  }

  console.log(`\n${'='.repeat(80)}`);
  console.log(`✅ Liquidity Router Test Complete`);
  console.log(`${'='.repeat(80)}\n`);
}

main().catch(console.error);
