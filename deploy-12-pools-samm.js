#!/usr/bin/env node

/**
 * Deploy 12 SAMM Pools with correct SAMM fee structure
 * Uses the newly deployed program with bounded-ratio polynomial fees
 */

const {
  Connection,
  PublicKey,
  Keypair,
  LAMPORTS_PER_SOL,
} = require('@solana/web3.js');

const {
  TOKEN_PROGRAM_ID,
  createMint,
  createAccount,
  mintTo,
} = require('@solana/spl-token');

const {
  TokenSwap,
  CurveType,
} = require('@solana/spl-token-swap');

const fs = require('fs');
const os = require('os');

// Read the new SAMM program ID
const SAMM_PROGRAM_ID = new PublicKey(fs.readFileSync('.samm-program-id', 'utf8').trim());

console.log('🚀 Deploying 12 SAMM Pools');
console.log('='.repeat(60));
console.log(`Program ID: ${SAMM_PROGRAM_ID.toBase58()}`);
console.log('');

const connection = new Connection('https://api.devnet.solana.com', 'confirmed');

// Load payer
const walletPath = `${os.homedir()}/.config/solana/id.json`;
const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
const payer = Keypair.fromSecretKey(new Uint8Array(secretKey));

console.log(`Payer: ${payer.publicKey.toBase58()}`);

// Pool configurations (same as before)
const POOL_CONFIGS = [
  // USDC/SOL - 4 shards with different sizes
  { pair: 'USDC/SOL', liquidityA: 50000, liquidityB: 500, shard: 1 },
  { pair: 'USDC/SOL', liquidityA: 100000, liquidityB: 1000, shard: 2 },
  { pair: 'USDC/SOL', liquidityA: 200000, liquidityB: 2000, shard: 3 },
  { pair: 'USDC/SOL', liquidityA: 400000, liquidityB: 4000, shard: 4 },
  
  // USDC/USDT - 4 shards
  { pair: 'USDC/USDT', liquidityA: 50000, liquidityB: 50000, shard: 1 },
  { pair: 'USDC/USDT', liquidityA: 100000, liquidityB: 100000, shard: 2 },
  { pair: 'USDC/USDT', liquidityA: 200000, liquidityB: 200000, shard: 3 },
  { pair: 'USDC/USDT', liquidityA: 400000, liquidityB: 400000, shard: 4 },
  
  // USDC/ETH - 4 shards
  { pair: 'USDC/ETH', liquidityA: 50000, liquidityB: 25, shard: 1 },
  { pair: 'USDC/ETH', liquidityA: 100000, liquidityB: 50, shard: 2 },
  { pair: 'USDC/ETH', liquidityA: 200000, liquidityB: 100, shard: 3 },
  { pair: 'USDC/ETH', liquidityA: 400000, liquidityB: 200, shard: 4 },
];

async function createTokens() {
  console.log('\n🪙 Creating test tokens...\n');
  
  const tokens = {};
  
  // USDC (6 decimals)
  tokens.USDC = {
    mint: await createMint(connection, payer, payer.publicKey, null, 6),
    decimals: 6,
    symbol: 'USDC',
    name: 'USD Coin'
  };
  console.log(`✅ USDC: ${tokens.USDC.mint.toBase58()}`);
  
  // SOL (9 decimals)
  tokens.SOL = {
    mint: await createMint(connection, payer, payer.publicKey, null, 9),
    decimals: 9,
    symbol: 'SOL',
    name: 'Wrapped SOL'
  };
  console.log(`✅ SOL: ${tokens.SOL.mint.toBase58()}`);
  
  // USDT (6 decimals)
  tokens.USDT = {
    mint: await createMint(connection, payer, payer.publicKey, null, 6),
    decimals: 6,
    symbol: 'USDT',
    name: 'Tether USD'
  };
  console.log(`✅ USDT: ${tokens.USDT.mint.toBase58()}`);
  
  // ETH (8 decimals)
  tokens.ETH = {
    mint: await createMint(connection, payer, payer.publicKey, null, 8),
    decimals: 8,
    symbol: 'ETH',
    name: 'Wrapped Ethereum'
  };
  console.log(`✅ ETH: ${tokens.ETH.mint.toBase58()}`);
  
  return tokens;
}

