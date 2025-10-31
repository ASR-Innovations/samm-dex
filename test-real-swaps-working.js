#!/usr/bin/env node

/**
 * REAL Working SAMM Swaps
 * Uses deployment data directly to perform actual swaps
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
  createApproveInstruction,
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

console.log('🔥 REAL SAMM Swap Test (Working Version)');
console.log('='.repeat(70));
console.log(`Program: ${SAMM_PROGRAM_ID.toBase58()}`);
console.log(`Payer: ${payer.publicKey.toBase58()}\n`);

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Create swap instruction manually (matching the program's exact layout)
function createSwapInstruction(
  tokenSwap,
  authority,
  userTransferAuthority,
  userSource,
  poolSource,
  poolDestination,
  userDestination,
  poolMint,
  feeAccount,
  sourceMint,
  destinationMint,
  swapProgramId,
  tokenProgramId,
  amountIn,
  minimumAmountOut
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
    { pubkey: tokenProgramId, isSigner: false, isWritable: false }, // source token program
    { pubkey: tokenProgramId, isSigner: false, isWritable: false }, // destination token program
    { pubkey: tokenProgramId, isSigner: false, isWritable: false }, // pool token program
  ];

  // Swap instruction: instruction_id(1) + amount_in(8) + minimum_amount_out(8)
  const dataLayout = Buffer.alloc(17);
  dataLayout.writeUInt8(1, 0); // Swap instruction
  dataLayout.writeBigUInt64LE(amountIn, 1);
  dataLayout.writeBigUInt64LE(minimumAmountOut, 9);

  return new TransactionInstruction({
    keys,
    programId: swapProgramId,
    data: dataLayout,
  });
}

async function performSwap(pool, tradeAmount) {
  console.log(`\n${'='.repeat(70)}`);
  console.log(`📊 Pool: ${pool.poolAddress.slice(0,8)}...`);
  console.log(`   Size: ${parseInt(pool.liquidityA).toLocaleString()} ${pool.tokenASymbol} / ${parseInt(pool.liquidityB).toLocaleString()} ${pool.tokenBSymbol}`);
  
  try {
    const tokenAMint = new PublicKey(pool.tokenA);
    const tokenBMint = new PublicKey(pool.tokenB);
    
    // Get token info
    const tokenAInfo = deploymentData.tokens.find(t => t.mint === pool.tokenA);
    const tokenBInfo = deploymentData.tokens.find(t => t.mint === pool.tokenB);
    
    console.log(`\n   [1/6] Getting user accounts...`);
    
    // Get user token accounts
    const userTokenA = await getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      tokenAMint,
      payer.publicKey
    );
    
    const userTokenB = await getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      tokenBMint,
      payer.publicKey
    );
    
    console.log(`   ✅ User accounts ready`);
    
    // Check/mint tokens
    console.log(`\n   [2/6] Preparing tokens...`);
    const balanceBefore = await getAccount(connection, userTokenA.address);
    const amountNeeded = BigInt(tradeAmount * (10 ** tokenAInfo.decimals));
    
    if (balanceBefore.amount < amountNeeded) {
      await mintTo(connection, payer, tokenAMint, userTokenA.address, payer, amountNeeded);
      console.log(`   ✅ Minted ${tradeAmount} ${pool.tokenASymbol}`);
      await sleep(2000);
    } else {
      console.log(`   ✅ Sufficient balance`);
    }
    
    // Get pool reserves before
    console.log(`\n   [3/6] Reading pool state...`);
    const poolTokenAAccount = await getAccount(connection, new PublicKey(pool.tokenAccountA));
    const poolTokenBAccount = await getAccount(connection, new PublicKey(pool.tokenAccountB));
    
    const reserveABefore = Number(poolTokenAAccount.amount) / (10 ** tokenAInfo.decimals);
    const reserveBBefore = Number(poolTokenBAccount.amount) / (10 ** tokenBInfo.decimals);
    
    console.log(`   Reserves: ${reserveABefore.toLocaleString()} ${pool.tokenASymbol} / ${reserveBBefore.toLocaleString()} ${pool.tokenBSymbol}`);
    
    // Get user balance before swap
    const userBalanceBBefore = await getAccount(connection, userTokenB.address);
    
    // Create swap instruction
    console.log(`\n   [4/6] Building swap transaction...`);
    
    // Calculate expected output with SAMM fees (will be less than standard AMM)
    // For safety, set minimum to 50% of standard AMM output
    const standardOutput = (reserveBBefore * tradeAmount) / (reserveABefore + tradeAmount);
    const minimumOutput = BigInt(Math.floor(standardOutput * 0.5 * (10 ** tokenBInfo.decimals)));
    
    console.log(`   Minimum output: ${Number(minimumOutput) / (10 ** tokenBInfo.decimals)} ${pool.tokenBSymbol}`);
    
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
      minimumOutput
    );
    
    const transaction = new Transaction().add(swapInstruction);
    
    console.log(`   ✅ Transaction built`);
    
    // Send transaction
    console.log(`\n   [5/6] Executing swap...`);
    const signature = await sendAndConfirmTransaction(
      connection,
      transaction,
      [payer],
      {
        commitment: 'confirmed',
        skipPreflight: false,
      }
    );
    
    console.log(`   ✅ Swap executed!`);
    console.log(`   Signature: ${signature.slice(0, 16)}...`);
    
    // Wait and check results
    await sleep(3000);
    
    console.log(`\n   [6/6] Verifying results...`);
    const userBalanceBAfter = await getAccount(connection, userTokenB.address);
    const outputReceived = Number(userBalanceBAfter.amount - userBalanceBBefore.amount) / (10 ** tokenBInfo.decimals);
    
    console.log(`   Input: ${tradeAmount} ${pool.tokenASymbol}`);
    console.log(`   Output: ${outputReceived.toFixed(6)} ${pool.tokenBSymbol}`);
    console.log(`   Rate: ${(tradeAmount / outputReceived).toFixed(2)} ${pool.tokenASymbol}/${pool.tokenBSymbol}`);
    
    // Calculate price impact
    const currentPrice = reserveBBefore / reserveABefore;
    const executedPrice = tradeAmount / outputReceived;
    const priceImpact = Math.abs(executedPrice - currentPrice) / currentPrice;
    
    console.log(`   Impact: ${(priceImpact * 100).toFixed(3)}%`);
    
    console.log(`\n   ✅ SUCCESS`);
    
    return {
      success: true,
      poolAddress: pool.poolAddress,
      shardSize: parseInt(pool.liquidityA),
      inputAmount: tradeAmount,
      outputAmount: outputReceived,
      effectivePrice: tradeAmount / outputReceived,
      priceImpact,
      signature
    };
    
  } catch (error) {
    console.log(`\n   ❌ FAILED: ${error.message}`);
    return {
      success: false,
      poolAddress: pool.poolAddress,
      error: error.message
    };
  }
}

async function main() {
  try {
    // Get USDC/SOL pools
    const usdcSolPools = deploymentData.pools
      .filter(p => p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL')
      .sort((a, b) => parseInt(a.liquidityA) - parseInt(b.liquidityA));
    
    console.log(`Testing ${usdcSolPools.length} USDC/SOL pools with 100 USDC trades\n`);
    
    const results = [];
    
    // Test each pool
    for (let i = 0; i < usdcSolPools.length; i++) {
      console.log(`\n[${i + 1}/${usdcSolPools.length}] Testing shard ${i + 1}...`);
      
      const result = await performSwap(usdcSolPools[i], 100);
      results.push(result);
      
      // Wait between swaps
      if (i < usdcSolPools.length - 1) {
        console.log(`\n⏳ Waiting 5 seconds...`);
        await sleep(5000);
      }
    }
    
    // Final analysis
    console.log(`\n\n${'='.repeat(70)}`);
    console.log('📊 FINAL RESULTS');
    console.log('='.repeat(70));
    
    const successful = results.filter(r => r.success);
    console.log(`\nCompleted: ${successful.length}/${results.length} swaps\n`);
    
    if (successful.length >= 2) {
      console.log('Results by shard size:');
      successful.forEach(r => {
        console.log(`   ${r.shardSize.toLocaleString().padEnd(10)} USDC → ${r.outputAmount.toFixed(6)} SOL (${(r.priceImpact * 100).toFixed(3)}% impact)`);
      });
      
      const smallest = successful[0];
      const largest = successful[successful.length - 1];
      
      console.log(`\n${'='.repeat(70)}`);
      console.log('🎯 SAMM VALIDATION:\n');
      console.log(`Smallest shard (${smallest.shardSize.toLocaleString()} USDC):`);
      console.log(`   Output: ${smallest.outputAmount.toFixed(6)} SOL`);
      console.log(`   Impact: ${(smallest.priceImpact * 100).toFixed(3)}%`);
      
      console.log(`\nLargest shard (${largest.shardSize.toLocaleString()} USDC):`);
      console.log(`   Output: ${largest.outputAmount.toFixed(6)} SOL`);
      console.log(`   Impact: ${(largest.priceImpact * 100).toFixed(3)}%`);
      
      if (smallest.outputAmount > largest.outputAmount) {
        const improvement = ((smallest.outputAmount - largest.outputAmount) / largest.outputAmount * 100);
        console.log(`\n✅ SAMM CONFIRMED: Smaller shard gives ${improvement.toFixed(2)}% MORE output!`);
      } else {
        console.log(`\n⚠️  Standard AMM behavior`);
      }
    }
    
    console.log(`\n${'='.repeat(70)}\n`);
    
  } catch (error) {
    console.error('\n❌ Test failed:', error);
    process.exit(1);
  }
}

main();
