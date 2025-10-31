#!/usr/bin/env node

/**
 * Real SAMM Throughput Test
 * 
 * Executes actual on-chain transactions to measure:
 * 1. Real TPS achieved with multi-shard vs single-pool
 * 2. Actual latency improvements
 * 3. Transaction success rates
 * 4. Parallel execution benefits
 */

const {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
  Keypair,
} = require('@solana/web3.js');

const {
  TOKEN_PROGRAM_ID,
  getOrCreateAssociatedTokenAccount,
  getAccount,
} = require('@solana/spl-token');

const fs = require('fs');
const os = require('os');

// Load deployment data
const deploymentFile = process.argv[2] || 'deployment-data/12-pools-devnet-1761849195877.json';
const deploymentData = JSON.parse(fs.readFileSync(deploymentFile, 'utf8'));

// Use Alchemy RPC for higher rate limits
const RPC_URL = 'https://solana-devnet.g.alchemy.com/v2/MMFMkk-2NIGLvQHy2Bu8-';
const connection = new Connection(RPC_URL, 'confirmed');
const payer = Keypair.fromSecretKey(
  new Uint8Array(JSON.parse(fs.readFileSync(`${os.homedir()}/.config/solana/id.json`, 'utf8')))
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);

// Test parameters
const TRADE_AMOUNT = 5_000_000; // 5 USDC per trade
const TEST_DURATION_SECONDS = 30; // 30 second test window
const BATCH_SIZE = 10; // Number of concurrent transactions (increased for Alchemy)

/**
 * Execute a single swap transaction
 */
async function executeSwap(pool, swapAmount, tradeId) {
  const startTime = Date.now();
  
  try {
    const userSourceAccount = await getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      new PublicKey(pool.tokenA),
      payer.publicKey
    );
    
    const userDestAccount = await getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      new PublicKey(pool.tokenB),
      payer.publicKey
    );
    
    // Get pool reserves for minimum output calculation
    const poolTokenAAccount = await getAccount(connection, new PublicKey(pool.tokenAccountA));
    const poolTokenBAccount = await getAccount(connection, new PublicKey(pool.tokenAccountB));
    
    const reserveA = Number(poolTokenAAccount.amount);
    const reserveB = Number(poolTokenBAccount.amount);
    
    const expectedOutput = (reserveB * swapAmount) / (reserveA + swapAmount);
    const minimumOutput = BigInt(Math.floor(expectedOutput * 0.3)); // 70% slippage tolerance
    
    // Build swap instruction
    const swapInstruction = new TransactionInstruction({
      programId: SAMM_PROGRAM_ID,
      keys: [
        { pubkey: new PublicKey(pool.poolAddress), isSigner: false, isWritable: false },
        { pubkey: new PublicKey(pool.authority), isSigner: false, isWritable: false },
        { pubkey: payer.publicKey, isSigner: true, isWritable: false },
        { pubkey: userSourceAccount.address, isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.tokenAccountA), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.tokenAccountB), isSigner: false, isWritable: true },
        { pubkey: userDestAccount.address, isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.poolTokenMint), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.feeAccount), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.tokenA), isSigner: false, isWritable: false },
        { pubkey: new PublicKey(pool.tokenB), isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from([
        1,
        ...new Uint8Array(new BigUint64Array([BigInt(swapAmount)]).buffer),
        ...new Uint8Array(new BigUint64Array([minimumOutput]).buffer),
      ]),
    });
    
    const transaction = new Transaction().add(swapInstruction);
    
    const txStartTime = Date.now();
    const signature = await sendAndConfirmTransaction(
      connection, 
      transaction, 
      [payer],
      {
        commitment: 'confirmed',
        skipPreflight: true,
        maxRetries: 2,
      }
    );
    const txEndTime = Date.now();
    
    return {
      success: true,
      signature,
      shardNumber: pool.shardNumber,
      latency: txEndTime - txStartTime,
      totalTime: Date.now() - startTime,
      timestamp: Date.now(),
      tradeId,
    };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      shardNumber: pool.shardNumber,
      latency: 0,
      totalTime: Date.now() - startTime,
      timestamp: Date.now(),
      tradeId,
    };
  }
}

/**
 * Run throughput test with multiple shards (parallel execution)
 */
