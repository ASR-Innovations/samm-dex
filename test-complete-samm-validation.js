const {
  Connection,
  PublicKey,
  Keypair,
  Transaction,
  sendAndConfirmTransaction,
} = require('@solana/web3.js');
const {
  TOKEN_PROGRAM_ID,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  transfer,
  getAccount,
} = require('@solana/spl-token');
const fs = require('fs');
const path = require('path');

// Load deployment data
const deploymentPath = path.join(__dirname, 'deployment-data/12-pools-devnet-1761849195877.json');
const deployment = JSON.parse(fs.readFileSync(deploymentPath, 'utf8'));

const connection = new Connection(deployment.rpcUrl, 'confirmed');

// Load payer keypair from default Solana config
const os = require('os');
const payerKeypair = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(fs.readFileSync(path.join(os.homedir(), '.config/solana/id.json'), 'utf8')))
);

console.log('🚀 SAMM Complete Validation Test');
console.log('================================\n');
console.log('Payer:', payerKeypair.publicKey.toBase58());
console.log('Program:', deployment.programId);
console.log('Network:', deployment.network);
console.log('\n');

async function sendTokensToUser() {
  console.log('💰 Step 1: Sending tokens to user...\n');
  
  const tokens = deployment.tokens;
  const amounts = {
    'USDC': 1000000 * 1e6,  // 1M USDC
    'SOL': 100000 * 1e9,    // 100K SOL
    'USDT': 1000000 * 1e6,  // 1M USDT
    'ETH': 10000 * 1e8,     // 10K ETH
  };

  for (const token of tokens) {
    try {
      const mintPubkey = new PublicKey(token.mint);
      
      // Get or create user's token account
      const userTokenAccount = await getOrCreateAssociatedTokenAccount(
        connection,
        payerKeypair,
        mintPubkey,
        payerKeypair.publicKey
      );

      // Mint tokens to user
      const amount = amounts[token.symbol];
      await mintTo(
        connection,
        payerKeypair,
        mintPubkey,
        userTokenAccount.address,
        payerKeypair,
        amount
      );

      const balance = await connection.getTokenAccountBalance(userTokenAccount.address);
      console.log(`✅ ${token.symbol}: ${balance.value.uiAmount} tokens`);
    } catch (error) {
      console.error(`❌ Error sending ${token.symbol}:`, error.message);
    }
  }
  
  console.log('\n');
}

