#!/usr/bin/env node

/**
 * REAL SAMM Swap Test
 * Performs actual on-chain swaps to verify SAMM fees work in practice
 */

const {
  Connection,
  PublicKey,
  Transaction,
  sendAndConfirmTransaction,
} = require('@solana/web3.js');

const {
  TOKEN_PROGRAM_ID,
  getOrCreateAssociatedTokenAccount,
  getAccount,
  mintTo,
} = require('@solana/spl-token');

const { TokenSwap, TOKEN_SWAP_PROGRAM_ID } = require('@solana/spl-token-swap');
const fs = require('fs');
const os = require('os');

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

console.log('🔥 REAL SAMM Swap Test');
console.log('='.repeat(70));
console.log(`Program: ${SAMM_PROGRAM_ID.toBase58()}`);
console.log(`Payer: ${payer.publicKey.toBase58()}`);
console.log('');

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function performRealSwap(pool, tradeAmount) {
  console.log(`\n${'='.repeat(70)}`);
  console.log(`📊 Testing ${pool.poolAddress.slice(0,8)}...`);
  console.log(`   Pool: ${parseInt(pool.liquidityA).toLocaleString()} ${pool.tokenASymbol} / ${parseInt(pool.liquidityB).toLocaleString()} ${pool.tokenBSymbol}`);
  
  try {
    const tokenAMint = new PublicKey(pool.tokenA);
    const tokenBMint = new PublicKey(pool.tokenB);
    const poolAddress = new PublicKey(pool.poolAddress);
    
    // Get token decimals
    const tokenAInfo = deploymentData.tokens.find(t => t.mint === pool.tokenA);
    const tokenBInfo = deploymentData.tokens.find(t => t.mint === pool.tokenB);
    
    console.log(`\n   Step 1: Getting user token accounts...`);
    
    // Get or create user token accounts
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
    
    console.log(`   ✅ Token A account: ${userTokenA.address.toBase58()}`);
    console.log(`   ✅ Token B account: ${userTokenB.address.toBase58()}`);
    
    // Check balance before
    const balanceABefore = await getAccount(connection, userTokenA.address);
    const balanceBBefore = await getAccount(connection, userTokenB.address);
    
    console.log(`\n   Step 2: Checking balances...`);
    console.log(`   ${pool.tokenASymbol} balance: ${Number(balanceABefore.amount) / (10 ** tokenAInfo.decimals)}`);
    console.log(`   ${pool.tokenBSymbol} balance: ${Number(balanceBBefore.amount) / (10 ** tokenBInfo.decimals)}`);
    
    // Mint tokens if needed
    const amountNeeded = BigInt(tradeAmount * (10 ** tokenAInfo.decimals));
    if (balanceABefore.amount < amountNeeded) {
      console.log(`\n   Step 3: Minting ${tradeAmount} ${pool.tokenASymbol}...`);
      await mintTo(
        connection,
        payer,
        tokenAMint,
        userTokenA.address,
        payer,
        amountNeeded
      );
      console.log(`   ✅ Minted successfully`);
      await sleep(2000); // Wait for confirmation
    } else {
      console.log(`\n   Step 3: Sufficient balance, skipping mint`);
    }
    
    // Load pool accounts
    console.log(`\n   Step 4: Loading pool data...`);
    const poolAccountInfo = await connection.getAccountInfo(poolAddress);
    if (!poolAccountInfo) {
      throw new Error('Pool account not found');
    }
    
    // Parse pool data to get token accounts
    const poolData = poolAccountInfo.data;
    
    // Token swap state offsets (from spl-token-swap layout)
    const tokenAccountAOffset = 33; // After version(1) + isInitialized(1) + nonce(1) + tokenProgramId(32)
    const tokenAccountBOffset = 65; // tokenAccountA(32) + tokenAccountB starts
    const poolTokenMintOffset = 97;
    const feeAccountOffset = 129;
    
    const tokenAccountA = new PublicKey(poolData.slice(tokenAccountAOffset, tokenAccountAOffset + 32));
    const tokenAccountB = new PublicKey(poolData.slice(tokenAccountBOffset, tokenAccountBOffset + 32));
    const poolTokenMint = new PublicKey(poolData.slice(poolTokenMintOffset, poolTokenMintOffset + 32));
    const feeAccount = new PublicKey(poolData.slice(feeAccountOffset, feeAccountOffset + 32));
    
    console.log(`   ✅ Pool token A: ${tokenAccountA.toBase58()}`);
    console.log(`   ✅ Pool token B: ${tokenAccountB.toBase58()}`);
    console.log(`   ✅ Fee account: ${feeAccount.toBase58()}`);
    
    // Get pool reserves
    const poolTokenAAccount = await getAccount(connection, tokenAccountA);
    const poolTokenBAccount = await getAccount(connection, tokenAccountB);
    
    const reserveA = Number(poolTokenAAccount.amount) / (10 ** tokenAInfo.decimals);
    const reserveB = Number(poolTokenBAccount.amount) / (10 ** tokenBInfo.decimals);
    
    console.log(`   Pool reserves: ${reserveA.toLocaleString()} ${pool.tokenASymbol} / ${reserveB.toLocaleString()} ${pool.tokenBSymbol}`);
    
    // Perform swap
    console.log(`\n   Step 5: Executing swap of ${tradeAmount} ${pool.tokenASymbol}...`);
    
    const swapInstruction = TokenSwap.swapInstruction(
      poolAddress,
      new PublicKey('11111111111111111111111111111111'), // authority (will be derived)
      payer.publicKey,
      userTokenA.address,
      tokenAccountA,
      tokenAccountB,
      userTokenB.address,
      poolTokenMint,
      feeAccount,
      null, // host fee account
      SAMM_PROGRAM_ID,
      TOKEN_PROGRAM_ID,
      amountNeeded,
      BigInt(0) // minimum amount out (no slippage protection for test)
    );
    
    const transaction = new Transaction().add(swapInstruction);
    
    console.log(`   Sending transaction...`);
    const signature = await sendAndConfirmTransaction(
      connection,
      transaction,
      [payer],
      {
        commitment: 'confirmed',
        skipPreflight: false
      }
    );
    
    console.log(`   ✅ Swap successful!`);
    console.log(`   Signature: ${signature}`);
    
    // Wait for confirmation
    await sleep(3000);
    
    // Check balances after
    console.log(`\n   Step 6: Checking results...`);
    const balanceAAfter = await getAccount(connection, userTokenA.address);
    const balanceBAfter = await getAccount(connection, userTokenB.address);
    
    const inputUsed = Number(balanceABefore.amount - balanceAAfter.amount) / (10 ** tokenAInfo.decimals);
    const outputReceived = Number(balanceBAfter.amount - balanceBBefore.amount) / (10 ** tokenBInfo.decimals);
    
    console.log(`   ${pool.tokenASymbol} used: ${inputUsed.toFixed(6)}`);
    console.log(`   ${pool.tokenBSymbol} received: ${outputReceived.toFixed(6)}`);
    console.log(`   Effective price: ${(inputUsed / outputReceived).toFixed(2)} ${pool.tokenASymbol}/${pool.tokenBSymbol}`);
    
    // Calculate price impact
    const currentPrice = reserveB / reserveA;
    const executedPrice = inputUsed / outputReceived;
    const priceImpact = Math.abs(executedPrice - currentPrice) / currentPrice;
    
    console.log(`   Price impact: ${(priceImpact * 100).toFixed(3)}%`);
    
    return {
      success: true,
      poolAddress: pool.poolAddress,
      shardSize: parseInt(pool.liquidityA),
      inputUsed,
      outputReceived,
      effectivePrice: inputUsed / outputReceived,
      priceImpact,
      signature
    };
    
  } catch (error) {
    console.log(`   ❌ Swap failed: ${error.message}`);
    console.error(error);
    return {
      success: false,
      poolAddress: pool.poolAddress,
      error: error.message
    };
  }
}

