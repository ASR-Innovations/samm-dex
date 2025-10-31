#!/usr/bin/env node

/**
 * Deploy 12 SAMM Pools - Using EXACT working pattern from test-samm-operations.js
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
const path = require('path');

// Configuration
const NETWORK = process.env.NETWORK || 'devnet';
const RPC_URL = NETWORK === 'devnet' 
  ? 'https://api.devnet.solana.com'
  : 'http://127.0.0.1:8899';

// NEW SAMM Program with correct bounded-ratio polynomial fees
const SAMM_PROGRAM_ID = new PublicKey('6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z');

class PoolDeployer {
  constructor() {
    this.connection = new Connection(RPC_URL, 'confirmed');
    
    // Load wallet
    const os = require('os');
    const walletPath = `${os.homedir()}/.config/solana/id.json`;
    if (!fs.existsSync(walletPath)) {
      throw new Error('No wallet found at ~/.config/solana/id.json');
    }
    
    const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
    this.payer = Keypair.fromSecretKey(new Uint8Array(secretKey));
    
    this.tokens = new Map();
    this.deployedPools = [];
  }

  async initialize() {
    console.log('='.repeat(80));
    console.log('SAMM 12-Pool Deployment');
    console.log('='.repeat(80));
    console.log('');
    console.log(`Network: ${NETWORK}`);
    console.log(`RPC URL: ${RPC_URL}`);
    console.log(`Payer: ${this.payer.publicKey.toBase58()}`);
    console.log(`Program ID: ${SAMM_PROGRAM_ID.toBase58()}`);
    console.log('');

    const balance = await this.connection.getBalance(this.payer.publicKey);
    console.log(`Balance: ${(balance / LAMPORTS_PER_SOL).toFixed(2)} SOL`);
    
    if (balance < 2 * LAMPORTS_PER_SOL) {
      throw new Error('Insufficient balance (need at least 2 SOL)');
    }
    
    console.log('✅ Ready');
    console.log('');
  }

  async createTokens() {
    console.log('🪙 Creating tokens...');
    console.log('');

    const tokenConfigs = [
      { symbol: 'USDC', name: 'USD Coin', decimals: 6 },
      { symbol: 'SOL', name: 'Wrapped SOL', decimals: 9 },
      { symbol: 'USDT', name: 'Tether USD', decimals: 6 },
      { symbol: 'ETH', name: 'Wrapped Ethereum', decimals: 8 },
    ];

    for (const config of tokenConfigs) {
      const mint = await createMint(
        this.connection,
        this.payer,
        this.payer.publicKey,
        null,
        config.decimals
      );

      this.tokens.set(config.symbol, {
        mint,
        decimals: config.decimals,
        symbol: config.symbol,
        name: config.name
      });

      console.log(`✅ ${config.symbol}: ${mint.toBase58()}`);
    }

    console.log('');
  }

  async deployPool(config) {
    console.log(`[${config.index}/${config.total}] ${config.name}...`);
    
    try {
      // EXACT pattern from test-samm-operations.js
      const tokenSwapAccount = Keypair.generate();
      const authority = await PublicKey.findProgramAddress(
        [tokenSwapAccount.publicKey.toBuffer()],
        SAMM_PROGRAM_ID
      );

      // Create pool token mint
      const poolTokenMint = await createMint(
        this.connection,
        this.payer,
        authority[0],
        null,
        6
      );

      // Create token accounts owned by the pool authority
      // CRITICAL: Must pass keypair parameter to avoid ATA creation for PDA owner
      const tokenAccountAKeypair = Keypair.generate();
      const tokenAccountBKeypair = Keypair.generate();
      
      const tokenAccountA = await createAccount(
        this.connection,
        this.payer,
        config.tokenA.mint,
        authority[0],
        tokenAccountAKeypair  // Pass keypair to avoid ATA creation
      );

      const tokenAccountB = await createAccount(
        this.connection,
        this.payer,
        config.tokenB.mint,
        authority[0],
        tokenAccountBKeypair  // Pass keypair to avoid ATA creation
      );

      // Create pool token account for the payer
      // Also pass keypair to avoid any ATA creation attempts
      const poolTokenAccountKeypair = Keypair.generate();
      const feeAccountKeypair = Keypair.generate();
      
      const poolTokenAccount = await createAccount(
        this.connection,
        this.payer,
        poolTokenMint,
        this.payer.publicKey,
        poolTokenAccountKeypair
      );

      // Create fee account
      const feeAccount = await createAccount(
        this.connection,
        this.payer,
        poolTokenMint,
        this.payer.publicKey,
        feeAccountKeypair
      );

      // Mint initial liquidity to pool accounts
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

      // Create the token swap - EXACT pattern from test
      const tokenSwap = await TokenSwap.createTokenSwap(
        this.connection,
        this.payer,
        tokenSwapAccount,
        authority[0],
        tokenAccountA,
        tokenAccountB,
        poolTokenMint,
        config.tokenA.mint,
        config.tokenB.mint,
        feeAccount,
        poolTokenAccount,
        SAMM_PROGRAM_ID,
        TOKEN_PROGRAM_ID,
        BigInt(25),     // 0.25% trade fee numerator
        BigInt(10000),  // trade fee denominator
        BigInt(5),      // 0.05% owner trade fee numerator
        BigInt(10000),  // owner trade fee denominator
        BigInt(0),      // owner withdraw fee numerator
        BigInt(0),      // owner withdraw fee denominator
        BigInt(0),      // host fee numerator
        BigInt(0),      // host fee denominator
        CurveType.ConstantProduct
      );

      console.log(`  ✅ ${tokenSwapAccount.publicKey.toBase58()}`);
      console.log(`     ${config.liquidityA} ${config.tokenA.symbol} / ${config.liquidityB} ${config.tokenB.symbol}`);

      return {
        poolAddress: tokenSwapAccount.publicKey.toBase58(),
        tokenA: config.tokenA.mint.toBase58(),
        tokenB: config.tokenB.mint.toBase58(),
        tokenASymbol: config.tokenA.symbol,
        tokenBSymbol: config.tokenB.symbol,
        liquidityA: config.liquidityA.toString(),
        liquidityB: config.liquidityB.toString(),
        shardNumber: config.shardNumber,
        authority: authority[0].toBase58(),
        poolTokenMint: poolTokenMint.toBase58(),
        feeAccount: feeAccount.toBase58(),
        tokenAccountA: tokenAccountA.toBase58(),
        tokenAccountB: tokenAccountB.toBase58(),
        deployedAt: new Date().toISOString()
      };
    } catch (error) {
      console.error(`  ❌ Failed: ${error.message}`);
      console.error(`  Stack: ${error.stack}`);
      if (error.logs) {
        console.error(`  Logs:`, error.logs);
      }
      throw error;
    }
  }

  async deployAllPools() {
    console.log('🏊 Deploying 12 pools...');
    console.log('');

    const usdc = this.tokens.get('USDC');
    const sol = this.tokens.get('SOL');
    const usdt = this.tokens.get('USDT');
    const eth = this.tokens.get('ETH');

    // 12 pools: 3 pairs × 4 shards each
    const poolConfigs = [
      // USDC/SOL - 4 shards
      { name: 'USDC/SOL Shard 1', tokenA: usdc, tokenB: sol, liquidityA: 50000, liquidityB: 500, shardNumber: 1 },
      { name: 'USDC/SOL Shard 2', tokenA: usdc, tokenB: sol, liquidityA: 100000, liquidityB: 1000, shardNumber: 2 },
      { name: 'USDC/SOL Shard 3', tokenA: usdc, tokenB: sol, liquidityA: 200000, liquidityB: 2000, shardNumber: 3 },
      { name: 'USDC/SOL Shard 4', tokenA: usdc, tokenB: sol, liquidityA: 400000, liquidityB: 4000, shardNumber: 4 },
      
      // USDC/USDT - 4 shards
      { name: 'USDC/USDT Shard 1', tokenA: usdc, tokenB: usdt, liquidityA: 100000, liquidityB: 100000, shardNumber: 1 },
      { name: 'USDC/USDT Shard 2', tokenA: usdc, tokenB: usdt, liquidityA: 200000, liquidityB: 200000, shardNumber: 2 },
      { name: 'USDC/USDT Shard 3', tokenA: usdc, tokenB: usdt, liquidityA: 400000, liquidityB: 400000, shardNumber: 3 },
      { name: 'USDC/USDT Shard 4', tokenA: usdc, tokenB: usdt, liquidityA: 800000, liquidityB: 800000, shardNumber: 4 },
      
      // ETH/SOL - 4 shards
      { name: 'ETH/SOL Shard 1', tokenA: eth, tokenB: sol, liquidityA: 100, liquidityB: 5000, shardNumber: 1 },
      { name: 'ETH/SOL Shard 2', tokenA: eth, tokenB: sol, liquidityA: 200, liquidityB: 10000, shardNumber: 2 },
      { name: 'ETH/SOL Shard 3', tokenA: eth, tokenB: sol, liquidityA: 400, liquidityB: 20000, shardNumber: 3 },
      { name: 'ETH/SOL Shard 4', tokenA: eth, tokenB: sol, liquidityA: 800, liquidityB: 40000, shardNumber: 4 },
    ];

    const total = poolConfigs.length;
    for (let i = 0; i < poolConfigs.length; i++) {
      const config = { ...poolConfigs[i], index: i + 1, total };
      
      try {
        const pool = await this.deployPool(config);
        this.deployedPools.push(pool);
      } catch (error) {
        console.error(`Failed to deploy pool ${i + 1}`);
        // Continue with next pool
      }
      
      console.log('');
    }

    console.log(`✅ Successfully deployed ${this.deployedPools.length}/${total} pools`);
    console.log('');
  }

  async saveDeploymentData() {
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
        pairs: this.getPairSummary()
      }
    };

    const outputDir = 'deployment-data';
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const filename = path.join(outputDir, `12-pools-${NETWORK}-${Date.now()}.json`);
    fs.writeFileSync(filename, JSON.stringify(deploymentData, null, 2));

    console.log('💾 Deployment data saved');
    console.log('');
    this.printSummary(deploymentData);

    return filename;
  }

  getPairSummary() {
    const pairMap = new Map();
    for (const pool of this.deployedPools) {
      const key = `${pool.tokenASymbol}/${pool.tokenBSymbol}`;
      pairMap.set(key, (pairMap.get(key) || 0) + 1);
    }
    return Array.from(pairMap.entries()).map(([pair, count]) => ({ pair, shards: count }));
  }

  printSummary(data) {
    console.log('='.repeat(80));
    console.log('DEPLOYMENT SUMMARY');
    console.log('='.repeat(80));
    console.log('');
    console.log(`Network: ${data.network}`);
    console.log(`Tokens: ${data.summary.totalTokens}`);
    console.log(`Pools: ${data.summary.totalPools}`);
    console.log('');
    console.log('Token Pairs:');
    for (const { pair, shards } of data.summary.pairs) {
      console.log(`  ${pair}: ${shards} shard(s)`);
    }
    console.log('');
    console.log('Tokens:');
    for (const token of data.tokens) {
      console.log(`  ${token.symbol}: ${token.mint}`);
    }
    console.log('');
    console.log('Pools:');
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
      await this.deployAllPools();
      const filename = await this.saveDeploymentData();
      
      console.log('🎉 Deployment complete!');
      console.log('');
      console.log('Next steps:');
      console.log(`1. Load pools: node scripts/load-pools-to-router.js ${filename}`);
      console.log(`2. Start router: cd services/router && npm start`);
      console.log(`3. Test router: node scripts/test-router-with-pools.js ${filename}`);
      console.log('');
      
      return filename;
    } catch (error) {
      console.error('❌ Deployment failed:', error);
      process.exit(1);
    }
  }
}

if (require.main === module) {
  const deployer = new PoolDeployer();
  deployer.run().catch(console.error);
}

module.exports = { PoolDeployer };