async function testSwapInShard(pool, swapAmount, direction) {
  const {
    TransactionInstruction,
    getAccount,
  } = require('@solana/spl-token');
  
  try {
    const tokenAMint = new PublicKey(pool.tokenA);
    const tokenBMint = new PublicKey(pool.tokenB);
    
    // Get user token accounts
    const userTokenAAccount = await getOrCreateAssociatedTokenAccount(
      connection,
      payerKeypair,
      tokenAMint,
      payerKeypair.publicKey
    );
    
    const userTokenBAccount = await getOrCreateAssociatedTokenAccount(
      connection,
      payerKeypair,
      tokenBMint,
      payerKeypair.publicKey
    );

    // Get balances before
    const balanceABefore = await connection.getTokenAccountBalance(userTokenAAccount.address);
    const balanceBBefore = await connection.getTokenAccountBalance(userTokenBAccount.address);
    
    const poolBalanceABefore = await connection.getTokenAccountBalance(new PublicKey(pool.tokenAccountA));
    const poolBalanceBBefore = await connection.getTokenAccountBalance(new PublicKey(pool.tokenAccountB));

    console.log(`  Before swap:`);
    console.log(`    User ${pool.tokenASymbol}: ${balanceABefore.value.uiAmount}`);
    console.log(`    User ${pool.tokenBSymbol}: ${balanceBBefore.value.uiAmount}`);
    console.log(`    Pool ${pool.tokenASymbol}: ${poolBalanceABefore.value.uiAmount}`);
    console.log(`    Pool ${pool.tokenBSymbol}: ${poolBalanceBBefore.value.uiAmount}`);

    // Build swap instruction
    const minimumOutput = BigInt(0); // For testing, accept any output
    const swapInstruction = new TransactionInstruction({
      programId: new PublicKey(deployment.programId),
      keys: [
        { pubkey: new PublicKey(pool.poolAddress), isSigner: false, isWritable: false },
        { pubkey: new PublicKey(pool.authority), isSigner: false, isWritable: false },
        { pubkey: payerKeypair.publicKey, isSigner: true, isWritable: false },
        { pubkey: direction === 'AtoB' ? userTokenAAccount.address : userTokenBAccount.address, isSigner: false, isWritable: true },
        { pubkey: direction === 'AtoB' ? new PublicKey(pool.tokenAccountA) : new PublicKey(pool.tokenAccountB), isSigner: false, isWritable: true },
        { pubkey: direction === 'AtoB' ? new PublicKey(pool.tokenAccountB) : new PublicKey(pool.tokenAccountA), isSigner: false, isWritable: true },
        { pubkey: direction === 'AtoB' ? userTokenBAccount.address : userTokenAAccount.address, isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.poolTokenMint), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.feeAccount), isSigner: false, isWritable: true },
        { pubkey: direction === 'AtoB' ? tokenAMint : tokenBMint, isSigner: false, isWritable: false },
        { pubkey: direction === 'AtoB' ? tokenBMint : tokenAMint, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from([
        1, // Swap instruction
        ...new Uint8Array(new BigUint64Array([BigInt(swapAmount)]).buffer),
        ...new Uint8Array(new BigUint64Array([minimumOutput]).buffer),
      ]),
    });

    const transaction = new Transaction().add(swapInstruction);
    const signature = await sendAndConfirmTransaction(
      connection,
      transaction,
      [payerKeypair],
      { commitment: 'confirmed' }
    );

    // Get balances after
    const balanceAAfter = await connection.getTokenAccountBalance(userTokenAAccount.address);
    const balanceBAfter = await connection.getTokenAccountBalance(userTokenBAccount.address);
    
    const poolBalanceAAfter = await connection.getTokenAccountBalance(new PublicKey(pool.tokenAccountA));
    const poolBalanceBAfter = await connection.getTokenAccountBalance(new PublicKey(pool.tokenAccountB));

    console.log(`  After swap:`);
    console.log(`    User ${pool.tokenASymbol}: ${balanceAAfter.value.uiAmount}`);
    console.log(`    User ${pool.tokenBSymbol}: ${balanceBAfter.value.uiAmount}`);
    console.log(`    Pool ${pool.tokenASymbol}: ${poolBalanceAAfter.value.uiAmount}`);
    console.log(`    Pool ${pool.tokenBSymbol}: ${poolBalanceBAfter.value.uiAmount}`);

    // Calculate changes
    const userAChange = balanceAAfter.value.uiAmount - balanceABefore.value.uiAmount;
    const userBChange = balanceBAfter.value.uiAmount - balanceBBefore.value.uiAmount;
    const poolAChange = poolBalanceAAfter.value.uiAmount - poolBalanceABefore.value.uiAmount;
    const poolBChange = poolBalanceBAfter.value.uiAmount - poolBalanceBBefore.value.uiAmount;

    // Calculate effective fee
    const inputAmount = direction === 'AtoB' ? Math.abs(userAChange) : Math.abs(userBChange);
    const outputAmount = direction === 'AtoB' ? userBChange : userAChange;
    const poolInputChange = direction === 'AtoB' ? poolAChange : poolBChange;
    const feeAmount = poolInputChange - inputAmount;
    const feePercent = (feeAmount / inputAmount) * 100;

    console.log(`  Changes:`);
    console.log(`    User ${pool.tokenASymbol} change: ${userAChange > 0 ? '+' : ''}${userAChange}`);
    console.log(`    User ${pool.tokenBSymbol} change: ${userBChange > 0 ? '+' : ''}${userBChange}`);
    console.log(`    Pool ${pool.tokenASymbol} change: ${poolAChange > 0 ? '+' : ''}${poolAChange}`);
    console.log(`    Pool ${pool.tokenBSymbol} change: ${poolBChange > 0 ? '+' : ''}${poolBChange}`);
    console.log(`  Fee Analysis:`);
    console.log(`    Input amount: ${inputAmount.toFixed(6)}`);
    console.log(`    Fee collected: ${feeAmount.toFixed(6)}`);
    console.log(`    Effective fee: ${feePercent.toFixed(4)}%`);
    console.log(`  Transaction: ${signature}\n`);

    return {
      success: true,
      signature,
      feePercent,
      inputAmount,
      outputAmount,
      feeAmount,
    };
  } catch (error) {
    console.error(`  ❌ Swap failed:`, error.message);
    return {
      success: false,
      error: error.message,
    };
  }
}

