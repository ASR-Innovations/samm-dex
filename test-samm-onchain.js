#!/usr/bin/env node

/**
 * Test SAMM On-Chain Behavior
 * Tests actual swaps through the deployed SAMM program to validate fee structure
 */

const {
  Connection,
  PublicKey,
  Keypair,
  Transaction,
  sendAndConfirmTransaction,
} = require('@solana/web3.js');

const {
  TOKEN_PROGRAM_ID,
  createAccount,
  getAccount,
  mintTo,
} = require('@solana/spl-token');

const { TokenSwap } = require('@solana/spl-token-swap');
const fs = require('fs');
const os = require('os');

const connection = new Connection('https://api.devnet.solana.com', 'confirmed');

// Load wallet
const walletPath = `${os.homedir()}/.config/solana/id.json`;
const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
const payer = Keypair.fromSecretKey(new Uint8Array(secretKey));

// Load deployment
const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761839958617.json', 'utf8')
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);

console.log('🧪 SAMM On-Chain Test');
console.log('='.repeat(60));
console.log(`Program ID: ${SAMM_PROGRAM_ID.toBase58()}`);
console.log(`Payer: ${payer.publicKey.toBase58()}\n`);

async function testSwapOnShard(pool, tradeAmount, tradeName) {
  console.log(`\n📊 Testing ${tradeName} on ${pool.poolAddress.slice(0,8)}...`);
  console.log(`   Pool: ${pool.liquidityA} ${pool.tokenASymbol} / ${pool.liquidityB} ${pool.tokenBSymbol}`);
  
  try {
    // Load the token swap
    const tokenSwapAccount = new PublicKey(pool.poolAddress);
    const tokenSwap = await TokenSwap.loadTokenSwap(
      connection,
      tokenSwapAccount,
      SAMM_PROGRAM_ID,
      payer
    );
    
    // Get pool info
    const poolInfo = tokenSwap.tokenSwap;
    console.log(`   Fee: ${poolInfo.tradeFeeNumerator}/${poolInfo.tradeFeeDenominator}`);
    
    // Create user token accounts
    const tokenAMint = new PublicKey(pool.tokenA);
    const tokenBMint = new PublicKey(pool.tokenB);
    
    const userTokenAAccount = await createAccount(
      connection,
      payer,
      tokenAMint,
      payer.publicKey,
      Keypair.generate()
    );
    
    const userTokenBAccount = await createAccount(
      connection,
      payer,
      tokenBMint,
      payer.publicKey,
      Keypair.generate()
    );
    
    // Mint tokens to user
    const tokenADecimals = deploymentData.tokens.find(t => t.mint === pool.tokenA).decimals;
    const amountToMint = tradeAmount * (10 ** tokenADecimals);
    
    await mintTo(
      connection,
      payer,
      tokenAMint,
      userTokenAAccount,
      payer,
      amountToMint
    );
    
    console.log(`   Minted ${tradeAmount} ${pool.tokenASymbol} to user`);
    
    // Get balance before
    const balanceBefore = await getAccount(connection, userTokenBAccount);
    console.log(`   Balance before: ${balanceBefore.amount} ${pool.tokenBSymbol}`);
    
    // Perform swap
    const swapAmount = BigInt(amountToMint);
    const minimumAmountOut = BigInt(0); // No slippage protection for test
    
    await tokenSwap.swap(
      userTokenAAccount,
      tokenSwap.tokenAccountA,
      tokenSwap.tokenAccountB,
      userTokenBAccount,
      tokenSwap.poolToken,
      tokenSwap.feeAccount,
      null, // No host fee account
      swapAmount,
      minimumAmountOut
    );
    
    // Get balance after
    const balanceAfter = await getAccount(connection, userTokenBAccount);
    const outputAmount = balanceAfter.amount - balanceBefore.amount;
    
    const tokenBDecimals = deploymentData.tokens.find(t => t.mint === pool.tokenB).decimals;
    const outputTokens = Number(outputAmount) / (10 ** tokenBDecimals);
    
    console.log(`   ✅ Swap successful!`);
    console.log(`   Output: ${outputTokens.toFixed(6)} ${pool.tokenBSymbol}`);
    console.log(`   Effective price: ${(tradeAmount / outputTokens).toFixed(2)} ${pool.tokenASymbol}/${pool.tokenBSymbol}`);
    
    // Calculate price impact
    const reserveA = Number(pool.liquidityA) * (10 ** tokenADecimals);
    const reserveB = Number(pool.liquidityB) * (10 ** tokenBDecimals);
    const currentPrice = reserveB / reserveA;
    const newPrice = (reserveB - Number(outputAmount)) / (reserveA + amountToMint);
    const priceImpact = Math.abs(newPrice - currentPrice) / currentPrice;
    
    console.log(`   Price impact: ${(priceImpact * 100).toFixed(3)}%`);
    
    return {
      success: true,
      outputAmount: Number(outputAmount),
      outputTokens,
      priceImpact,
      shardSize: Number(pool.liquidityA)
    };
    
  } catch (error) {
    console.log(`   ❌ Swap failed: ${error.message}`);
    return {
      success: false,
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
    
    console.log('📊 Testing SAMM fees on different shard sizes\n');
    console.log('Available shards:');
    usdcSolPools.forEach((pool, i) => {
      console.log(`   ${i+1}. ${pool.poolAddress.slice(0,8)}... - ${parseInt(pool.liquidityA).toLocaleString()} USDC`);
    });
    
    // Test same trade size on different shards
    const tradeAmount = 100; // 100 USDC
    const results = [];
    
    for (const pool of usdcSolPools) {
      const result = await testSwapOnShard(pool, tradeAmount, `${tradeAmount} USDC`);
      if (result.success) {
        results.push(result);
      }
      
      // Small delay between swaps
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    
    // Analyze results
    if (results.length >= 2) {
      console.log('\n' + '='.repeat(60));
      console.log('📈 SAMM Analysis:\n');
      
      console.log('Results by shard size:');
      results.forEach(r => {
        console.log(`   ${r.shardSize.toLocaleString()} USDC shard → ${(r.priceImpact * 100).toFixed(3)}% impact`);
      });
      
      const smallestShard = results[0];
      const largestShard = results[results.length - 1];
      
      console.log('\nComparison:');
      console.log(`   Smallest (${smallestShard.shardSize.toLocaleString()} USDC): ${(smallestShard.priceImpact * 100).toFixed(3)}%`);
      console.log(`   Largest (${largestShard.shardSize.toLocaleString()} USDC): ${(largestShard.priceImpact * 100).toFixed(3)}%`);
      
      if (smallestShard.priceImpact < largestShard.priceImpact) {
        console.log('\n✅ SAMM VALIDATED: Smaller shards have lower price impact!');
      } else {
        console.log('\n⚠️  Standard AMM behavior: Larger shards have lower price impact');
        console.log('   (SAMM fees may not be active or need different parameters)');
      }
    }
    
    console.log('\n' + '='.repeat(60));
    
  } catch (error) {
    console.error('\n❌ Test failed:', error);
    process.exit(1);
  }
}

main();
