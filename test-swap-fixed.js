/**
 * Test the FIXED swap calculation
 * This should work without slippage errors
 */

const { Connection, PublicKey, Keypair, Transaction, TransactionInstruction } = require('@solana/web3.js');
const { getAccount, getAssociatedTokenAddress } = require('@solana/spl-token');
const { struct, u8, u64 } = require('@solana/buffer-layout');
const fs = require('fs');

const PROGRAM_ID = new PublicKey('6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z');
const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const RPC_URL = 'https://api.devnet.solana.com';

// Load payer
const payerKeypair = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(fs.readFileSync('payer-keypair.json', 'utf8')))
);

// Load deployment data
const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761849195877.json', 'utf8')
);

/**
 * FIXED: Calculate swap output with correct formula
 */
function calculateSwapOutput(amountIn, reserveA, reserveB, slippageBps = 500) {
  const amountInBig = BigInt(amountIn);
  const reserveABig = BigInt(reserveA);
  const reserveBBig = BigInt(reserveB);

  // Step 1: Apply 0.3% trading fee
  const amountInWithFee = (amountInBig * 9970n) / 10000n;

  // Step 2: Constant product formula
  const expectedOutput = (reserveBBig * amountInWithFee) / (reserveABig + amountInWithFee);

  // Step 3: Apply slippage tolerance
  const slippageMultiplier = 10000n - BigInt(slippageBps);
  const minimumOutput = (expectedOutput * slippageMultiplier) / 10000n;

  return {
    expectedOutput: Number(expectedOutput),
    minimumOutput: Number(minimumOutput),
  };
}

/**
 * Create swap instruction
 */
function createSwapInstruction(
  poolAddress,
  poolAuthority,
  userTransferAuthority,
  sourceAccount,
  poolSourceAccount,
  poolDestAccount,
  destAccount,
  poolMint,
  feeAccount,
  amountIn,
  minimumAmountOut
) {
  const dataLayout = struct([
    u8('instruction'),
    u64('amountIn'),
    u64('minimumAmountOut'),
  ]);

  const data = Buffer.alloc(dataLayout.span);
  dataLayout.encode(
    {
      instruction: 1,
      amountIn: BigInt(amountIn),
      minimumAmountOut: BigInt(minimumAmountOut),
    },
    data
  );

  const keys = [
    { pubkey: new PublicKey(poolAddress), isSigner: false, isWritable: false },
    { pubkey: new PublicKey(poolAuthority), isSigner: false, isWritable: false },
    { pubkey: userTransferAuthority, isSigner: true, isWritable: false },
    { pubkey: new PublicKey(sourceAccount), isSigner: false, isWritable: true },
    { pubkey: new PublicKey(poolSourceAccount), isSigner: false, isWritable: true },
    { pubkey: new PublicKey(poolDestAccount), isSigner: false, isWritable: true },
    { pubkey: new PublicKey(destAccount), isSigner: false, isWritable: true },
    { pubkey: new PublicKey(poolMint), isSigner: false, isWritable: true },
    { pubkey: new PublicKey(feeAccount), isSigner: false, isWritable: true },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
  ];

  return new TransactionInstruction({
    keys,
    programId: PROGRAM_ID,
    data,
  });
}

