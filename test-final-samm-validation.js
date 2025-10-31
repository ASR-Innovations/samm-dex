#!/usr/bin/env node

/**
 * Final SAMM Validation Test
 * Tests fees and output on fresh pools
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
  fs.readFileSync('deployment-data/12-pools-devnet-1761849195877.json', 'utf8')
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);

async function testSwap(pool, swapAmount, testName) {
  console.log(`\n${'='.repeat(70)}`);
  console.log(`${testName}`);
  console.log(`${'='.repeat(70)}`);
  console.log(`Pool: ${pool.poolAddress}`);
  console.log(`Shard ${pool.shardNumber}: ${pool.liquidityA} ${pool.tokenASymbol} / ${pool.liquidityB} ${pool.tokenBSymbol}`);
  console.log('');
  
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
  
  console.log(`Pool Reserves (on-chain):`);
  console.log(`  Token A: ${(reserveA / 1e6).toLocaleString()} USDC`);
  console.log(`  Token B: ${(reserveB / 1e9).toLocaleString()} SOL`);
  console.log(`  Price: ${((reserveA / 1e6) / (reserveB / 1e9)).toFixed(2)} USDC/SOL`);
  console.log('');
  
  // Calculate expected output (no fees)
  const expectedOutput = (reserveB * swapAmount) / (reserveA + swapAmount);
  const minimumOutput = BigInt(Math.floor(expectedOutput * 0.3)); // 70% slippage tolerance
  
  console.log(`Trade: ${swapAmount / 1e6} USDC`);
  console.log(`Expected output (no fees): ${(expectedOutput / 1e9).toFixed(6)} SOL`);
  console.log('');
  
  // Mint tokens if needed
  const sourceCheck = await getAccount(connection, userSourceAccount.address);
  if (Number(sourceCheck.amount) < swapAmount) {
    console.log(`Minting ${swapAmount / 1e6} USDC...`);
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
  
  console.log(`Before swap:`);
  console.log(`  User USDC: ${(Number(sourceBefore.amount) / 1e6).toFixed(2)}`);
  console.log(`  User SOL: ${(Number(destBefore.amount) / 1e9).toFixed(6)}`);
  console.log('');
  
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
  
  console.log(`Executing swap...`);
  const transaction = new Transaction().add(swapInstruction);
  const signature = await sendAndConfirmTransaction(connection, transaction, [payer]);
  
  console.log(`✅ Swap successful!`);
  console.log(`   Tx: ${signature}`);
  console.log('');
  
  // Get balances after
  const sourceAfter = await getAccount(connection, userSourceAccount.address);
  const destAfter = await getAccount(connection, userDestAccount.address);
  
  const usdcSpent = Number(sourceBefore.amount - sourceAfter.amount);
  const solReceived = Number(destAfter.amount - destBefore.amount);
  
  console.log(`After swap:`);
  console.log(`  User USDC: ${(Number(sourceAfter.amount) / 1e6).toFixed(2)}`);
  console.log(`  User SOL: ${(Number(destAfter.amount) / 1e9).toFixed(6)}`);
  console.log('');
  
  console.log(`${'='.repeat(70)}`);
  console.log(`📊 RESULTS`);
  console.log(`${'='.repeat(70)}`);
  console.log(`  USDC spent: ${(usdcSpent / 1e6).toFixed(6)}`);
  console.log(`  SOL received: ${(solReceived / 1e9).toFixed(6)}`);
  console.log(`  Effective rate: ${((usdcSpent / 1e6) / (solReceived / 1e9)).toFixed(4)} USDC/SOL`);
  console.log(`  Pool rate: ${((reserveA / 1e6) / (reserveB / 1e9)).toFixed(4)} USDC/SOL`);
  console.log('');
  
  // Calculate fee
  const impliedFee = expectedOutput - solReceived;
  const feePercent = (impliedFee / expectedOutput) * 100;
  
  console.log(`Fee Analysis:`);
  console.log(`  Expected (no fee): ${(expectedOutput / 1e9).toFixed(6)} SOL`);
  console.log(`  Actual output: ${(solReceived / 1e9).toFixed(6)} SOL`);
  console.log(`  Fee: ${(impliedFee / 1e9).toFixed(6)} SOL (${feePercent.toFixed(2)}%)`);
  console.log('');
  
  if (feePercent < 2) {
    console.log(`  ✅ SAMM fees working correctly (~1% range)`);
  } else {
    console.log(`  ⚠️  Fees higher than expected`);
  }
}

async function main() {
  console.log('🎯 Final SAMM Validation Test');
  console.log('');
  
  // Get first USDC/SOL pool
  const pool = deploymentData.pools.find(p => 
    p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL' && p.shardNumber === 1
  );
  
  // Test with 50 USDC
  await testSwap(pool, 50_000_000, 'Test: 50 USDC Swap on Smallest Shard');
}

main().catch(console.error);
