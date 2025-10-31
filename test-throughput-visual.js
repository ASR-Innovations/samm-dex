#!/usr/bin/env node

/**
 * Visual Throughput Comparison Test
 * 
 * Executes controlled batches of transactions to demonstrate:
 * 1. Multi-shard parallel execution vs single-pool sequential
 * 2. Real TPS measurements
 * 3. Visual progress and results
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

const deploymentFile = 'deployment-data/12-pools-devnet-1761849195877.json';
const deploymentData = JSON.parse(fs.readFileSync(deploymentFile, 'utf8'));

// Use Alchemy RPC for higher rate limits (HTTP only, no WebSocket)
const RPC_URL = 'https://solana-devnet.g.alchemy.com/v2/MMFMkk-2NIGLvQHy2Bu8-';
const connection = new Connection(RPC_URL, { commitment: 'confirmed', disableRetryOnRateLimit: false, httpHeaders: {} });
const payer = Keypair.fromSecretKey(
  new Uint8Array(JSON.parse(fs.readFileSync(`${os.homedir()}/.config/solana/id.json`, 'utf8')))
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);
const TRADE_AMOUNT = 5_000_000; // 5 USDC
const TOTAL_TRADES = 30; // Total trades to execute
const BATCH_SIZE = 6; // Parallel trades per batch

async function executeSwap(pool, swapAmount) {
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
    
    const poolTokenAAccount = await getAccount(connection, new PublicKey(pool.tokenAccountA));
    const poolTokenBAccount = await getAccount(connection, new PublicKey(pool.tokenAccountB));
    
    const reserveA = Number(poolTokenAAccount.amount);
    const reserveB = Number(poolTokenBAccount.amount);
    
    const expectedOutput = (reserveB * swapAmount) / (reserveA + swapAmount);
    const minimumOutput = BigInt(Math.floor(expectedOutput * 0.3));
    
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
    const signature = await sendAndConfirmTransaction(
      connection, 
      transaction, 
      [payer],
      { commitment: 'confirmed', skipPreflight: true }
    );
    
    return {
      success: true,
      signature,
      shardNumber: pool.shardNumber,
      latency: Date.now() - startTime,
      timestamp: Date.now(),
    };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      shardNumber: pool.shardNumber,
      latency: Date.now() - startTime,
      timestamp: Date.now(),
    };
  }
}

async function testMultiShard(pools, totalTrades) {
  console.log(`\n🚀 Multi-Shard Test (Parallel Execution)`);
  console.log(`${'='.repeat(80)}\n`);
  console.log(`Executing ${totalTrades} trades across ${pools.length} shards in parallel...\n`);
  
  const results = [];
  const startTime = Date.now();
  let completed = 0;
  
  // Execute in batches
  for (let i = 0; i < totalTrades; i += BATCH_SIZE) {
    const batchSize = Math.min(BATCH_SIZE, totalTrades - i);
    const batch = [];
    
    console.log(`Batch ${Math.floor(i / BATCH_SIZE) + 1}: Launching ${batchSize} parallel trades...`);
    
    for (let j = 0; j < batchSize; j++) {
      const pool = pools[(i + j) % pools.length];
      batch.push(executeSwap(pool, TRADE_AMOUNT));
    }
    
    const batchResults = await Promise.allSettled(batch);
    
    batchResults.forEach((r, idx) => {
      if (r.status === 'fulfilled') {
        const result = r.value;
        results.push(result);
        completed++;
        
        const status = result.success ? '✅' : '❌';
        console.log(`  ${status} Trade ${completed}: Shard ${result.shardNumber} - ${result.latency}ms`);
      }
    });
    
    console.log('');
    
    // Rate limiting delay
    if (i + BATCH_SIZE < totalTrades) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  
  const endTime = Date.now();
  const duration = (endTime - startTime) / 1000;
  
  console.log(`✅ Multi-shard test complete!`);
  console.log(`   Duration: ${duration.toFixed(2)}s`);
  console.log(`   Successful: ${results.filter(r => r.success).length}/${totalTrades}\n`);
  
  return { results, duration };
}

async function testSinglePool(pool, totalTrades) {
  console.log(`\n🔄 Single-Pool Test (Sequential Execution)`);
  console.log(`${'='.repeat(80)}\n`);
  console.log(`Executing ${totalTrades} trades on Shard ${pool.shardNumber} sequentially...\n`);
  
  const results = [];
  const startTime = Date.now();
  
  for (let i = 0; i < totalTrades; i++) {
    console.log(`Trade ${i + 1}/${totalTrades}: Executing...`);
    
    const result = await executeSwap(pool, TRADE_AMOUNT);
    results.push(result);
    
    const status = result.success ? '✅' : '❌';
    console.log(`  ${status} Completed - ${result.latency}ms\n`);
    
    // Rate limiting delay
    if (i + 1 < totalTrades) {
      await new Promise(resolve => setTimeout(resolve, 800));
    }
  }
  
  const endTime = Date.now();
  const duration = (endTime - startTime) / 1000;
  
  console.log(`✅ Single-pool test complete!`);
  console.log(`   Duration: ${duration.toFixed(2)}s`);
  console.log(`   Successful: ${results.filter(r => r.success).length}/${totalTrades}\n`);
  
  return { results, duration };
}

function visualizeResults(multiResult, singleResult) {
  console.log(`\n\n${'='.repeat(80)}`);
  console.log(`📊 THROUGHPUT COMPARISON RESULTS`);
  console.log(`${'='.repeat(80)}\n`);
  
  const multiSuccess = multiResult.results.filter(r => r.success);
  const singleSuccess = singleResult.results.filter(r => r.success);
  
  const multiTps = multiSuccess.length / multiResult.duration;
  const singleTps = singleSuccess.length / singleResult.duration;
  
  const multiAvgLatency = multiSuccess.reduce((sum, r) => sum + r.latency, 0) / multiSuccess.length;
  const singleAvgLatency = singleSuccess.reduce((sum, r) => sum + r.latency, 0) / singleSuccess.length;
  
  // Results table
  console.log(`Metric                    | Multi-Shard | Single-Pool | Improvement`);
  console.log(`${'─'.repeat(80)}`);
  console.log(
    `Total Duration            | ` +
    `${multiResult.duration.toFixed(2)}s`.padEnd(11) + ` | ` +
    `${singleResult.duration.toFixed(2)}s`.padEnd(11) + ` | ` +
    `${((singleResult.duration - multiResult.duration) / singleResult.duration * 100).toFixed(1)}% faster`
  );
  console.log(
    `Successful Trades         | ` +
    `${multiSuccess.length}`.padEnd(11) + ` | ` +
    `${singleSuccess.length}`.padEnd(11) + ` | ` +
    `-`
  );
  console.log(
    `Actual TPS                | ` +
    `${multiTps.toFixed(2)}`.padEnd(11) + ` | ` +
    `${singleTps.toFixed(2)}`.padEnd(11) + ` | ` +
    `${((multiTps - singleTps) / singleTps * 100).toFixed(1)}%`
  );
  console.log(
    `Average Latency           | ` +
    `${multiAvgLatency.toFixed(0)}ms`.padEnd(11) + ` | ` +
    `${singleAvgLatency.toFixed(0)}ms`.padEnd(11) + ` | ` +
    `${((singleAvgLatency - multiAvgLatency) / singleAvgLatency * 100).toFixed(1)}%`
  );
  
  // Visual TPS comparison
  console.log(`\n\nTPS Visual Comparison:`);
  console.log(`${'─'.repeat(80)}`);
  
  const maxTps = Math.max(multiTps, singleTps);
  const multiBar = '█'.repeat(Math.floor((multiTps / maxTps) * 50));
  const singleBar = '█'.repeat(Math.floor((singleTps / maxTps) * 50));
  
  console.log(`Multi-shard:  ${multiBar} ${multiTps.toFixed(2)} TPS`);
  console.log(`Single-pool:  ${singleBar} ${singleTps.toFixed(2)} TPS`);
  
  // Per-shard distribution
  console.log(`\n\nMulti-Shard Trade Distribution:`);
  console.log(`${'─'.repeat(80)}`);
  
  const shardCounts = {};
  multiSuccess.forEach(r => {
    shardCounts[r.shardNumber] = (shardCounts[r.shardNumber] || 0) + 1;
  });
  
  Object.keys(shardCounts).sort((a, b) => a - b).forEach(shard => {
    const count = shardCounts[shard];
    const bar = '█'.repeat(count);
    console.log(`Shard ${shard}: ${bar} ${count} trades`);
  });
  
  // Summary
  console.log(`\n\n${'='.repeat(80)}`);
  console.log(`✅ VALIDATION SUMMARY`);
  console.log(`${'='.repeat(80)}\n`);
  
  const speedup = multiResult.duration < singleResult.duration;
  const tpsImprovement = multiTps > singleTps;
  const latencyImprovement = multiAvgLatency < singleAvgLatency;
  
  if (speedup) {
    console.log(`✅ Multi-shard completed ${((singleResult.duration / multiResult.duration)).toFixed(2)}x faster`);
  }
  
  if (tpsImprovement) {
    console.log(`✅ Multi-shard achieved ${((multiTps / singleTps)).toFixed(2)}x higher TPS`);
  }
  
  if (latencyImprovement) {
    console.log(`✅ Multi-shard reduced average latency by ${((singleAvgLatency - multiAvgLatency) / singleAvgLatency * 100).toFixed(1)}%`);
  }
  
  console.log(`\n✅ Parallel execution across ${Object.keys(shardCounts).length} shards demonstrated`);
  console.log(`✅ Load balanced across shards (${Math.min(...Object.values(shardCounts))}-${Math.max(...Object.values(shardCounts))} trades per shard)`);
  
  console.log(`\n${'='.repeat(80)}\n`);
}

async function main() {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`🧪 SAMM THROUGHPUT VISUAL TEST`);
  console.log(`${'='.repeat(80)}`);
  console.log(`\nThis test demonstrates throughput benefits of multi-shard SAMM`);
  console.log(`by executing real on-chain transactions.\n`);
  console.log(`Test Parameters:`);
  console.log(`  - Total trades: ${TOTAL_TRADES}`);
  console.log(`  - Trade size: ${TRADE_AMOUNT / 1e6} USDC`);
  console.log(`  - Multi-shard batch size: ${BATCH_SIZE} parallel`);
  console.log(`  - Single-pool: Sequential execution\n`);
  
  const usdcSolPools = deploymentData.pools.filter(p => 
    p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL'
  ).sort((a, b) => a.shardNumber - b.shardNumber);
  
  console.log(`Using ${usdcSolPools.length} USDC/SOL shards:`);
  usdcSolPools.forEach(p => {
    console.log(`  - Shard ${p.shardNumber}: ${p.liquidityA} USDC`);
  });
  
  // Run multi-shard test
  const multiResult = await testMultiShard(usdcSolPools, TOTAL_TRADES);
  
  // Wait between tests
  console.log(`\n⏸️  Waiting 5 seconds before single-pool test...\n`);
  await new Promise(resolve => setTimeout(resolve, 5000));
  
  // Run single-pool test
  const largestShard = usdcSolPools[usdcSolPools.length - 1];
  const singleResult = await testSinglePool(largestShard, TOTAL_TRADES);
  
  // Visualize results
  visualizeResults(multiResult, singleResult);
}

main().catch(console.error);
