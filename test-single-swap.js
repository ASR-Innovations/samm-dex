#!/usr/bin/env node

/**
 * Test a single swap with detailed logging
 */

const {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} = require('@solana/web3.js');

const {
  TOKEN_PROGRAM_ID,
  getOrCreateAssociatedTokenAccount,
  getAccount,
  mintTo,
} = require('@solana/spl-token');

const fs = require('fs');
const os = require('os');
const { Buffer } = require('buffer');

const connection = new Connection('https://api.devnet.solana.com', 'confirmed');

// Load wallet
const walletPath = `${os.homedir()}/.config/solana/id.json`;
const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
const payer = require('@solana/web3.js').Keypair.fromSecretKey(new Uint8Array(secretKey));

// Load deployment
const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761839958617.json', 'utf8')
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);

// Get first USDC/SOL pool
const pool = deploymentData.pools.find(p => p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL');

console.log('🔍 Single Swap Test with Detailed Logging');
console.log('='.repeat(70));
console.log(`Pool: ${pool.poolAddress}`);
console.log(`Size: ${pool.liquidityA} USDC / ${pool.liquidityB} SOL\n`);

function createSwapInstruction(
  tokenSwap, authority, userTransferAuthority, userSource, poolSource,
  poolDestination, userDestination, poolMint, feeAccount, sourceMint,
  destinationMint, swapProgramId, tokenProgramId, amountIn, minimumAmountOut
) {
  const keys = [
    { pubkey: tokenSwap, isSigner: false, isWritable: false },
    { pubkey: authority, isSigner: false, isWritable: false },
    { pubkey: userTransferAuthority, isSigner: true, isWritable: false },
    { pubkey: userSource, isSigner: false, isWritable: true },
    { pubkey: poolSource, isSigner: false, isWritable: true },
    { pubkey: poolDestination, isSigner: false, isWritable: true },
    { pubkey: userDestination, isSigner: false, isWritable: true },
    { pubkey: poolMint, isSigner: false, isWritable: true },
    { pubkey: feeAccount, isSigner: false, isWritable: true },
    { pubkey: sourceMint, isSigner: false, isWritable: false },
    { pubkey: destinationMint, isSigner: false, isWritable: false },
    { pubkey: tokenProgramId, isSigner: false, isWritable: false },
    { pubkey: tokenProgramId, isSigner: false, isWritable: false },
    { pubkey: tokenProgramId, isSigner: false, isWritable: false },
  ];

  const dataLayout = Buffer.alloc(17);
  dataLayout.writeUInt8(1, 0);
  dataLayout.writeBigUInt64LE(amountIn, 1);
  dataLayout.writeBigUInt64LE(minimumAmountOut, 9);

  return new TransactionInstruction({
    keys,
    programId: swapProgramId,
    data: dataLayout,
  });
}

async function main() {
  try {
    const tokenAMint = new PublicKey(pool.tokenA);
    const tokenBMint = new PublicKey(pool.tokenB);
    const tokenAInfo = deploymentData.tokens.find(t => t.mint === pool.tokenA);
    const tokenBInfo = deploymentData.tokens.find(t => t.mint === pool.tokenB);
    
    // Get user accounts
    console.log('Step 1: Getting user token accounts...');
    const userTokenA = await getOrCreateAssociatedTokenAccount(connection, payer, tokenAMint, payer.publicKey);
    const userTokenB = await getOrCreateAssociatedTokenAccount(connection, payer, tokenBMint, payer.publicKey);
    
    console.log(`  User USDC: ${userTokenA.address.toBase58()}`);
    console.log(`  User SOL: ${userTokenB.address.toBase58()}\n`);
    
    // Check balances BEFORE
    console.log('Step 2: Checking balances BEFORE swap...');
    const userABefore = await getAccount(connection, userTokenA.address);
    const userBBefore = await getAccount(connection, userTokenB.address);
    const poolABefore = await getAccount(connection, new PublicKey(pool.tokenAccountA));
    const poolBBefore = await getAccount(connection, new PublicKey(pool.tokenAccountB));
    
    console.log(`  User USDC: ${Number(userABefore.amount) / 1e6}`);
    console.log(`  User SOL: ${Number(userBBefore.amount) / 1e9}`);
    console.log(`  Pool USDC: ${Number(poolABefore.amount) / 1e6}`);
    console.log(`  Pool SOL: ${Number(poolBBefore.amount) / 1e9}\n`);
    
    // Mint if needed
    const tradeAmount = 10; // 10 USDC
    const amountNeeded = BigInt(tradeAmount * 1e6);
    
    if (userABefore.amount < amountNeeded) {
      console.log(`Step 3: Minting ${tradeAmount} USDC...`);
      await mintTo(connection, payer, tokenAMint, userTokenA.address, payer, amountNeeded);
      console.log('  ✅ Minted\n');
      await new Promise(r => setTimeout(r, 2000));
    } else {
      console.log(`Step 3: Sufficient balance (${Number(userABefore.amount) / 1e6} USDC)\n`);
    }
    
    // Execute swap
    console.log(`Step 4: Executing swap of ${tradeAmount} USDC...`);
    
    const swapInstruction = createSwapInstruction(
      new PublicKey(pool.poolAddress),
      new PublicKey(pool.authority),
      payer.publicKey,
      userTokenA.address,
      new PublicKey(pool.tokenAccountA),
      new PublicKey(pool.tokenAccountB),
      userTokenB.address,
      new PublicKey(pool.poolTokenMint),
      new PublicKey(pool.feeAccount),
      tokenAMint,
      tokenBMint,
      SAMM_PROGRAM_ID,
      TOKEN_PROGRAM_ID,
      amountNeeded,
      BigInt(0)
    );
    
    const transaction = new Transaction().add(swapInstruction);
    const signature = await sendAndConfirmTransaction(connection, transaction, [payer], { commitment: 'confirmed' });
    
    console.log(`  ✅ Swap executed: ${signature}\n`);
    
    // Wait for confirmation
    await new Promise(r => setTimeout(r, 3000));
    
    // Check balances AFTER
    console.log('Step 5: Checking balances AFTER swap...');
    const userAAfter = await getAccount(connection, userTokenA.address);
    const userBAfter = await getAccount(connection, userTokenB.address);
    const poolAAfter = await getAccount(connection, new PublicKey(pool.tokenAccountA));
    const poolBAfter = await getAccount(connection, new PublicKey(pool.tokenAccountB));
    
    console.log(`  User USDC: ${Number(userAAfter.amount) / 1e6}`);
    console.log(`  User SOL: ${Number(userBAfter.amount) / 1e9}`);
    console.log(`  Pool USDC: ${Number(poolAAfter.amount) / 1e6}`);
    console.log(`  Pool SOL: ${Number(poolBAfter.amount) / 1e9}\n`);
    
    // Calculate changes
    console.log('Step 6: Calculating changes...');
    const userAChange = Number(userABefore.amount - userAAfter.amount) / 1e6;
    const userBChange = Number(userBAfter.amount - userBBefore.amount) / 1e9;
    const poolAChange = Number(poolAAfter.amount - poolABefore.amount) / 1e6;
    const poolBChange = Number(poolBBefore.amount - poolBAfter.amount) / 1e9;
    
    console.log(`  User spent: ${userAChange} USDC`);
    console.log(`  User received: ${userBChange} SOL`);
    console.log(`  Pool gained: ${poolAChange} USDC`);
    console.log(`  Pool gave: ${poolBChange} SOL`);
    console.log(`  Effective rate: ${(userAChange / userBChange).toFixed(2)} USDC/SOL\n`);
    
    console.log('='.repeat(70));
    
    if (userBChange > 0) {
      console.log(`✅ Swap successful! Got ${userBChange.toFixed(6)} SOL for ${userAChange} USDC`);
    } else {
      console.log('⚠️  No SOL received!');
    }
    
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error(error);
  }
}

main();