async function deployPool(config, tokens) {
  const [symbolA, symbolB] = config.pair.split('/');
  const tokenA = tokens[symbolA];
  const tokenB = tokens[symbolB];
  
  console.log(`\n📦 Deploying ${config.pair} Shard ${config.shard}...`);
  console.log(`   Liquidity: ${config.liquidityA} ${symbolA} / ${config.liquidityB} ${symbolB}`);
  
  try {
    // Create token swap
    const tokenSwapAccount = Keypair.generate();
    const [authority] = await PublicKey.findProgramAddress(
      [tokenSwapAccount.publicKey.toBuffer()],
      SAMM_PROGRAM_ID
    );
    
    // Create pool token mint
    const poolTokenMint = await createMint(
      connection,
      payer,
      authority,
      null,
      6
    );
    
    // Create token accounts with keypairs (required for PDA owners)
    const tokenAccountAKeypair = Keypair.generate();
    const tokenAccountBKeypair = Keypair.generate();
    const feeAccountKeypair = Keypair.generate();
    
    const tokenAccountA = await createAccount(
      connection,
      payer,
      tokenA.mint,
      authority,
      tokenAccountAKeypair
    );
    
    const tokenAccountB = await createAccount(
      connection,
      payer,
      tokenB.mint,
      authority,
      tokenAccountBKeypair
    );
    
    const feeAccount = await createAccount(
      connection,
      payer,
      poolTokenMint,
      payer.publicKey,
      feeAccountKeypair
    );
    
    // Mint liquidity (use regular numbers, not BigInt for mintTo)
    const amountA = config.liquidityA * (10 ** tokenA.decimals);
    const amountB = config.liquidityB * (10 ** tokenB.decimals);
    
    console.log(`   Minting ${amountA} tokens A...`);
    await mintTo(connection, payer, tokenA.mint, tokenAccountA, payer, amountA);
    
    console.log(`   Minting ${amountB} tokens B...`);
    await mintTo(connection, payer, tokenB.mint, tokenAccountB, payer, amountB);
    
    console.log(`   Creating token swap...`);
    // Create token swap
    await TokenSwap.createTokenSwap(
      connection,
      payer,
      tokenSwapAccount,
      authority,
      tokenAccountA,
      tokenAccountB,
      poolTokenMint,
      tokenA.mint,
      tokenB.mint,
      feeAccount,
      null, // destinationAccount
      TOKEN_PROGRAM_ID,
      SAMM_PROGRAM_ID,
      25, // tradeFeeNumerator (0.25%)
      10000, // tradeFeeDenominator
      0, // ownerTradeFeeNumerator
      0, // ownerTradeFeeDenominator
      0, // ownerWithdrawFeeNumerator
      0, // ownerWithdrawFeeDenominator
      0, // hostFeeNumerator
      0, // hostFeeDenominator
      CurveType.ConstantProduct
    );
    
    console.log(`✅ Pool deployed: ${tokenSwapAccount.publicKey.toBase58()}`);
    
    return {
      poolAddress: tokenSwapAccount.publicKey.toBase58(),
      tokenA: tokenA.mint.toBase58(),
      tokenB: tokenB.mint.toBase58(),
      tokenASymbol: symbolA,
      tokenBSymbol: symbolB,
      liquidityA: config.liquidityA.toString(),
      liquidityB: config.liquidityB.toString(),
      shardNumber: config.shard,
      authority: authority.toBase58(),
      poolTokenMint: poolTokenMint.toBase58(),
      feeAccount: feeAccount.toBase58(),
      tokenAccountA: tokenAccountA.toBase58(),
      tokenAccountB: tokenAccountB.toBase58(),
      deployedAt: new Date().toISOString()
    };
    
  } catch (error) {
    console.error(`❌ Failed to deploy ${config.pair} Shard ${config.shard}:`, error.message);
    throw error;
  }
}

async function main() {
  try {
    // Check balance
    const balance = await connection.getBalance(payer.publicKey);
    console.log(`\nBalance: ${balance / LAMPORTS_PER_SOL} SOL`);
    
    if (balance < 5 * LAMPORTS_PER_SOL) {
      throw new Error('Insufficient balance. Need at least 5 SOL');
    }
    
    // Create tokens
    const tokens = await createTokens();
    
    // Deploy all pools
    console.log('\n📦 Deploying 12 pools...\n');
    const deployedPools = [];
    
    for (const config of POOL_CONFIGS) {
      const pool = await deployPool(config, tokens);
      deployedPools.push(pool);
      
      // Small delay between deployments
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    
    // Save deployment data
    const deploymentData = {
      network: 'devnet',
      rpcUrl: 'https://api.devnet.solana.com',
      programId: SAMM_PROGRAM_ID.toBase58(),
      payer: payer.publicKey.toBase58(),
      tokens: Object.entries(tokens).map(([symbol, data]) => ({
        symbol,
        name: data.name,
        mint: data.mint.toBase58(),
        decimals: data.decimals
      })),
      pools: deployedPools,
      deployedAt: new Date().toISOString(),
      sammFeesEnabled: true
    };
    
    const filename = `deployment-data/samm-pools-${Date.now()}.json`;
    fs.writeFileSync(filename, JSON.stringify(deploymentData, null, 2));
    
    console.log('\n' + '='.repeat(60));
    console.log('✅ Deployment Complete!');
    console.log('='.repeat(60));
    console.log(`\nDeployment data saved to: ${filename}`);
    console.log(`\nProgram ID: ${SAMM_PROGRAM_ID.toBase58()}`);
    console.log(`Total pools deployed: ${deployedPools.length}`);
    console.log('\nNext steps:');
    console.log('1. Load pools into router: node scripts/load-pools-to-router.js');
    console.log('2. Test SAMM fees: node test-samm-shard-comparison.js');
    console.log('3. Validate c-smaller-better property');
    
  } catch (error) {
    console.error('\n❌ Deployment failed:', error);
    process.exit(1);
  }
}

main();
