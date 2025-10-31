#!/usr/bin/env node

/**
 * SAMM Throughput Simulation
 * 
 * Simulates concurrent trades across multiple shards to validate:
 * 1. Throughput improvement with sharding
 * 2. Parallel execution benefits
 * 3. Fee distribution across shards
 * 4. System scalability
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

const connection = new Connection(deploymentData.rpcUrl, 'confirmed');
const payer = Keypair.fromSecretKey(
  new Uint8Array(JSON.parse(fs.readFileSync(`${os.homedir()}/.config/solana/id.json`, 'utf8')))
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);

// Simulation parameters
const SIMULATION_DURATION_MS = 30000; // 30 seconds
const TRADES_PER_SECOND = 10; // Target TPS
const TRADE_AMOUNT = 10_000_000; // 10 USDC per trade

/**
 * Execute a single swap on a specific shard
 */
async function executeSwap(pool, swapAmount) {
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
    const minimumOutput = BigInt(Math.floor(expectedOutput * 0.5));
    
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
    const startTime = Date.now();
    const signature = await sendAndConfirmTransaction(connection, transaction, [payer], {
      commitment: 'confirmed',
      skipPreflight: true,
    });
    const endTime = Date.now();
    
    return {
      success: true,
      signature,
      latency: endTime - startTime,
      shardNumber: pool.shardNumber,
      timestamp: Date.now(),
    };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      shardNumber: pool.shardNumber,
      timestamp: Date.now(),
    };
  }
}

/**
 * Simulate trades across multiple shards in parallel
 */
async function simulateParallelTrades(pools, duration, tradesPerSecond) {
  console.log(`\n🚀 Starting parallel trade simulation...`);
  console.log(`   Duration: ${duration / 1000}s`);
  console.log(`   Target TPS: ${tradesPerSecond}`);
  console.log(`   Shards: ${pools.length}`);
  console.log(`   Trade size: ${TRADE_AMOUNT / 1e6} USDC\n`);
  
  const results = [];
  const startTime = Date.now();
  const endTime = startTime + duration;
  const intervalMs = 1000 / tradesPerSecond;
  
  let tradeCount = 0;
  let successCount = 0;
  let failureCount = 0;
  
  // Progress tracking
  const progressInterval = setInterval(() => {
    const elapsed = (Date.now() - startTime) / 1000;
    const currentTps = tradeCount / elapsed;
    process.stdout.write(
      `\r   Progress: ${elapsed.toFixed(1)}s | ` +
      `Trades: ${tradeCount} | ` +
      `Success: ${successCount} | ` +
      `Failed: ${failureCount} | ` +
      `TPS: ${currentTps.toFixed(2)}`
    );
  }, 1000);
  
  // Execute trades
  while (Date.now() < endTime) {
    const tradeStartTime = Date.now();
    
    // Select shard using round-robin (simulating router)
    const pool = pools[tradeCount % pools.length];
    
    // Execute trade (non-blocking)
    executeSwap(pool, TRADE_AMOUNT).then(result => {
      results.push(result);
      if (result.success) {
        successCount++;
      } else {
        failureCount++;
      }
    });
    
    tradeCount++;
    
    // Wait for next trade interval
    const elapsed = Date.now() - tradeStartTime;
    const waitTime = Math.max(0, intervalMs - elapsed);
    await new Promise(resolve => setTimeout(resolve, waitTime));
  }
  
  // Wait for all pending trades to complete
  console.log(`\n\n   Waiting for pending trades to complete...`);
  await new Promise(resolve => setTimeout(resolve, 5000));
  
  clearInterval(progressInterval);
  
  return results;
}

/**
 * Simulate single-pool (non-sharded) trades for comparison
 */
async function simulateSinglePool(pool, duration, tradesPerSecond) {
  console.log(`\n🔄 Starting single-pool simulation (baseline)...`);
  console.log(`   Duration: ${duration / 1000}s`);
  console.log(`   Target TPS: ${tradesPerSecond}`);
  console.log(`   Trade size: ${TRADE_AMOUNT / 1e6} USDC\n`);
  
  const results = [];
  const startTime = Date.now();
  const endTime = startTime + duration;
  const intervalMs = 1000 / tradesPerSecond;
  
  let tradeCount = 0;
  let successCount = 0;
  let failureCount = 0;
  
  const progressInterval = setInterval(() => {
    const elapsed = (Date.now() - startTime) / 1000;
    const currentTps = tradeCount / elapsed;
    process.stdout.write(
      `\r   Progress: ${elapsed.toFixed(1)}s | ` +
      `Trades: ${tradeCount} | ` +
      `Success: ${successCount} | ` +
      `Failed: ${failureCount} | ` +
      `TPS: ${currentTps.toFixed(2)}`
    );
  }, 1000);
  
  while (Date.now() < endTime) {
    const tradeStartTime = Date.now();
    
    executeSwap(pool, TRADE_AMOUNT).then(result => {
      results.push(result);
      if (result.success) {
        successCount++;
      } else {
        failureCount++;
      }
    });
    
    tradeCount++;
    
    const elapsed = Date.now() - tradeStartTime;
    const waitTime = Math.max(0, intervalMs - elapsed);
    await new Promise(resolve => setTimeout(resolve, waitTime));
  }
  
  console.log(`\n\n   Waiting for pending trades to complete...`);
  await new Promise(resolve => setTimeout(resolve, 5000));
  
  clearInterval(progressInterval);
  
  return results;
}

/**
 * Analyze simulation results
 */
