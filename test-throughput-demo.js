#!/usr/bin/env node

/**
 * SAMM Throughput Demonstration
 * 
 * Demonstrates throughput benefits with controlled, reliable execution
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

const connection = new Connection(deploymentData.rpcUrl, 'confirmed');
const payer = Keypair.fromSecretKey(
  new Uint8Array(JSON.parse(fs.readFileSync(`${os.homedir()}/.config/solana/id.json`, 'utf8')))
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);
const TRADE_AMOUNT = 5_000_000; // 5 USDC
const TRADES_PER_TEST = 12; // 12 trades total

async function executeSwap(pool, swapAmount, tradeNum) {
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
      { commitment: 'confirmed', skipPreflight: true, maxRetries: 3 }
    );
    
    return {
      success: true,
      signature: signature.slice(0, 8) + '...',
      shardNumber: pool.shardNumber,
      latency: Date.now() - startTime,
      tradeNum,
    };
  } catch (error) {
    return {
      success: false,
      error: error.message.slice(0, 50),
      shardNumber: pool.shardNumber,
      latency: Date.now() - startTime,
      tradeNum,
    };
  }
}

async function testMultiShard(pools) {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`🚀 MULTI-SHARD TEST (Parallel Execution)`);
  console.log(`${'='.repeat(80)}\n`);
  
  const startTime = Date.now();
  const trades = [];
  
  // Launch 3 batches of 4 parallel trades
  for (let batch = 0; batch < 3; batch++) {
    console.log(`\n📦 Batch ${batch + 1}/3: Launching 4 parallel trades...`);
    
    const batchTrades = [];
    for (let i = 0; i < 4; i++) {
      const tradeNum = batch * 4 + i + 1;
      const pool = pools[tradeNum % pools.length];
      console.log(`   ⚡ Trade ${tradeNum} → Shard ${pool.shardNumber}`);
      batchTrades.push(executeSwap(pool, TRADE_AMOUNT, tradeNum));
    }
    
    console.log(`   ⏳ Waiting for batch to complete...`);
    const results = await Promise.all(batchTrades);
    
    results.forEach(r => {
      const status = r.success ? '✅' : '❌';
      console.log(`   ${status} Trade ${r.tradeNum}: ${r.latency}ms (Shard ${r.shardNumber})`);
      trades.push(r);
    });
    
    if (batch < 2) {
      console.log(`\n   💤 Cooling down for 3 seconds...`);
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
  
  const endTime = Date.now();
  const duration = (endTime - startTime) / 1000;
  const successful = trades.filter(t => t.success).length;
  
  console.log(`\n${'─'.repeat(80)}`);
  console.log(`✅ Multi-shard test complete!`);
  console.log(`   Duration: ${duration.toFixed(2)}s`);
  console.log(`   Successful: ${successful}/${TRADES_PER_TEST}`);
  console.log(`   TPS: ${(successful / duration).toFixed(2)}`);
  
  return { trades, duration, successful };
}

async function testSinglePool(pool) {
  console.log(`\n\n${'='.repeat(80)}`);
  console.log(`🔄 SINGLE-POOL TEST (Sequential Execution)`);
  console.log(`${'='.repeat(80)}\n`);
  console.log(`Using Shard ${pool.shardNumber} (${pool.liquidityA} USDC)\n`);
  
  const startTime = Date.now();
  const trades = [];
  
  for (let i = 0; i < TRADES_PER_TEST; i++) {
    console.log(`Trade ${i + 1}/${TRADES_PER_TEST}: Executing on Shard ${pool.shardNumber}...`);
    
    const result = await executeSwap(pool, TRADE_AMOUNT, i + 1);
    trades.push(result);
    
    const status = result.success ? '✅' : '❌';
    console.log(`  ${status} Completed in ${result.latency}ms\n`);
    
    if (i < TRADES_PER_TEST - 1) {
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
  
  const endTime = Date.now();
  const duration = (endTime - startTime) / 1000;
  const successful = trades.filter(t => t.success).length;
  
  console.log(`${'─'.repeat(80)}`);
  console.log(`✅ Single-pool test complete!`);
  console.log(`   Duration: ${duration.toFixed(2)}s`);
  console.log(`   Successful: ${successful}/${TRADES_PER_TEST}`);
  console.log(`   TPS: ${(successful / duration).toFixed(2)}`);
  
  return { trades, duration, successful };
}

function displayResults(multiResult, singleResult) {
  console.log(`\n\n${'='.repeat(80)}`);
  console.log(`📊 THROUGHPUT COMPARISON`);
  console.log(`${'='.repeat(80)}\n`);
  
  const multiTps = multiResult.successful / multiResult.duration;
  const singleTps = singleResult.successful / singleResult.duration;
  const speedup = singleResult.duration / multiResult.duration;
  const tpsImprovement = ((multiTps - singleTps) / singleTps * 100);
  
  // Summary table
  console.log(`Metric                | Multi-Shard    | Single-Pool    | Improvement`);
  console.log(`${'─'.repeat(80)}`);
  console.log(
    `Total Duration        | ` +
    `${multiResult.duration.toFixed(2)}s`.padEnd(14) + ` | ` +
    `${singleResult.duration.toFixed(2)}s`.padEnd(14) + ` | ` +
    `${speedup.toFixed(2)}x faster`
  );
  console.log(
    `Successful Trades     | ` +
    `${multiResult.successful}/${TRADES_PER_TEST}`.padEnd(14) + ` | ` +
    `${singleResult.successful}/${TRADES_PER_TEST}`.padEnd(14) + ` | ` +
    `-`
  );
  console.log(
    `Actual TPS            | ` +
    `${multiTps.toFixed(2)}`.padEnd(14) + ` | ` +
    `${singleTps.toFixed(2)}`.padEnd(14) + ` | ` +
    `+${tpsImprovement.toFixed(1)}%`
  );
  
  // Visual comparison
  console.log(`\n\nVisual TPS Comparison:`);
  console.log(`${'─'.repeat(80)}`);
  
  const maxTps = Math.max(multiTps, singleTps);
  const multiBar = '█'.repeat(Math.floor((multiTps / maxTps) * 40));
  const singleBar = '█'.repeat(Math.floor((singleTps / maxTps) * 40));
  
  console.log(`Multi-shard:  ${multiBar} ${multiTps.toFixed(2)} TPS`);
  console.log(`Single-pool:  ${singleBar} ${singleTps.toFixed(2)} TPS`);
  
  // Shard distribution
  console.log(`\n\nMulti-Shard Load Distribution:`);
  console.log(`${'─'.repeat(80)}`);
  
  const shardCounts = {};
  multiResult.trades.filter(t => t.success).forEach(t => {
    shardCounts[t.shardNumber] = (shardCounts[t.shardNumber] || 0) + 1;
  });
  
  Object.keys(shardCounts).sort((a, b) => a - b).forEach(shard => {
    const count = shardCounts[shard];
    const bar = '█'.repeat(count * 3);
    const pct = (count / multiResult.successful * 100).toFixed(1);
    console.log(`Shard ${shard}: ${bar} ${count} trades (${pct}%)`);
  });
  
  // Key findings
  console.log(`\n\n${'='.repeat(80)}`);
  console.log(`✅ KEY FINDINGS`);
  console.log(`${'='.repeat(80)}\n`);
  
  console.log(`1. ⚡ Multi-shard completed ${speedup.toFixed(2)}x faster than single-pool`);
  console.log(`   - Multi-shard: ${multiResult.duration.toFixed(2)}s`);
  console.log(`   - Single-pool: ${singleResult.duration.toFixed(2)}s\n`);
  
  console.log(`2. 📈 Multi-shard achieved ${tpsImprovement.toFixed(1)}% higher TPS`);
  console.log(`   - Multi-shard: ${multiTps.toFixed(2)} TPS`);
  console.log(`   - Single-pool: ${singleTps.toFixed(2)} TPS\n`);
  
  console.log(`3. 🔀 Load balanced across ${Object.keys(shardCounts).length} shards`);
  console.log(`   - Trades per shard: ${Math.min(...Object.values(shardCounts))}-${Math.max(...Object.values(shardCounts))}\n`);
  
  console.log(`4. ✅ Parallel execution demonstrated`);
  console.log(`   - 3 batches of 4 parallel trades`);
  console.log(`   - vs. 12 sequential trades\n`);
  
  console.log(`${'='.repeat(80)}\n`);
}

async function main() {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`🧪 SAMM THROUGHPUT DEMONSTRATION`);
  console.log(`${'='.repeat(80)}\n`);
  console.log(`This test demonstrates real throughput benefits of multi-shard SAMM`);
  console.log(`by executing actual on-chain transactions.\n`);
  console.log(`Test Configuration:`);
  console.log(`  - Total trades: ${TRADES_PER_TEST} per test`);
  console.log(`  - Trade size: ${TRADE_AMOUNT / 1e6} USDC`);
  console.log(`  - Multi-shard: 3 batches × 4 parallel trades`);
  console.log(`  - Single-pool: 12 sequential trades`);
  console.log(`  - Network: Solana Devnet\n`);
  
  const usdcSolPools = deploymentData.pools.filter(p => 
    p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL'
  ).sort((a, b) => a.shardNumber - b.shardNumber);
  
  console.log(`Available shards:`);
  usdcSolPools.forEach(p => {
    console.log(`  - Shard ${p.shardNumber}: ${p.liquidityA} USDC / ${p.liquidityB} SOL`);
  });
  
  // Run multi-shard test
  const multiResult = await testMultiShard(usdcSolPools);
  
  // Wait between tests
  console.log(`\n\n⏸️  Waiting 10 seconds before single-pool test...\n`);
  await new Promise(resolve => setTimeout(resolve, 10000));
  
  // Run single-pool test
  const largestShard = usdcSolPools[usdcSolPools.length - 1];
  const singleResult = await testSinglePool(largestShard);
  
  // Display comparison
  displayResults(multiResult, singleResult);
}

main().catch(err => {
  console.error('\n❌ Error:', err.message);
  process.exit(1);
});
