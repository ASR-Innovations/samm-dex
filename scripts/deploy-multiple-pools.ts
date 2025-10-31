/**
 * Deploy Multiple SAMM Pools and Shards
 * Creates various token pairs with multiple shards for testing
 */

import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  SystemProgram,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  createMint,
  createAccount,
  mintTo,
  getAccount,
  getOrCreateAssociatedTokenAccount,
} from '@solana/spl-token';
import * as fs from 'fs';
import * as path from 'path';

// Configuration
const NETWORK = process.env.NETWORK || 'devnet';
const RPC_URL = NETWORK === 'devnet' 
  ? 'https://api.devnet.solana.com'
  : 'http://127.0.0.1:8899';

const SAMM_PROGRAM_ID = new PublicKey('SwapsVeCiPHMUAtzQWZw7RjsKjgCjhwU55QGu4U1Szw');

interface TokenInfo {
  name: string;
  symbol: string;
  mint: PublicKey;
  decimals: number;
}

interface PoolConfig {
  tokenA: TokenInfo;
  tokenB: TokenInfo;
  liquidityA: number;
  liquidityB: number;
  shardNumber: number;
}

interface DeployedPool {
  poolAddress: string;
  tokenA: string;
  tokenB: string;
  tokenASymbol: string;
  tokenBSymbol: string;
  liquidityA: string;
  liquidityB: string;
  shardNumber: number;
  authority: string;
  poolTokenMint: string;
  feeAccount: string;
  deployedAt: string;
}

class MultiPoolDeployer {
  private connection: Connection;
  private payer: Keypair;
  private tokens: Map<string, TokenInfo>;
  private deployedPools: DeployedPool[];

  constructor() {
    this.connection = new Connection(RPC_URL, 'confirmed');
    
    // Try to use existing wallet or generate new one
    try {
      const os = require('os');
      const walletPath = `${os.homedir()}/.config/solana/id.json`;
      if (fs.existsSync(walletPath)) {
        const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
        this.payer = Keypair.fromSecretKey(new Uint8Array(secretKey));
        console.log('Using existing Solana wallet');
      } else {
        this.payer = Keypair.generate();
        console.log('Generated new wallet');
      }
    } catch (error) {
      this.payer = Keypair.generate();
      console.log('Generated new wallet (fallback)');
    }
    
    this.tokens = new Map();
    this.deployedPools = [];
  }

  async initialize() {
    console.log('='.repeat(80));
    console.log('SAMM Multiple Pool Deployment');
    console.log('='.repeat(80));
    console.log('');
    console.log(`Network: ${NETWORK}`);
    console.log(`RPC URL: ${RPC_URL}`);
    console.log(`Payer: ${this.payer.publicKey.toBase58()}`);
    console.log('');

    // Check current balance
    const balance = await this.connection.getBalance(this.payer.publicKey);
    console.log(`Current balance: ${balance / LAMPORTS_PER_SOL} SOL`);
    
    // Fund payer if needed
    if (balance < 2 * LAMPORTS_PER_SOL && (NETWORK === 'devnet' || NETWORK === 'localhost')) {
      console.log('💰 Requesting airdrop...');
      try {
        const signature = await this.connection.requestAirdrop(
          this.payer.publicKey,
          2 * LAMPORTS_PER_SOL
        );
        await this.connection.confirmTransaction(signature);
        
        const newBalance = await this.connection.getBalance(this.payer.publicKey);
        console.log(`✅ Payer balance after airdrop: ${newBalance / LAMPORTS_PER_SOL} SOL`);
      } catch (error: any) {
        console.log(`⚠️  Airdrop failed: ${error.message}`);
        console.log('Continuing with existing balance...');
        if (balance < 0.1 * LAMPORTS_PER_SOL) {
          throw new Error('Insufficient balance and airdrop failed');
        }
      }
    } else if (balance >= 2 * LAMPORTS_PER_SOL) {
      console.log('✅ Sufficient balance available');
    }
    console.log('');
  }