async function testFixedSwap() {
  console.log('🧪 Testing FIXED Swap Calculation\n');

  const connection = new Connection(RPC_URL, 'confirmed');

  // Find USDC/USDT shard 4
  const pool = deploymentData.pools.find(p => 
    p.poolAddress === 'EyBaC9wCz8STE31iFW9EBVfcNi4rbZukvFKVkdAJbaS7'
  );

  console.log('📊 Pool Information:');
  console.log(`   Pool: ${pool.poolAddress}`);
  console.log(`   Pair: ${pool.tokenASymbol}/${pool.tokenBSymbol}`);
  console.log(`   Shard: ${pool.shardNumber}`);
  console.log('');

  // Get actual reserves from on-chain
  const tokenAAccount = await getAccount(connection, new PublicKey(pool.tokenAccountA));
  const tokenBAccount = await getAccount(connection, new PublicKey(pool.tokenAccountB));

  const reserveA = tokenAAccount.amount;
  const reserveB = tokenBAccount.amount;

  console.log('💰 Current Reserves:');
  console.log(`   Reserve A: ${Number(reserveA) / 1e6} USDC`);
  console.log(`   Reserve B: ${Number(reserveB) / 1e6} USDT`); // ✅ FIXED: Using 1e6, not 1e9
  console.log(`   Reserve A (raw): ${reserveA}`);
  console.log(`   Reserve B (raw): ${reserveB}`);
  console.log('');

  // Test swap: 10 USDC -> USDT (smaller amount for testing)
  const swapAmount = 10 * 1e6; // 10 USDC (6 decimals)

  console.log('💱 Swap Details:');
  console.log(`   Input: ${swapAmount / 1e6} USDC`);
  console.log(`   Input (raw): ${swapAmount}`);
  console.log('');

  // Calculate with FIXED formula
  const { expectedOutput, minimumOutput } = calculateSwapOutput(
    swapAmount,
    reserveA,
    reserveB,
    500 // 5% slippage
  );

  console.log('📈 Calculated Output (FIXED):');
  console.log(`   Expected: ${expectedOutput / 1e6} USDT`); // ✅ FIXED: Using 1e6
  console.log(`   Minimum: ${minimumOutput / 1e6} USDT`);
  console.log(`   Expected (raw): ${expectedOutput}`);
  console.log(`   Minimum (raw): ${minimumOutput}`);
  console.log('');

  // Verify calculation is correct
  if (minimumOutput > expectedOutput) {
    console.error('❌ ERROR: Minimum output > expected output!');
    console.error('   This will cause slippage error!');
    return;
  }

  console.log('✅ Calculation looks correct!');
  console.log(`   Minimum (${minimumOutput}) <= Expected (${expectedOutput})`);
  console.log('');

  // Get user token accounts
  const usdcMint = new PublicKey(pool.tokenA);
  const usdtMint = new PublicKey(pool.tokenB);

  const sourceAccount = await getAssociatedTokenAddress(
    usdcMint,
    payerKeypair.publicKey
  );

  const destAccount = await getAssociatedTokenAddress(
    usdtMint,
    payerKeypair.publicKey
  );

  console.log('👤 User Accounts:');
  console.log(`   Source (USDC): ${sourceAccount.toString()}`);
  console.log(`   Dest (USDT): ${destAccount.toString()}`);
  console.log('');

  // Check balances
  try {
    const sourceBalance = await getAccount(connection, sourceAccount);
    console.log(`   USDC Balance: ${Number(sourceBalance.amount) / 1e6}`);
  } catch (e) {
    console.log('   ⚠️  No USDC balance');
  }

  try {
    const destBalance = await getAccount(connection, destAccount);
    console.log(`   USDT Balance: ${Number(destBalance.amount) / 1e6}`);
  } catch (e) {
    console.log('   ⚠️  No USDT balance (will be created)');
  }
  console.log('');

  // Build transaction
  console.log('🔨 Building transaction...');
  
  const swapInstruction = createSwapInstruction(
    pool.poolAddress,
    pool.authority,
    payerKeypair.publicKey,
    sourceAccount,
    pool.tokenAccountA,
    pool.tokenAccountB,
    destAccount,
    pool.poolTokenMint,
    pool.feeAccount,
    swapAmount,
    minimumOutput // ✅ FIXED: Using correct minimum output
  );

  const transaction = new Transaction().add(swapInstruction);
  transaction.feePayer = payerKeypair.publicKey;
  transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;

  console.log('✅ Transaction built');
  console.log('');

  console.log('📝 Transaction Summary:');
  console.log(`   Swap: ${swapAmount / 1e6} USDC → ${expectedOutput / 1e6} USDT`);
  console.log(`   Minimum output: ${minimumOutput / 1e6} USDT`);
  console.log(`   Slippage tolerance: 5%`);
  console.log('');

  console.log('🚀 Ready to send transaction!');
  console.log('');
  console.log('To execute:');
  console.log('1. Make sure you have USDC in your wallet');
  console.log('2. Uncomment the sendTransaction code below');
  console.log('3. Run this script again');
  console.log('');

  // Uncomment to actually send the transaction
  /*
  console.log('📤 Sending transaction...');
  
  try {
    const signature = await connection.sendTransaction(transaction, [payerKeypair], {
      skipPreflight: false,
      preflightCommitment: 'confirmed',
    });

    console.log(`✅ Transaction sent: ${signature}`);
    console.log('⏳ Confirming...');

    await connection.confirmTransaction(signature, 'confirmed');

    console.log('✅ Swap completed successfully!');
    console.log(`   View: https://explorer.solana.com/tx/${signature}?cluster=devnet`);
  } catch (error) {
    console.error('❌ Transaction failed:', error.message);
    if (error.logs) {
      console.error('Logs:', error.logs);
    }
  }
  */
}

testFixedSwap().catch(console.error);