async function testAllShards() {
  console.log('🧪 Step 2: Testing swaps across all shards...\n');
  
  // Group pools by pair
  const poolsByPair = {};
  for (const pool of deployment.pools) {
    const pair = `${pool.tokenASymbol}/${pool.tokenBSymbol}`;
    if (!poolsByPair[pair]) {
      poolsByPair[pair] = [];
    }
    poolsByPair[pair].push(pool);
  }

  const results = {};

  for (const [pair, pools] of Object.entries(poolsByPair)) {
    console.log(`\n📊 Testing ${pair} pools:\n`);
    results[pair] = [];

    // Sort pools by shard number
    pools.sort((a, b) => a.shardNumber - b.shardNumber);

    for (const pool of pools) {
      console.log(`  Shard ${pool.shardNumber} (${pool.poolAddress}):`);
      console.log(`    Liquidity: ${pool.liquidityA} ${pool.tokenASymbol} / ${pool.liquidityB} ${pool.tokenBSymbol}`);
      
      // Determine swap amount based on token
      let swapAmount;
      if (pool.tokenASymbol === 'USDC' || pool.tokenASymbol === 'USDT') {
        swapAmount = 1000 * 1e6; // 1000 USDC/USDT
      } else if (pool.tokenASymbol === 'ETH') {
        swapAmount = 1 * 1e8; // 1 ETH
      } else {
        swapAmount = 10 * 1e9; // 10 SOL
      }

      const result = await testSwapInShard(pool, swapAmount, 'AtoB');
      results[pair].push({
        shard: pool.shardNumber,
        ...result,
      });

      // Wait a bit between swaps
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  return results;
}

function analyzeFeeResults(results) {
  console.log('\n\n📈 SAMM Fee Analysis Summary');
  console.log('============================\n');

  for (const [pair, shardResults] of Object.entries(results)) {
    console.log(`${pair}:`);
    
    const successfulSwaps = shardResults.filter(r => r.success);
    
    if (successfulSwaps.length === 0) {
      console.log('  ❌ No successful swaps\n');
      continue;
    }

    // Sort by shard number
    successfulSwaps.sort((a, b) => a.shard - b.shard);

    console.log('  Shard | Fee %    | Input      | Output     | Fee Amount');
    console.log('  ------|----------|------------|------------|------------');
    
    for (const result of successfulSwaps) {
      console.log(
        `  ${result.shard}     | ${result.feePercent.toFixed(4)}% | ` +
        `${result.inputAmount.toFixed(2).padStart(10)} | ` +
        `${result.outputAmount.toFixed(2).padStart(10)} | ` +
        `${result.feeAmount.toFixed(6)}`
      );
    }

    // Check if fees decrease with shard size (c-smaller-better property)
    let cSmallerBetter = true;
    for (let i = 1; i < successfulSwaps.length; i++) {
      if (successfulSwaps[i].feePercent >= successfulSwaps[i - 1].feePercent) {
        cSmallerBetter = false;
        break;
      }
    }

    console.log(`\n  ✓ c-smaller-better property: ${cSmallerBetter ? '✅ PASS' : '❌ FAIL'}`);
    console.log(`  ✓ Fee range: ${Math.min(...successfulSwaps.map(r => r.feePercent)).toFixed(4)}% - ${Math.max(...successfulSwaps.map(r => r.feePercent)).toFixed(4)}%`);
    console.log('');
  }
}

async function main() {
  try {
    // Step 1: Send tokens to user
    await sendTokensToUser();

    // Step 2: Test swaps across all shards
    const results = await testAllShards();

    // Step 3: Analyze results
    analyzeFeeResults(results);

    console.log('\n✅ Complete SAMM validation finished!\n');
  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  }
}

main();