async function main() {
  try {
    console.log('Starting REAL on-chain swap tests...\n');
    
    // Get USDC/SOL pools sorted by size
    const usdcSolPools = deploymentData.pools
      .filter(p => p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL')
      .sort((a, b) => parseInt(a.liquidityA) - parseInt(b.liquidityA));
    
    console.log(`Found ${usdcSolPools.length} USDC/SOL pools\n`);
    
    const tradeAmount = 100; // 100 USDC per swap
    const results = [];
    
    // Test each pool with real swaps
    for (let i = 0; i < usdcSolPools.length; i++) {
      const pool = usdcSolPools[i];
      
      console.log(`\n[${i + 1}/${usdcSolPools.length}] Testing pool ${i + 1}...`);
      
      const result = await performRealSwap(pool, tradeAmount);
      results.push(result);
      
      if (result.success) {
        console.log(`\n   ✅ Test ${i + 1} completed successfully`);
      } else {
        console.log(`\n   ❌ Test ${i + 1} failed`);
      }
      
      // Wait between swaps
      if (i < usdcSolPools.length - 1) {
        console.log(`\n   ⏳ Waiting 5 seconds before next swap...`);
        await sleep(5000);
      }
    }
    
    // Analyze results
    console.log(`\n\n${'='.repeat(70)}`);
    console.log('📊 FINAL RESULTS');
    console.log('='.repeat(70));
    
    const successfulSwaps = results.filter(r => r.success);
    
    console.log(`\nSuccessful swaps: ${successfulSwaps.length}/${results.length}\n`);
    
    if (successfulSwaps.length >= 2) {
      console.log('Results by shard size:');
      successfulSwaps.forEach(r => {
        console.log(`   ${r.shardSize.toLocaleString().padEnd(10)} USDC → ${r.outputReceived.toFixed(6)} SOL (${(r.priceImpact * 100).toFixed(3)}% impact)`);
      });
      
      const smallest = successfulSwaps[0];
      const largest = successfulSwaps[successfulSwaps.length - 1];
      
      console.log(`\n${'='.repeat(70)}`);
      console.log('SAMM Validation:');
      console.log(`   Smallest shard (${smallest.shardSize.toLocaleString()} USDC): ${smallest.outputReceived.toFixed(6)} SOL`);
      console.log(`   Largest shard (${largest.shardSize.toLocaleString()} USDC): ${largest.outputReceived.toFixed(6)} SOL`);
      
      if (smallest.outputReceived > largest.outputReceived) {
        const improvement = ((smallest.outputReceived - largest.outputReceived) / largest.outputReceived * 100);
        console.log(`\n   ✅ SAMM WORKING: Smaller shard gives ${improvement.toFixed(2)}% MORE output!`);
      } else {
        console.log(`\n   ⚠️  Standard AMM behavior observed`);
      }
    }
    
    console.log(`\n${'='.repeat(70)}\n`);
    
  } catch (error) {
    console.error('\n❌ Test suite failed:', error);
    console.error(error.stack);
    process.exit(1);
  }
}

main();