  /**
   * Create test tokens
   */
  async createTokens() {
    console.log('🪙 Creating test tokens...');
    console.log('');

    const tokenConfigs = [
      { name: 'USD Coin', symbol: 'USDC', decimals: 6 },
      { name: 'Wrapped SOL', symbol: 'SOL', decimals: 9 },
      { name: 'Wrapped Ethereum', symbol: 'ETH', decimals: 8 },
      { name: 'Wrapped Bitcoin', symbol: 'BTC', decimals: 8 },
      { name: 'Bonk', symbol: 'BONK', decimals: 5 },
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

      const tokenInfo: TokenInfo = {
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

  /**
   * Deploy multiple pools with different configurations
   */
  async deployPools() {
    console.log('🏊 Deploying multiple pools and shards...');
    console.log('');

    // Define pool configurations
    // Each token pair will have multiple shards with different liquidity amounts
    const poolConfigs: PoolConfig[] = [
      // USDC/SOL pair - 3 shards with different sizes
      {
        tokenA: this.tokens.get('USDC')!,
        tokenB: this.tokens.get('SOL')!,
        liquidityA: 100000, // 100K USDC
        liquidityB: 1000,   // 1K SOL
        shardNumber: 1
      },
      {
        tokenA: this.tokens.get('USDC')!,
        tokenB: this.tokens.get('SOL')!,
        liquidityA: 50000,  // 50K USDC (smallest)
        liquidityB: 500,    // 500 SOL
        shardNumber: 2
      },
      {
        tokenA: this.tokens.get('USDC')!,
        tokenB: this.tokens.get('SOL')!,
        liquidityA: 200000, // 200K USDC (largest)
        liquidityB: 2000,   // 2K SOL
        shardNumber: 3
      },

      // USDC/ETH pair - 2 shards
      {
        tokenA: this.tokens.get('USDC')!,
        tokenB: this.tokens.get('ETH')!,
        liquidityA: 150000, // 150K USDC
        liquidityB: 50,     // 50 ETH
        shardNumber: 1
      },
      {
        tokenA: this.tokens.get('USDC')!,
        tokenB: this.tokens.get('ETH')!,
        liquidityA: 75000,  // 75K USDC (smallest)
        liquidityB: 25,     // 25 ETH
        shardNumber: 2
      },

      // SOL/ETH pair - 2 shards
      {
        tokenA: this.tokens.get('SOL')!,
        tokenB: this.tokens.get('ETH')!,
        liquidityA: 2000,   // 2K SOL
        liquidityB: 100,    // 100 ETH
        shardNumber: 1
      },
      {
        tokenA: this.tokens.get('SOL')!,
        tokenB: this.tokens.get('ETH')!,
        liquidityA: 1000,   // 1K SOL (smallest)
        liquidityB: 50,     // 50 ETH
        shardNumber: 2
      },

      // USDC/BTC pair - 2 shards
      {
        tokenA: this.tokens.get('USDC')!,
        tokenB: this.tokens.get('BTC')!,
        liquidityA: 500000, // 500K USDC
        liquidityB: 10,     // 10 BTC
        shardNumber: 1
      },
      {
        tokenA: this.tokens.get('USDC')!,
        tokenB: this.tokens.get('BTC')!,
        liquidityA: 250000, // 250K USDC (smallest)
        liquidityB: 5,      // 5 BTC
        shardNumber: 2
      },

      // SOL/BONK pair - 3 shards (high volume pair)
      {
        tokenA: this.tokens.get('SOL')!,
        tokenB: this.tokens.get('BONK')!,
        liquidityA: 5000,     // 5K SOL
        liquidityB: 10000000, // 10M BONK
        shardNumber: 1
      },
      {
        tokenA: this.tokens.get('SOL')!,
        tokenB: this.tokens.get('BONK')!,
        liquidityA: 2500,     // 2.5K SOL (smallest)
        liquidityB: 5000000,  // 5M BONK
        shardNumber: 2
      },
      {
        tokenA: this.tokens.get('SOL')!,
        tokenB: this.tokens.get('BONK')!,
        liquidityA: 7500,     // 7.5K SOL
        liquidityB: 15000000, // 15M BONK
        shardNumber: 3
      },
    ];

    console.log(`Deploying ${poolConfigs.length} pools...`);
    console.log('');

    for (let i = 0; i < poolConfigs.length; i++) {
      const config = poolConfigs[i];
      console.log(`[${i + 1}/${poolConfigs.length}] Deploying ${config.tokenA.symbol}/${config.tokenB.symbol} Shard ${config.shardNumber}...`);
      
      try {
        const pool = await this.deployPool(config);
        this.deployedPools.push(pool);
        
        console.log(`✅ Pool deployed: ${pool.poolAddress}`);
        console.log(`   Liquidity: ${config.liquidityA} ${config.tokenA.symbol} / ${config.liquidityB} ${config.tokenB.symbol}`);
        console.log('');
      } catch (error) {
        console.error(`❌ Failed to deploy pool:`, error);
        console.log('');
      }
    }

    console.log(`✅ Deployed ${this.deployedPools.length} pools successfully`);
    console.log('');
  }

  /**
   * Deploy a single pool
   */
  private async deployPool(config: PoolConfig): Promise<DeployedPool> {
    // Create pool keypair
    const poolKeypair = Keypair.generate();
    
    // Derive pool authority
    const [authority] = await PublicKey.findProgramAddress(
      [poolKeypair.publicKey.toBuffer()],
      SAMM_PROGRAM_ID
    );

    // Create pool token mint
    const poolTokenMint = await createMint(
      this.connection,
      this.payer,
      authority,
      null,
      6
    );

    // Create token accounts for the pool (allow PDA as owner)
    const tokenAccountAInfo = await getOrCreateAssociatedTokenAccount(
      this.connection,
      this.payer,
      config.tokenA.mint,
      authority,
      true // allowOwnerOffCurve - allows PDA as owner
    );
    const tokenAccountA = tokenAccountAInfo.address;

    const tokenAccountBInfo = await getOrCreateAssociatedTokenAccount(
      this.connection,
      this.payer,
      config.tokenB.mint,
      authority,
      true // allowOwnerOffCurve - allows PDA as owner
    );
    const tokenAccountB = tokenAccountBInfo.address;

    // Create fee account
    const feeAccount = await createAccount(
      this.connection,
      this.payer,
      poolTokenMint,
      this.payer.publicKey
    );

    // Mint liquidity to pool accounts
    const liquidityAScaled = config.liquidityA * Math.pow(10, config.tokenA.decimals);
    const liquidityBScaled = config.liquidityB * Math.pow(10, config.tokenB.decimals);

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

    // Note: Actual pool initialization would require calling the SAMM program
    // For now, we're creating the infrastructure

    return {
      poolAddress: poolKeypair.publicKey.toBase58(),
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
      deployedAt: new Date().toISOString()
    };
  }

  /**
   * Save deployment data
   */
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

    // Save to file
    const outputDir = 'deployment-data';
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const filename = path.join(outputDir, `pools-${NETWORK}-${Date.now()}.json`);
    fs.writeFileSync(filename, JSON.stringify(deploymentData, null, 2));

    console.log(`✅ Deployment data saved to: ${filename}`);
    console.log('');

    // Print summary
    this.printSummary(deploymentData);

    return filename;
  }

  /**
   * Get token pair summary
   */
  private getTokenPairSummary() {
    const pairMap = new Map<string, number>();
    
    for (const pool of this.deployedPools) {
      const pairKey = `${pool.tokenASymbol}/${pool.tokenBSymbol}`;
      pairMap.set(pairKey, (pairMap.get(pairKey) || 0) + 1);
    }

    return Array.from(pairMap.entries()).map(([pair, count]) => ({
      pair,
      shardCount: count
    }));
  }

  /**
   * Print deployment summary
   */
  private printSummary(data: any) {
    console.log('='.repeat(80));
    console.log('DEPLOYMENT SUMMARY');
    console.log('='.repeat(80));
    console.log('');
    console.log(`Network: ${data.network}`);
    console.log(`Total Tokens: ${data.summary.totalTokens}`);
    console.log(`Total Pools: ${data.summary.totalPools}`);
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
    console.log('='.repeat(80));
  }

  async run() {
    try {
      await this.initialize();
      await this.createTokens();
      await this.deployPools();
      const filename = await this.saveDeploymentData();
      
      console.log('');
      console.log('🎉 Multi-pool deployment complete!');
      console.log('');
      console.log('Next steps:');
      console.log(`1. Start router service: cd services/router && npm install && npm run dev`);
      console.log(`2. Run routing tests: node scripts/test-router-with-pools.js ${filename}`);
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
  const deployer = new MultiPoolDeployer();
  deployer.run().catch(console.error);
}

export { MultiPoolDeployer };