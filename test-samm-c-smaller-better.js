#!/usr/bin/env node

/**
 * Test SAMM c-smaller-better Property
 * Validates that smaller shards provide better rates than larger shards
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
  mintTo,
} = require('@solana/spl-token');

const fs = require('fs');
const os = require('os');

const connection = new Connection('https://api.devnet.solana.com', 'confirmed');

const walletPath = `${os.homedir()}/.config/solana/id.json`;
const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
const payer = Keypair.fromSecretKey(new Uint8Array(secretKey));

const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761846043364.json', 'utf8')
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);

async function testSwapOnShard(pool, swapAmount) {
  // Get user accounts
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
  
  // Get pool reserves
  const poolTokenAAccount = await getAccount(connection, new PublicKey(pool.tokenAccountA));
  const poolTokenBAccount = await getAccount(connection, new PublicKey(pool.tokenAccountB));
  
  const reserveA = Number(poolTokenAAccount.amount);
  const reserveB = Number(poolTokenBAccount.amount);
  
  // Calculate expected output
  const expectedOutput = (reserveB * swapAmount) / (reserveA + swapAmount);
  const minimumOutput = BigInt(Math.floor(expectedOutput * 0.5));
  
  // Mint tokens if needed
  const sourceCheck = await getAccount(connection, userSourceAccount.address);
  if (Number(sourceCheck.amount) < swapAmount) {
    await mintTo(
      connection,
      payer,
      new PublicKey(pool.tokenA),
      userSourceAccount.address,
      payer,
      swapAmount
    );
  }
  
  // Get balances before
  const sourceBefore = await getAccount(connection, userSourceAccount.address);
  const destBefore = await getAccount(connection, userDestAccount.address);
  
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
  const signature = await sendAndConfirmTransaction(connection, transaction, [payer]);
  
  // Get balances after
  const sourceAfter = await getAccount(connection, userSourceAccount.address);
  const destAfter = await getAccount(connection, userDestAccount.address);
  
  const usdcSpent = Number(sourceBefore.amount - sourceAfter.amount);
  const solReceived = Number(destAfter.amount - destBefore.amount);
  
  return {
    shardSize: pool.liquidityA,
    reserveA: reserveA / 1e6,
    reserveB: reserveB / 1e9,
    usdcSpent: usdcSpent / 1e6,
    solReceived: solReceived / 1e9,
    rate: (usdcSpent / 1e6) / (solReceived / 1e9),
    signature,
  };
}

async function main() {
  console.log('🧪 Testing SAMM c-smaller-better Property');
  console.log('='.repeat(70));
  console.log('');
  
  // Get USDC/SOL pools
  const usdcSolPools = deploymentData.pools.filter(p => 
    p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL'
  ).sort((a, b) => parseInt(a.liquidityA) - parseInt(b.liquidityA));
  
  console.log(`Testing ${usdcSolPools.length} USDC/SOL shards with 50 USDC swaps`);
  console.log('');
  
  const swapAmount = 50_000_000; // 50 USDC
  const results = [];
  
  for (const pool of usdcSolPools) {
    console.log(`Testing Shard ${pool.shardNumber} (${pool.liquidityA} USDC)...`);
    const result = await testSwapOnShard(pool, swapAmount);
    results.push(result);
    console.log(`  ✅ ${result.usdcSpent.toFixed(2)} USDC → ${result.solReceived.toFixed(6)} SOL`);
    console.log(`     Rate: ${result.rate.toFixed(4)} USDC/SOL`);
    console.log('');
    
    // Wait between swaps
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  
  console.log('='.repeat(70));
  console.log('📊 RESULTS');
  console.log('='.repeat(70));
  console.log('');
  
  // Sort by shard size
  results.sort((a, b) => a.reserveA - b.reserveA);
  
  console.log('Shard Size → Rate (lower is better):');
  results.forEach((r, i) => {
    const marker = i === 0 ? '🏆' : '  ';
    console.log(`${marker} ${r.reserveA.toLocaleString().padStart(10)} USDC → ${r.rate.toFixed(4)} USDC/SOL`);
  });
  console.log('');
  
  // Calculate fee differences
  const smallestRate = results[0].rate;
  const largestRate = results[results.length - 1].rate;
  const improvement = ((largestRate - smallestRate) / largestRate * 100);
  
  console.log('c-smaller-better Analysis:');
  console.log(`  Smallest shard rate: ${smallestRate.toFixed(4)} USDC/SOL`);
  console.log(`  Largest shard rate:  ${largestRate.toFixed(4)} USDC/SOL`);
  console.log(`  Improvement: ${improvement.toFixed(2)}% better on smallest shard`);
  console.log('');
  
  // Verify property
  let propertyHolds = true;
  for (let i = 1; i < results.length; i++) {
    if (results[i].rate < results[i-1].rate) {
      propertyHolds = false;
      console.log(`  ❌ Property violated: Shard ${i+1} has better rate than shard ${i}`);
    }
  }
  
  if (propertyHolds) {
    console.log('  ✅ c-smaller-better property VALIDATED!');
    console.log('     Smaller shards consistently provide better rates');
  } else {
    console.log('  ⚠️  c-smaller-better property NOT holding');
  }
  console.log('');
  
  // Router recommendation
  console.log('Router Recommendation:');
  console.log(`  🎯 Always route to smallest shard (${results[0].reserveA.toLocaleString()} USDC)`);
  console.log(`     Saves ${improvement.toFixed(2)}% compared to largest shard`);
}

main().catch(console.error);
