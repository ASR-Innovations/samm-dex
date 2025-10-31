#!/usr/bin/env node

/**
 * Deploy Working SAMM Pools
 * Based on the exact pattern from test-samm-operations.js that works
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

const SAMM_PROGRAM_ID = new PublicKey('SwapsVeCiPHMUAtzQWZw7RjsKjgCjhwU55QGu4U1Szw');

class WorkingPoolDeployer {
  constructor() {
    this.connection = new Connection(RPC_URL, 'confirmed');
    
    // Use existing wallet
    const os = require('os');
    const walletPath = `${os.homedir()}/.config/solana/id.json`;
    if (fs.existsSync(walletPath)) {
      const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
      this.payer = Keypair.fromSecretKey(new Uint8Array(secretKey));
    } else {
      throw new Error('No wallet found at ~/.config/solana/id.json');
    }
    
    this.tokens = new Map();
    this.deployedPools = [];
  }

  async initialize() {
    console.log('='.repeat(80));
    console.log('SAMM Pool Deployment (Working Version)');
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
    
    console.log('✅ Ready to deploy');
    console.log('');
  }

  async createTokens() {
    console.log('🪙 Creating tokens...');
    console.log('');

    // Create USDC
    const usdcMint = await createMint(
      this.connection,
      this.payer,
      this.payer.publicKey,
      null,
      6
    );

    // Create SOL
    const solMint = await createMint(
      this.connection,
      this.payer,
      this.payer.publicKey,
      null,
      9
    );

    this.tokens.set('USDC', { mint: usdcMint, decimals: 6, symbol: 'USDC', name: 'USD Coin' });
    this.tokens.set('SOL', { mint: solMint, decimals: 9, symbol: 'SOL', name: 'Wrapped SOL' });

    console.log(`✅ USDC: ${usdcMint.toBase58()}`);
    console.log(`✅ SOL: ${solMint.toBase58()}`);
    console.log('');
  }

  async deployPool(config) {
    console.log(`Deploying ${config.name}...`);
    
    const tokenSwapAccount = Keypair.generate();
    const [authority] = await PublicKey.findProgramAddress(
      [tokenSwapAccount.publicKey.toBuffer()],
      SAMM_PROGRAM_ID
    );

    console.log(`  Pool: ${tokenSwapAccount.publicKey.toBase58()}`);
    console.log(`  Authority: ${authority.toBase58()}`);

    // Create pool token mint
    const poolTokenMint = await createMint(
      this.connection,
      this.payer,
      authority,
      null,
      6
    );

    console.log(`  Pool Token Mint: ${poolTokenMint.toBase58()}`);

    // Create token accounts owned by pool authority
    // CRITICAL: Must pass keypairs to avoid ATA creation for PDA owners
    const tokenAccountAKeypair = Keypair.generate();
    const tokenAccountBKeypair = Keypair.generate();
    
    const tokenAccountA = await createAccount(
      this.connection,
      this.payer,
      config.tokenA.mint,
      authority,
      tokenAccountAKeypair
    );

    const tokenAccountB = await createAccount(
      this.connection,
      this.payer,
      config.tokenB.mint,
      authority,
      tokenAccountBKeypair
    );

    console.log(`  Token A Account: ${tokenAccountA.toBase58()}`);
    console.log(`  Token B Account: ${tokenAccountB.toBase58()}`);

    // Create pool token account for payer
    const poolTokenAccountKeypair = Keypair.generate();
    const poolTokenAccount = await createAccount(
      this.connection,
      this.payer,
      poolTokenMint,
      this.payer.publicKey,
      poolTokenAccountKeypair
    );

    // Create fee account
    const feeAccountKeypair = Keypair.generate();
    const feeAccount = await createAccount(
      this.connection,
      this.payer,
      poolTokenMint,
      this.payer.publicKey,
      feeAccountKeypair
    );

    console.log(`  Fee Account: ${feeAccount.toBase58()}`);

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

    console.log(`  Minted liquidity: ${config.liquidityA} ${config.tokenA.symbol} / ${config.liquidityB} ${config.tokenB.symbol}`);

    // Initialize the token swap
    console.log(`  Initializing swap...`);
    
    const tokenSwap = await TokenSwap.createTokenSwap(
      this.connection,
      this.payer,
      tokenSwapAccount,
      authority,
      tokenAccountA,
      tokenAccountB,
      poolTokenMint,
      poolTokenAccount,
      feeAccount,
      null, // No host fee account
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

    console.log(`✅ Pool deployed successfully!`);
    console.log('');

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

  async deployAllPools() {
    console.log('🏊 Deploying pools...');
    console.log('');

    const usdc = this.tokens.get('USDC');
    const sol = this.tokens.get('SOL');

    const poolConfigs = [
      {
        name: 'USDC/SOL Shard 1 (Smallest)',
        tokenA: usdc,
        tokenB: sol,
        liquidityA: 50000,  // 50K USDC
        liquidityB: 500,    // 500 SOL
        shardNumber: 1
      },
      {
        name: 'USDC/SOL Shard 2 (Medium)',
        tokenA: usdc,
        tokenB: sol,
        liquidityA: 100000, // 100K USDC
        liquidityB: 1000,   // 1K SOL
        shardNumber: 2
      },
      {
        name: 'USDC/SOL Shard 3 (Largest)',
        tokenA: usdc,
        tokenB: sol,
        liquidityA: 200000, // 200K USDC
        liquidityB: 2000,   // 2K SOL
        shardNumber: 3
      },
    ];

    for (const config of poolConfigs) {
      try {
        const pool = await this.deployPool(config);
        this.deployedPools.push(pool);
      } catch (error) {
        console.error(`❌ Failed to deploy ${config.name}:`);
        console.error(error);
        console.log('');
      }
    }

    console.log(`✅ Deployed ${this.deployedPools.length}/${poolConfigs.length} pools`);
    console.log('');
  }

  async saveDeploymentData() {
    console.log('💾 Saving deployment data...');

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
      deployedAt: new Date().toISOString()
    };

    const outputDir = 'deployment-data';
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const filename = path.join(outputDir, `working-pools-${NETWORK}-${Date.now()}.json`);
    fs.writeFileSync(filename, JSON.stringify(deploymentData, null, 2));

    console.log(`✅ Saved to: ${filename}`);
    console.log('');

    this.printSummary(deploymentData);

    return filename;
  }

  printSummary(data) {
    console.log('='.repeat(80));
    console.log('DEPLOYMENT SUMMARY');
    console.log('='.repeat(80));
    console.log('');
    console.log(`Network: ${data.network}`);
    console.log(`Total Pools: ${data.pools.length}`);
    console.log('');
    console.log('Pools:');
    for (const pool of data.pools) {
      console.log(`  ${pool.tokenASymbol}/${pool.tokenBSymbol} Shard ${pool.shardNumber}`);
      console.log(`    Address: ${pool.poolAddress}`);
      console.log(`    Liquidity: ${pool.liquidityA} ${pool.tokenASymbol} / ${pool.liquidityB} ${pool.tokenBSymbol}`);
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
      
      console.log('');
      console.log('🎉 Deployment complete!');
      console.log('');
      console.log('Next steps:');
      console.log(`1. node scripts/load-pools-to-router.js ${filename}`);
      console.log(`2. node scripts/test-router-with-pools.js ${filename}`);
      console.log('');
      
      return filename;
    } catch (error) {
      console.error('❌ Deployment failed:', error);
      throw error;
    }
  }
}

// Run
if (require.main === module) {
  const deployer = new WorkingPoolDeployer();
  deployer.run().catch(console.error);
}

module.exports = { WorkingPoolDeployer };