function analyzeResults(multiShardResults, singlePoolResults) {
  console.log(`\n\n${'='.repeat(80)}`);
  console.log(`📊 THROUGHPUT SIMULATION RESULTS`);
  console.log(`${'='.repeat(80)}\n`);
  
  // Multi-shard analysis
  const multiSuccess = multiShardResults.filter(r => r.success);
  const multiDuration = (Math.max(...multiSuccess.map(r => r.timestamp)) - 
                         Math.min(...multiSuccess.map(r => r.timestamp))) / 1000;
  const multiTps = multiSuccess.length / multiDuration;
  const multiAvgLatency = multiSuccess.reduce((sum, r) => sum + r.latency, 0) / multiSuccess.length;
  
  // Single-pool analysis
  const singleSuccess = singlePoolResults.filter(r => r.success);
  const singleDuration = (Math.max(...singleSuccess.map(r => r.timestamp)) - 
                          Math.min(...singleSuccess.map(r => r.timestamp))) / 1000;
  const singleTps = singleSuccess.length / singleDuration;
  const singleAvgLatency = singleSuccess.reduce((sum, r) => sum + r.latency, 0) / singleSuccess.length;
  
  console.log(`Multi-Shard SAMM:`);
  console.log(`  Total trades: ${multiShardResults.length}`);
  console.log(`  Successful: ${multiSuccess.length}`);
  console.log(`  Failed: ${multiShardResults.length - multiSuccess.length}`);
  console.log(`  Actual TPS: ${multiTps.toFixed(2)}`);
  console.log(`  Avg latency: ${multiAvgLatency.toFixed(0)}ms`);
  console.log(`  Success rate: ${(multiSuccess.length / multiShardResults.length * 100).toFixed(2)}%`);
  
  // Per-shard breakdown
  const shardStats = {};
  multiSuccess.forEach(r => {
    if (!shardStats[r.shardNumber]) {
      shardStats[r.shardNumber] = { count: 0, totalLatency: 0 };
    }
    shardStats[r.shardNumber].count++;
    shardStats[r.shardNumber].totalLatency += r.latency;
  });
  
  console.log(`\n  Per-shard distribution:`);
  Object.keys(shardStats).sort().forEach(shard => {
    const stats = shardStats[shard];
    const avgLatency = stats.totalLatency / stats.count;
    console.log(`    Shard ${shard}: ${stats.count} trades, ${avgLatency.toFixed(0)}ms avg latency`);
  });
  
  console.log(`\nSingle-Pool Baseline:`);
  console.log(`  Total trades: ${singlePoolResults.length}`);
  console.log(`  Successful: ${singleSuccess.length}`);
  console.log(`  Failed: ${singlePoolResults.length - singleSuccess.length}`);
  console.log(`  Actual TPS: ${singleTps.toFixed(2)}`);
  console.log(`  Avg latency: ${singleAvgLatency.toFixed(0)}ms`);
  console.log(`  Success rate: ${(singleSuccess.length / singlePoolResults.length * 100).toFixed(2)}%`);
  
  console.log(`\n${'='.repeat(80)}`);
  console.log(`📈 PERFORMANCE COMPARISON`);
  console.log(`${'='.repeat(80)}\n`);
  
  const tpsImprovement = ((multiTps - singleTps) / singleTps * 100);
  const latencyImprovement = ((singleAvgLatency - multiAvgLatency) / singleAvgLatency * 100);
  
  console.log(`TPS Improvement: ${tpsImprovement > 0 ? '+' : ''}${tpsImprovement.toFixed(2)}%`);
  console.log(`  Multi-shard: ${multiTps.toFixed(2)} TPS`);
  console.log(`  Single-pool: ${singleTps.toFixed(2)} TPS`);
  
  console.log(`\nLatency Improvement: ${latencyImprovement > 0 ? '+' : ''}${latencyImprovement.toFixed(2)}%`);
  console.log(`  Multi-shard: ${multiAvgLatency.toFixed(0)}ms`);
  console.log(`  Single-pool: ${singleAvgLatency.toFixed(0)}ms`);
  
  console.log(`\nScalability Factor: ${(multiTps / singleTps).toFixed(2)}x`);
  
  if (tpsImprovement > 0) {
    console.log(`\n✅ VALIDATION: Sharding provides ${tpsImprovement.toFixed(2)}% throughput improvement`);
  } else {
    console.log(`\n⚠️  WARNING: No throughput improvement detected`);
  }
  
  console.log(`\n${'='.repeat(80)}\n`);
}

async function main() {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`🧪 SAMM THROUGHPUT SIMULATION`);
  console.log(`${'='.repeat(80)}`);
  console.log(`\nDeployment: ${deploymentFile}`);
  console.log(`Program ID: ${deploymentData.programId}`);
  console.log(`Payer: ${payer.publicKey.toBase58()}`);
  
  // Get USDC/SOL pools
  const usdcSolPools = deploymentData.pools.filter(p => 
    p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL'
  ).sort((a, b) => a.shardNumber - b.shardNumber);
  
  console.log(`\nFound ${usdcSolPools.length} USDC/SOL shards`);
  usdcSolPools.forEach(p => {
    console.log(`  Shard ${p.shardNumber}: ${p.liquidityA} USDC / ${p.liquidityB} SOL`);
  });
  
  // Run simulations
  const multiShardResults = await simulateParallelTrades(
    usdcSolPools,
    SIMULATION_DURATION_MS,
    TRADES_PER_SECOND
  );
  
  // Use largest shard as single-pool baseline
  const largestShard = usdcSolPools[usdcSolPools.length - 1];
  const singlePoolResults = await simulateSinglePool(
    largestShard,
    SIMULATION_DURATION_MS,
    TRADES_PER_SECOND
  );
  
  // Analyze and compare results
  analyzeResults(multiShardResults, singlePoolResults);
}

main().catch(console.error);
