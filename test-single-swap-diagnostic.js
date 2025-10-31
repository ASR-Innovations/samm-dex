#!/usr/bin/env node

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

async function testSingleSwap() {
  console.log('🔬 Single Swap Diagnostic');
  console.log('='.repeat(70));
  
  const pool = deploymentData.pools[0]; // First USDC/SOL pool
  
  console.log(`Pool: ${pool.poolAddress}`);
  console.log(`Reserves: ${pool.liquidityA} USDC / ${pool.liquidityB} SOL`);
  console.log(`Price: ${pool.liquidityA / pool.liquidityB} USDC/SOL`);
  console.log('');
  
  // Test with 1 USDC (small amount)
  const swapAmount = 1_000_000; // 1 USDC
  
  console.log(`Testing with ${swapAmount / 1e6} USDC`);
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
  
  console.log(`Actual pool reserves:`);
  console.log(`  Token A: ${reserveA / 1e6} USDC`);
  console.log(`  Token B: ${reserveB / 1e9} SOL`);
  console.log(`  Ratio: ${(reserveA / 1e6) / (reserveB / 1e9)} USDC/SOL`);
  console.log('');
  
  // Calculate expected output (standard AMM)
  const expectedOutput = (reserveB * swapAmount) / (reserveA + swapAmount);
  console.log(`Expected output (no fees): ${expectedOutput / 1e9} SOL`);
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
  console.log(`  User USDC: ${Number(sourceBefore.amount) / 1e6}`);
  console.log(`  User SOL: ${Number(destBefore.amount) / 1e9}`);
  console.log('');
  
  // Calculate minimum output (50% slippage)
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
  
  console.log(`Executing swap...`);
  const transaction = new Transaction().add(swapInstruction);
  const signature = await sendAndConfirmTransaction(connection, transaction, [payer]);
  
  console.log(`✅ Swap complete: ${signature}`);
  console.log('');
  
  // Get balances after
  const sourceAfter = await getAccount(connection, userSourceAccount.address);
  const destAfter = await getAccount(connection, userDestAccount.address);
  
  const usdcSpent = Number(sourceBefore.amount - sourceAfter.amount);
  const solReceived = Number(destAfter.amount - destBefore.amount);
  
  console.log(`After swap:`);
  console.log(`  User USDC: ${Number(sourceAfter.amount) / 1e6}`);
  console.log(`  User SOL: ${Number(destAfter.amount) / 1e9}`);
  console.log('');
  
  console.log(`Results:`);
  console.log(`  USDC spent: ${usdcSpent / 1e6}`);
  console.log(`  SOL received: ${solReceived / 1e9}`);
  console.log(`  Effective rate: ${(usdcSpent / 1e6) / (solReceived / 1e9)} USDC/SOL`);
  console.log(`  Expected rate: ${(reserveA / 1e6) / (reserveB / 1e9)} USDC/SOL`);
  console.log('');
  
  const impliedFee = expectedOutput - solReceived;
  const feePercent = (impliedFee / expectedOutput) * 100;
  
  console.log(`Fee analysis:`);
  console.log(`  Expected output (no fee): ${expectedOutput / 1e9} SOL`);
  console.log(`  Actual output: ${solReceived / 1e9} SOL`);
  console.log(`  Implied fee: ${impliedFee / 1e9} SOL (${feePercent.toFixed(2)}%)`);
}

testSingleSwap().catch(console.error);