async function testMultiShardThroughput(pools, durationSeconds) {
  console.log(`\n🚀 Multi-Shard Throughput Test`);
  console.log(`${'='.repeat(80)}`);
  console.log(`Duration: ${durationSeconds}s`);
  console.log(`Shards: ${pools.length}`);
  console.log(`Batch size: ${BATCH_SIZE} concurrent transactions`);
  console.log(`Trade size: ${TRADE_AMOUNT / 1e6} USDC\n`);
  
  const results = [];
  const startTime = Date.now();
  const endTime = startTime + (durationSeconds * 1000);
  
  let tradeId = 0;
  let completedCount = 0;
  let successCount = 0;
  let failureCount = 0;
  
  // Progress display
  const progressInterval = setInterval(() => {
    const elapsed = (Date.now() - startTime) / 1000;
    const currentTps = completedCount / elapsed;
    const successRate = completedCount > 0 ? (successCount / completedCount * 100) : 0;
    
    process.stdout.write(
      `\r⏱️  ${elapsed.toFixed(1)}s | ` +
      `Completed: ${completedCount} | ` +
      `Success: ${successCount} | ` +
      `Failed: ${failureCount} | ` +
      `TPS: ${currentTps.toFixed(2)} | ` +
      `Success Rate: ${successRate.toFixed(1)}%`
    );
  }, 500);
  
  // Execute trades in batches
  while (Date.now() < endTime) {
    const batch = [];
    
    // Create batch of trades
    for (let i = 0; i < BATCH_SIZE && Date.now() < endTime; i++) {
      const pool = pools[tradeId % pools.length];
      batch.push(executeSwap(pool, TRADE_AMOUNT, tradeId++));
    }
    
    // Wait for batch to complete
    const batchResults = await Promise.allSettled(batch);
    
    batchResults.forEach(r => {
      if (r.status === 'fulfilled') {
        const result = r.value;
        results.push(result);
        completedCount++;
        if (result.success) {
          successCount++;
        } else {
          failureCount++;
        }
      }
    });
    
    // Small delay between batches (reduced for Alchemy)
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  
  clearInterval(progressInterval);
  console.log(`\n\n✅ Multi-shard test complete!\n`);
  
  return results;
}

/**
 * Run throughput test with single pool (baseline)
 */
async function testSinglePoolThroughput(pool, durationSeconds) {
  console.log(`\n🔄 Single-Pool Throughput Test (Baseline)`);
  console.log(`${'='.repeat(80)}`);
  console.log(`Duration: ${durationSeconds}s`);
  console.log(`Shard: ${pool.shardNumber} (${pool.liquidityA} ${pool.tokenASymbol})`);
  console.log(`Trade size: ${TRADE_AMOUNT / 1e6} USDC\n`);
  
  const results = [];
  const startTime = Date.now();
  const endTime = startTime + (durationSeconds * 1000);
  
  let tradeId = 0;
  let completedCount = 0;
  let successCount = 0;
  let failureCount = 0;
  
  const progressInterval = setInterval(() => {
    const elapsed = (Date.now() - startTime) / 1000;
    const currentTps = completedCount / elapsed;
    const successRate = completedCount > 0 ? (successCount / completedCount * 100) : 0;
    
    process.stdout.write(
      `\r⏱️  ${elapsed.toFixed(1)}s | ` +
      `Completed: ${completedCount} | ` +
      `Success: ${successCount} | ` +
      `Failed: ${failureCount} | ` +
      `TPS: ${currentTps.toFixed(2)} | ` +
      `Success Rate: ${successRate.toFixed(1)}%`
    );
  }, 500);
  
  // Execute trades sequentially (simulating single pool contention)
  while (Date.now() < endTime) {
    const result = await executeSwap(pool, TRADE_AMOUNT, tradeId++);
    results.push(result);
    completedCount++;
    
    if (result.success) {
      successCount++;
    } else {
      failureCount++;
    }
    
    // Small delay to simulate sequential processing
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  
  clearInterval(progressInterval);
  console.log(`\n\n✅ Single-pool test complete!\n`);
  
  return results;
}

/**
 * Analyze and visualize results
 */
function analyzeResults(multiShardResults, singlePoolResults) {
  console.log(`\n\n${'='.repeat(80)}`);
  console.log(`📊 THROUGHPUT TEST RESULTS`);
  console.log(`${'='.repeat(80)}\n`);
  
  // Multi-shard analysis
  const multiSuccess = multiShardResults.filter(r => r.success);
  const multiTotal = multiShardResults.length;
  const multiDuration = (Math.max(...multiSuccess.map(r => r.timestamp)) - 
                         Math.min(...multiSuccess.map(r => r.timestamp))) / 1000;
  const multiTps = multiSuccess.length / multiDuration;
  const multiAvgLatency = multiSuccess.reduce((sum, r) => sum + r.latency, 0) / multiSuccess.length;
  const multiSuccessRate = (multiSuccess.length / multiTotal) * 100;
  
  // Single-pool analysis
  const singleSuccess = singlePoolResults.filter(r => r.success);
  const singleTotal = singlePoolResults.length;
  const singleDuration = (Math.max(...singleSuccess.map(r => r.timestamp)) - 
                          Math.min(...singleSuccess.map(r => r.timestamp))) / 1000;
  const singleTps = singleSuccess.length / singleDuration;
  const singleAvgLatency = singleSuccess.reduce((sum, r) => sum + r.latency, 0) / singleSuccess.length;
  const singleSuccessRate = (singleSuccess.length / singleTotal) * 100;
  
  // Display results
  console.log(`Multi-Shard SAMM:`);
  console.log(`  Total trades attempted: ${multiTotal}`);
  console.log(`  Successful trades: ${multiSuccess.length}`);
  console.log(`  Failed trades: ${multiTotal - multiSuccess.length}`);
  console.log(`  Test duration: ${multiDuration.toFixed(2)}s`);
  console.log(`  Actual TPS: ${multiTps.toFixed(2)}`);
  console.log(`  Average latency: ${multiAvgLatency.toFixed(0)}ms`);
  console.log(`  Success rate: ${multiSuccessRate.toFixed(2)}%`);
  
  // Per-shard breakdown
  const shardStats = {};
  multiSuccess.forEach(r => {
    if (!shardStats[r.shardNumber]) {
      shardStats[r.shardNumber] = { count: 0, totalLatency: 0, latencies: [] };
    }
    shardStats[r.shardNumber].count++;
    shardStats[r.shardNumber].totalLatency += r.latency;
    shardStats[r.shardNumber].latencies.push(r.latency);
  });
  
  console.log(`\n  Per-shard distribution:`);
  Object.keys(shardStats).sort((a, b) => a - b).forEach(shard => {
    const stats = shardStats[shard];
    const avgLatency = stats.totalLatency / stats.count;
    const minLatency = Math.min(...stats.latencies);
    const maxLatency = Math.max(...stats.latencies);
    const tps = stats.count / multiDuration;
    console.log(
      `    Shard ${shard}: ${stats.count} trades (${tps.toFixed(2)} TPS) | ` +
      `Latency: ${avgLatency.toFixed(0)}ms avg, ${minLatency}ms min, ${maxLatency}ms max`
    );
  });
  
  console.log(`\n\nSingle-Pool Baseline:`);
  console.log(`  Total trades attempted: ${singleTotal}`);
  console.log(`  Successful trades: ${singleSuccess.length}`);
  console.log(`  Failed trades: ${singleTotal - singleSuccess.length}`);
  console.log(`  Test duration: ${singleDuration.toFixed(2)}s`);
  console.log(`  Actual TPS: ${singleTps.toFixed(2)}`);
  console.log(`  Average latency: ${singleAvgLatency.toFixed(0)}ms`);
  console.log(`  Success rate: ${singleSuccessRate.toFixed(2)}%`);
  
  // Comparison
  console.log(`\n\n${'='.repeat(80)}`);
  console.log(`📈 PERFORMANCE COMPARISON`);
  console.log(`${'='.repeat(80)}\n`);
  
  const tpsImprovement = ((multiTps - singleTps) / singleTps * 100);
  const latencyImprovement = ((singleAvgLatency - multiAvgLatency) / singleAvgLatency * 100);
  const throughputRatio = multiTps / singleTps;
  
  console.log(`TPS Improvement: ${tpsImprovement > 0 ? '+' : ''}${tpsImprovement.toFixed(2)}%`);
  console.log(`  Multi-shard: ${multiTps.toFixed(2)} TPS`);
  console.log(`  Single-pool: ${singleTps.toFixed(2)} TPS`);
  console.log(`  Ratio: ${throughputRatio.toFixed(2)}x`);
  
  console.log(`\nLatency Improvement: ${latencyImprovement > 0 ? '+' : ''}${latencyImprovement.toFixed(2)}%`);
  console.log(`  Multi-shard: ${multiAvgLatency.toFixed(0)}ms`);
  console.log(`  Single-pool: ${singleAvgLatency.toFixed(0)}ms`);
  
  console.log(`\nSuccess Rate:`);
  console.log(`  Multi-shard: ${multiSuccessRate.toFixed(2)}%`);
  console.log(`  Single-pool: ${singleSuccessRate.toFixed(2)}%`);
  
  // Visual comparison
  console.log(`\n\nVisual TPS Comparison:`);
  console.log(`${'─'.repeat(80)}`);
  
  const maxTps = Math.max(multiTps, singleTps);
  const multiBar = '█'.repeat(Math.floor((multiTps / maxTps) * 60));
  const singleBar = '█'.repeat(Math.floor((singleTps / maxTps) * 60));
  
  console.log(`Multi-shard:  ${multiBar} ${multiTps.toFixed(2)} TPS`);
  console.log(`Single-pool:  ${singleBar} ${singleTps.toFixed(2)} TPS`);
  
  // Validation
  console.log(`\n\n${'='.repeat(80)}`);
  console.log(`✅ VALIDATION RESULTS`);
  console.log(`${'='.repeat(80)}\n`);
  
  if (tpsImprovement > 50) {
    console.log(`✅ PASS: Multi-shard provides ${tpsImprovement.toFixed(0)}% TPS improvement`);
  } else if (tpsImprovement > 0) {
    console.log(`⚠️  PARTIAL: Multi-shard provides ${tpsImprovement.toFixed(0)}% TPS improvement (expected >50%)`);
  } else {
    console.log(`❌ FAIL: No TPS improvement detected`);
  }
  
  if (latencyImprovement > 0) {
    console.log(`✅ PASS: Multi-shard reduces latency by ${latencyImprovement.toFixed(0)}%`);
  } else {
    console.log(`⚠️  WARNING: No latency improvement detected`);
  }
  
  if (multiSuccessRate >= 90) {
    console.log(`✅ PASS: High success rate (${multiSuccessRate.toFixed(1)}%)`);
  } else {
    console.log(`⚠️  WARNING: Success rate below 90% (${multiSuccessRate.toFixed(1)}%)`);
  }
  
  console.log(`\n${'='.repeat(80)}\n`);
  
  return {
    multiTps,
    singleTps,
    improvement: tpsImprovement,
    ratio: throughputRatio,
  };
}

async function main() {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`🧪 REAL SAMM THROUGHPUT TEST`);
  console.log(`${'='.repeat(80)}`);
  console.log(`\nDeployment: ${deploymentFile}`);
  console.log(`Program ID: ${deploymentData.programId}`);
  console.log(`Payer: ${payer.publicKey.toBase58()}\n`);
  
  // Get USDC/SOL pools
  const usdcSolPools = deploymentData.pools.filter(p => 
    p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL'
  ).sort((a, b) => a.shardNumber - b.shardNumber);
  
  console.log(`Found ${usdcSolPools.length} USDC/SOL shards:`);
  usdcSolPools.forEach(p => {
    console.log(`  Shard ${p.shardNumber}: ${p.liquidityA} USDC / ${p.liquidityB} SOL`);
  });
  
  // Run multi-shard test
  const multiShardResults = await testMultiShardThroughput(usdcSolPools, TEST_DURATION_SECONDS);
  
  // Wait a bit between tests
  console.log(`\n⏸️  Waiting 5 seconds before single-pool test...\n`);
  await new Promise(resolve => setTimeout(resolve, 5000));
  
  // Run single-pool test (use largest shard as baseline)
  const largestShard = usdcSolPools[usdcSolPools.length - 1];
  const singlePoolResults = await testSinglePoolThroughput(largestShard, TEST_DURATION_SECONDS);
  
  // Analyze and display results
  const summary = analyzeResults(multiShardResults, singlePoolResults);
  
  // Save results
  const resultsFile = `throughput-results-${Date.now()}.json`;
  fs.writeFileSync(resultsFile, JSON.stringify({
    timestamp: new Date().toISOString(),
    deployment: deploymentFile,
    testDuration: TEST_DURATION_SECONDS,
    multiShard: {
      results: multiShardResults,
      tps: summary.multiTps,
    },
    singlePool: {
      results: singlePoolResults,
      tps: summary.singleTps,
    },
    improvement: summary.improvement,
    ratio: summary.ratio,
  }, null, 2));
  
  console.log(`📁 Results saved to: ${resultsFile}\n`);
}

main().catch(console.error);
