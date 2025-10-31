#!/usr/bin/env node

/**
 * Deploy Real SAMM Pools
 * Actually initializes SAMM program accounts (not just token infrastructure)
 */

const {
  Connection,
  Keypair,
  PublicKey,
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
const path = require('path');

// Configuration
const NETWORK = process.env.NETWORK || 'devnet';
const RPC_URL = NETWORK === 'devnet' 
  ? 'https://api.devnet.solana.com'
  : 'http://127.0.0.1:8899';

const SAMM_PROGRAM_ID = new PublicKey('SwapsVeCiPHMUAtzQWZw7RjsKjgCjhwU55QGu4U1Szw');

class RealSAMMDeployer {
  constructor() {
    this.connection = new Connection(RPC_URL, 'confirmed');
    
    // Use existing wallet
    try {
      const os = require('os');
      const walletPath = `${os.homedir()}/.config/solana/id.json`;
      if (fs.existsSync(walletPath)) {
        const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
        this.payer = Keypair.fromSecretKey(new Uint8Array(secretKey));
        console.log('Using existing Solana wallet');
      } else {
        throw new Error('No wallet found');
      }
    } catch (error) {
      throw new Error('Failed to load wallet: ' + error.message);
    }
    
    this.tokens = new Map();
    this.deployedPools = [];
  }

  async initialize() {
    console.log('='.repeat(80));
    console.log('Real SAMM Pool Deployment');
    console.log('='.repeat(80));
    console.log('');
    console.log(`Network: ${NETWORK}`);
    console.log(`RPC URL: ${RPC_URL}`);
    console.log(`Payer: ${this.payer.publicKey.toBase58()}`);
    console.log(`Program ID: ${SAMM_PROGRAM_ID.toBase58()}`);
    console.log('');

    const balance = await this.connection.getBalance(this.payer.publicKey);
    console.log(`Current balance: ${balance / LAMPORTS_PER_SOL} SOL`);
    
    if (balance < 1 * LAMPORTS_PER_SOL) {
      throw new Error('Insufficient balance (need at least 1 SOL)');
    }
    
    console.log('✅ Sufficient balance available');
    console.log('');
  }

  async createTokens() {
    console.log('🪙 Creating test tokens...');
    console.log('');

    const tokenConfigs = [
      { name: 'USD Coin', symbol: 'USDC', decimals: 6 },
      { name: 'Wrapped SOL', symbol: 'SOL', decimals: 9 },
    ];

    for (const config of tokenConfigs) {
      console.log(`Creating ${config.name} (${config.symbol})...`);
      
      const mint = await createMint(
        this.connection,
        this.payer,
        this.payer.publicKey,
        null,
        config.decimals
      );

      const tokenInfo = {
        name: config.name,
        symbol: config.symbol,
        mint: mint,
        decimals: config.decimals
      };

      this.tokens.set(config.symbol, tokenInfo);
      console.log(`✅ ${config.symbol}: ${mint.toBase58()}`);
    }

    console.log('');
    console.log(`✅ Created ${this.tokens.size} tokens`);
    console.log('');
  }

  async deployRealPools() {
    console.log('🏊 Deploying REAL SAMM pools...');
    console.log('');

    // Start with just 2 pools for USDC/SOL pair
    const poolConfigs = [
      {
        tokenA: this.tokens.get('USDC'),
        tokenB: this.tokens.get('SOL'),
        liquidityA: 50000,  // 50K USDC (smallest)
        liquidityB: 500,    // 500 SOL
        shardNumber: 1
      },
      {
        tokenA: this.tokens.get('USDC'),
        tokenB: this.tokens.get('SOL'),
        liquidityA: 100000, // 100K USDC
        liquidityB: 1000,   // 1K SOL
        shardNumber: 2
      },
    ];

    console.log(`Deploying ${poolConfigs.length} REAL SAMM pools...`);
    console.log('');

    for (let i = 0; i < poolConfigs.length; i++) {
      const config = poolConfigs[i];
      console.log(`[${i + 1}/${poolConfigs.length}] Deploying ${config.tokenA.symbol}/${config.tokenB.symbol} Shard ${config.shardNumber}...`);
      
      try {
        const pool = await this.deployRealPool(config);
        this.deployedPools.push(pool);
        
        console.log(`✅ Pool deployed: ${pool.poolAddress}`);
        console.log(`   Liquidity: ${config.liquidityA} ${config.tokenA.symbol} / ${config.liquidityB} ${config.tokenB.symbol}`);
        console.log('');
      } catch (error) {
        console.error(`❌ Failed to deploy pool:`);
        console.error(error);
        console.log('');
      }
    }

    console.log(`✅ Deployed ${this.deployedPools.length} REAL pools successfully`);
    console.log('');
  }

  async deployRealPool(config) {
    // Create pool keypair
    const tokenSwapAccount = Keypair.generate();
    
    // Derive pool authority
    const [authority] = await PublicKey.findProgramAddress(
      [tokenSwapAccount.publicKey.toBuffer()],
      SAMM_PROGRAM_ID
    );

    console.log(`  Pool account: ${tokenSwapAccount.publicKey.toBase58()}`);
    console.log(`  Authority: ${authority.toBase58()}`);

    // Create pool token mint
    const poolTokenMint = await createMint(
      this.connection,
      this.payer,
      authority,
      null,
      6
    );

    console.log(`  Pool token mint: ${poolTokenMint.toBase58()}`);

    // Create token accounts for the pool (owned by authority PDA)
    const tokenAccountA = await createAccount(
      this.connection,
      this.payer,
      config.tokenA.mint,
      authority
    );

    const tokenAccountB = await createAccount(
      this.connection,
      this.payer,
      config.tokenB.mint,
      authority
    );

    console.log(`  Token A account: ${tokenAccountA.toBase58()}`);
    console.log(`  Token B account: ${tokenAccountB.toBase58()}`);

    // Create pool token account for payer
    const poolTokenAccount = await createAccount(
      this.connection,
      this.payer,
      poolTokenMint,
      this.payer.publicKey
    );

    // Create fee account
    const feeAccount = await createAccount(
      this.connection,
      this.payer,
      poolTokenMint,
      this.payer.publicKey
    );

    console.log(`  Fee account: ${feeAccount.toBase58()}`);

    // Mint liquidity to pool accounts
    const liquidityAScaled = Math.floor(config.liquidityA * Math.pow(10, config.tokenA.decimals));
    const liquidityBScaled = Math.floor(config.liquidityB * Math.pow(10, config.tokenB.decimals));

    await mintTo(
      this.connection,
      this.payer,
      config.tokenA.mint,
      tokenAccountA,
      this.payer,
      liquidityAScaled
    );

    await mintTo(
      this.connection,
      this.payer,
      config.tokenB.mint,
      tokenAccountB,
      this.payer,
      liquidityBScaled
    );

    console.log(`  Minted liquidity to pool accounts`);

    // NOW THE CRITICAL PART: Initialize the SAMM pool with the program
    console.log(`  Initializing SAMM pool...`);
    
    const tokenSwap = await TokenSwap.createTokenSwap(
      this.connection,
      this.payer,
      tokenSwapAccount,
      authority,
      tokenAccountA,
      tokenAccountB,
      poolTokenMint,
      config.tokenA.mint,
      config.tokenB.mint,
      feeAccount,
      poolTokenAccount,
      SAMM_PROGRAM_ID,
      TOKEN_PROGRAM_ID,
      25,     // 0.25% trade fee numerator
      10000,  // trade fee denominator
      5,      // 0.05% owner trade fee numerator
      10000,  // owner trade fee denominator
      0,      // owner withdraw fee numerator
      0,      // owner withdraw fee denominator
      0,      // host fee numerator
      0,      // host fee denominator
      CurveType.ConstantProduct
    );

    console.log(`  ✅ SAMM pool initialized on-chain!`);

    return {
      poolAddress: tokenSwapAccount.publicKey.toBase58(),
      tokenA: config.tokenA.mint.toBase58(),
      tokenB: config.tokenB.mint.toBase58(),
      tokenASymbol: config.tokenA.symbol,
      tokenBSymbol: config.tokenB.symbol,
      liquidityA: config.liquidityA.toString(),
      liquidityB: config.liquidityB.toString(),
      shardNumber: config.shardNumber,
      authority: authority.toBase58(),
      poolTokenMint: poolTokenMint.toBase58(),
      feeAccount: feeAccount.toBase58(),
      tokenAccountA: tokenAccountA.toBase58(),
      tokenAccountB: tokenAccountB.toBase58(),
      deployedAt: new Date().toISOString()
    };
  }

  async saveDeploymentData() {
    console.log('💾 Saving deployment data...');
    console.log('');

    const deploymentData = {
      network: NETWORK,
      rpcUrl: RPC_URL,
      programId: SAMM_PROGRAM_ID.toBase58(),
      payer: this.payer.publicKey.toBase58(),
      tokens: Array.from(this.tokens.entries()).map(([symbol, info]) => ({
        symbol,
        name: info.name,
        mint: info.mint.toBase58(),
        decimals: info.decimals
      })),
      pools: this.deployedPools,
      deployedAt: new Date().toISOString(),
      summary: {
        totalTokens: this.tokens.size,
        totalPools: this.deployedPools.length,
        tokenPairs: this.getTokenPairSummary()
      }
    };

    const outputDir = 'deployment-data';
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const filename = path.join(outputDir, `real-pools-${NETWORK}-${Date.now()}.json`);
    fs.writeFileSync(filename, JSON.stringify(deploymentData, null, 2));

    console.log(`✅ Deployment data saved to: ${filename}`);
    console.log('');

    this.printSummary(deploymentData);

    return filename;
  }

  getTokenPairSummary() {
    const pairMap = new Map();
    
    for (const pool of this.deployedPools) {
      const pairKey = `${pool.tokenASymbol}/${pool.tokenBSymbol}`;
      pairMap.set(pairKey, (pairMap.get(pairKey) || 0) + 1);
    }

    return Array.from(pairMap.entries()).map(([pair, count]) => ({
      pair,
      shardCount: count
    }));
  }

  printSummary(data) {
    console.log('='.repeat(80));
    console.log('DEPLOYMENT SUMMARY');
    console.log('='.repeat(80));
    console.log('');
    console.log(`Network: ${data.network}`);
    console.log(`Total Tokens: ${data.summary.totalTokens}`);
    console.log(`Total REAL Pools: ${data.summary.totalPools}`);
    console.log('');
    console.log('Token Pairs and Shards:');
    for (const { pair, shardCount } of data.summary.tokenPairs) {
      console.log(`  ${pair}: ${shardCount} shard(s)`);
    }
    console.log('');
    console.log('Tokens:');
    for (const token of data.tokens) {
      console.log(`  ${token.symbol} (${token.name}): ${token.mint}`);
    }
    console.log('');
    console.log('Pools (ON-CHAIN):');
    for (const pool of data.pools) {
      console.log(`  ${pool.tokenASymbol}/${pool.tokenBSymbol} Shard ${pool.shardNumber}: ${pool.poolAddress}`);
    }
    console.log('');
    console.log('='.repeat(80));
  }

  async run() {
    try {
      await this.initialize();
      await this.createTokens();
      await this.deployRealPools();
      const filename = await this.saveDeploymentData();
      
      console.log('');
      console.log('🎉 REAL SAMM pool deployment complete!');
      console.log('');
      console.log('Next steps:');
      console.log(`1. Load pools to router: node scripts/load-pools-to-router.js ${filename}`);
      console.log(`2. Test routing: node scripts/test-router-with-pools.js ${filename}`);
      console.log('');
      
      return filename;
    } catch (error) {
      console.error('❌ Deployment failed:', error);
      throw error;
    }
  }
}

// Run if called directly
if (require.main === module) {
  const deployer = new RealSAMMDeployer();
  deployer.run().catch(console.error);
}

module.exports = { RealSAMMDeployer };
