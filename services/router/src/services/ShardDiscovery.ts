/**
 * Shard Discovery Service
 * Discovers and monitors all available SAMM shards on the Solana blockchain
 */

import { Connection, PublicKey, AccountInfo } from '@solana/web3.js';
import { getAccount } from '@solana/spl-token';
import {
  Shard,
  ShardFilter,
  ShardReserves,
  ShardMetrics,
  ShardStatus,
  TokenPair,
  FeeConfig,
  ShardUpdateEvent
} from '../types/shard';
import { EventEmitter } from 'events';
import { struct, u8, blob } from '@solana/buffer-layout';
import { u64, publicKey } from '@solana/buffer-layout-utils';

export class ShardDiscoveryService extends EventEmitter {
  private connection: Connection;
  private programId: PublicKey;
  private shards: Map<string, Shard>;
  private tokenPairShards: Map<string, Set<string>>;
  private refreshInterval: number;
  private intervalId?: NodeJS.Timeout;
  private isRunning: boolean;

  constructor(
    connection: Connection,
    programId: PublicKey,
    refreshInterval: number = 10000 // 10 seconds default
  ) {
    super();
    this.connection = connection;
    this.programId = programId;
    this.shards = new Map();
    this.tokenPairShards = new Map();
    this.refreshInterval = refreshInterval;
    this.isRunning = false;
  }

  /**
   * Start the shard discovery service
   */
  async start(skipInitialDiscovery: boolean = false): Promise<void> {
    if (this.isRunning) {
      console.log('Shard discovery service is already running');
      return;
    }

    console.log('Starting shard discovery service...');
    this.isRunning = true;

    // Initial discovery (can be skipped for faster startup)
    if (!skipInitialDiscovery) {
      await this.discoverShards();
    } else {
      console.log('Skipping initial discovery - shards can be loaded manually');
    }

    // Set up periodic refresh
    this.intervalId = setInterval(async () => {
      try {
        await this.refreshShards();
      } catch (error) {
        console.error('Error refreshing shards:', error);
        this.emit('error', error);
      }
    }, this.refreshInterval);

    console.log(`Shard discovery service started (refresh interval: ${this.refreshInterval}ms)`);
  }

  /**
   * Stop the shard discovery service
   */
  stop(): void {
    if (!this.isRunning) {
      return;
    }

    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = undefined;
    }

    this.isRunning = false;
    console.log('Shard discovery service stopped');
  }

  /**
   * Discover all SAMM shards on the blockchain
   */
  private async discoverShards(): Promise<void> {
    console.log('Discovering SAMM shards...');

    try {
      // Get all program accounts (token swap accounts)
      const accounts = await this.connection.getProgramAccounts(this.programId, {
        filters: [
          {
            dataSize: 324 // Token swap account size
          }
        ]
      });

      console.log(`Found ${accounts.length} potential shard accounts`);

      // Process each account with rate limiting to avoid overwhelming the RPC
      let successCount = 0;
      let errorCount = 0;
      
      for (let i = 0; i < accounts.length; i++) {
        const { pubkey, account } = accounts[i];
        
        try {
          const shard = await this.parseShardAccount(pubkey, account);
          if (shard) {
            // Only add shards with actual liquidity (non-zero reserves)
            if (shard.reserves.tokenA > BigInt(0) || shard.reserves.tokenB > BigInt(0)) {
              this.addShard(shard);
              successCount++;
            }
          }
        } catch (error) {
          errorCount++;
          // Only log first few errors to avoid spam
          if (errorCount <= 5) {
            console.error(`Error parsing shard ${pubkey.toBase58()}:`, error);
          }
        }
        
        // Add small delay every 10 accounts to avoid rate limiting
        if (i > 0 && i % 10 === 0) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }

      console.log(`Discovered ${this.shards.size} active shards (${successCount} valid, ${errorCount} errors)`);
      this.emit('discovery:complete', this.shards.size);

    } catch (error) {
      console.error('Error discovering shards:', error);
      throw error;
    }
  }

  /**
   * Refresh shard data
   */
  private async refreshShards(): Promise<void> {
    const shardIds = Array.from(this.shards.keys());
    
    for (const shardId of shardIds) {
      try {
        const shard = this.shards.get(shardId);
        if (!shard) continue;

        const accountInfo = await this.connection.getAccountInfo(shard.address);
        if (!accountInfo) {
          // Shard account no longer exists
          this.removeShard(shardId);
          continue;
        }

        const updatedShard = await this.parseShardAccount(shard.address, accountInfo);
        if (updatedShard) {
          this.updateShard(updatedShard);
        }
      } catch (error) {
        console.error(`Error refreshing shard ${shardId}:`, error);
      }
    }
  }

  /**
   * Parse shard account data
   */
  private async parseShardAccount(
    address: PublicKey,
    accountInfo: AccountInfo<Buffer>
  ): Promise<Shard | null> {
    try {
      const data = accountInfo.data;
      
      // Define the token swap account layout with proper typing
      interface RawTokenSwap {
        version: number;
        isInitialized: number;
        bumpSeed: number;
        poolTokenProgramId: PublicKey;
        tokenAccountA: PublicKey;
        tokenAccountB: PublicKey;
        tokenPool: PublicKey;
        mintA: PublicKey;
        mintB: PublicKey;
        feeAccount: PublicKey;
        tradeFeeNumerator: bigint;
        tradeFeeDenominator: bigint;
        ownerTradeFeeNumerator: bigint;
        ownerTradeFeeDenominator: bigint;
        ownerWithdrawFeeNumerator: bigint;
        ownerWithdrawFeeDenominator: bigint;
        hostFeeNumerator: bigint;
        hostFeeDenominator: bigint;
        curveType: number;
        curveParameters: Uint8Array;
      }

      const TokenSwapLayout = struct<RawTokenSwap>([
        u8('version'),
        u8('isInitialized'),
        u8('bumpSeed'),
        publicKey('poolTokenProgramId'),
        publicKey('tokenAccountA'),
        publicKey('tokenAccountB'),
        publicKey('tokenPool'),
        publicKey('mintA'),
        publicKey('mintB'),
        publicKey('feeAccount'),
        u64('tradeFeeNumerator'),
        u64('tradeFeeDenominator'),
        u64('ownerTradeFeeNumerator'),
        u64('ownerTradeFeeDenominator'),
        u64('ownerWithdrawFeeNumerator'),
        u64('ownerWithdrawFeeDenominator'),
        u64('hostFeeNumerator'),
        u64('hostFeeDenominator'),
        u8('curveType'),
        blob(32, 'curveParameters'),
      ]);

      // Parse the account data
      const swapData = TokenSwapLayout.decode(data) as RawTokenSwap;

      // Check if initialized
      if (!swapData.isInitialized) {
        return null;
      }

      // Get token account balances
      // Use raw account data parsing to avoid version compatibility issues
      let tokenABalance = BigInt(0);
      let tokenBBalance = BigInt(0);
      let poolTokenSupply = BigInt(0);

      try {
        // Get token account A
        const tokenAAccountInfo = await this.connection.getAccountInfo(swapData.tokenAccountA);
        if (tokenAAccountInfo && tokenAAccountInfo.data.length >= 72) {
          // Token account amount is at offset 64 (u64 = 8 bytes)
          tokenABalance = tokenAAccountInfo.data.readBigUInt64LE(64);
        }

        // Get token account B
        const tokenBAccountInfo = await this.connection.getAccountInfo(swapData.tokenAccountB);
        if (tokenBAccountInfo && tokenBAccountInfo.data.length >= 72) {
          tokenBBalance = tokenBAccountInfo.data.readBigUInt64LE(64);
        }

        // Get pool token supply (from pool token account)
        const poolAccountInfo = await this.connection.getAccountInfo(swapData.tokenPool);
        if (poolAccountInfo && poolAccountInfo.data.length >= 72) {
          poolTokenSupply = poolAccountInfo.data.readBigUInt64LE(64);
        }

        if (tokenABalance === BigInt(0) && tokenBBalance === BigInt(0)) {
          // Skip pools with no liquidity
          return null;
        }
      } catch (error: any) {
        console.error(`❌ Error getting token account data for ${address.toBase58()}:`, error.message);
        return null;
      }

      // Calculate price (tokenB / tokenA)
      const price = tokenABalance > BigInt(0) 
        ? Number(tokenBBalance) / Number(tokenABalance)
        : 0;

      // Parse curve parameters for SAMM-specific values
      // For SAMM, curve parameters contain beta1, rmin, rmax encoded as i64 values
      const curveParams = swapData.curveParameters;
      let beta1 = -1050000; // Default values from paper
      let rmin = 1000;
      let rmax = 12000;
      
      if (swapData.curveType === 0 && curveParams.length >= 24) {
        // Try to parse SAMM parameters (3 x i64 = 24 bytes)
        try {
          const view = new DataView(curveParams.buffer, curveParams.byteOffset, curveParams.byteLength);
          beta1 = Number(view.getBigInt64(0, true));
          rmin = Number(view.getBigInt64(8, true));
          rmax = Number(view.getBigInt64(16, true));
        } catch (e) {
          // Use defaults if parsing fails
        }
      }

      // Calculate c-threshold (c = rmax + β1 * rmax)
      const cThreshold = rmax + (beta1 * rmax / 1000000);

      const shard: Shard = {
        id: address.toBase58(),
        address: address,
        tokenPair: {
          tokenA: swapData.mintA,
          tokenB: swapData.mintB,
        },
        reserves: {
          tokenA: tokenABalance,
          tokenB: tokenBBalance,
          poolTokenSupply: poolTokenSupply,
          timestamp: Date.now()
        },
        metrics: {
          totalTransactions: 0,
          tps: 0,
          volumeUSD: 0,
          feesCollected: BigInt(0),
          avgTradeSize: BigInt(0),
          utilizationRate: 0,
          price: price
        },
        fees: {
          feeNumerator: Number(swapData.tradeFeeNumerator),
          feeDenominator: Number(swapData.tradeFeeDenominator),
          beta1: beta1,
          rmin: rmin,
          rmax: rmax,
          cThreshold: cThreshold
        },
        lastUpdated: Date.now(),
        status: ShardStatus.ACTIVE
      };

      return shard;
    } catch (error) {
      console.error('Error parsing shard account:', error);
      return null;
    }
  }

  /**
   * Add a new shard to tracking
   */
  private addShard(shard: Shard): void {
    this.shards.set(shard.id, shard);
    
    // Add to token pair index
    const pairKey = this.getTokenPairKey(shard.tokenPair);
    if (!this.tokenPairShards.has(pairKey)) {
      this.tokenPairShards.set(pairKey, new Set());
    }
    this.tokenPairShards.get(pairKey)!.add(shard.id);

    const event: ShardUpdateEvent = {
      shardId: shard.id,
      type: 'created',
      timestamp: Date.now(),
      data: shard
    };
    
    this.emit('shard:added', event);
  }

  /**
   * Update an existing shard
   */
  private updateShard(shard: Shard): void {
    const existing = this.shards.get(shard.id);
    if (!existing) {
      this.addShard(shard);
      return;
    }

    this.shards.set(shard.id, shard);

    const event: ShardUpdateEvent = {
      shardId: shard.id,
      type: 'updated',
      timestamp: Date.now(),
      data: shard
    };

    this.emit('shard:updated', event);
  }

  /**
   * Remove a shard from tracking
   */
  private removeShard(shardId: string): void {
    const shard = this.shards.get(shardId);
    if (!shard) return;

    this.shards.delete(shardId);

    // Remove from token pair index
    const pairKey = this.getTokenPairKey(shard.tokenPair);
    const pairShards = this.tokenPairShards.get(pairKey);
    if (pairShards) {
      pairShards.delete(shardId);
      if (pairShards.size === 0) {
        this.tokenPairShards.delete(pairKey);
      }
    }

    const event: ShardUpdateEvent = {
      shardId: shardId,
      type: 'removed',
      timestamp: Date.now(),
      data: shard
    };

    this.emit('shard:removed', event);
  }

  /**
   * Get all shards
   */
  getAllShards(): Shard[] {
    return Array.from(this.shards.values());
  }

  /**
   * Get shard by ID
   */
  getShard(shardId: string): Shard | undefined {
    return this.shards.get(shardId);
  }

  /**
   * Get shards for a token pair
   */
  getShardsForTokenPair(tokenPair: TokenPair): Shard[] {
    const pairKey = this.getTokenPairKey(tokenPair);
    const shardIds = this.tokenPairShards.get(pairKey);
    
    if (!shardIds) {
      return [];
    }

    return Array.from(shardIds)
      .map(id => this.shards.get(id))
      .filter((shard): shard is Shard => shard !== undefined);
  }

  /**
   * Find shards matching filter criteria
   */
  findShards(filter: ShardFilter): Shard[] {
    let shards = this.getAllShards();

    // Apply filters
    if (filter.tokenPair) {
      shards = this.getShardsForTokenPair(filter.tokenPair);
    }

    if (filter.status) {
      shards = shards.filter(s => s.status === filter.status);
    }

    if (filter.minLiquidity) {
      shards = shards.filter(s => 
        s.reserves.tokenA >= filter.minLiquidity! || 
        s.reserves.tokenB >= filter.minLiquidity!
      );
    }

    if (filter.minTps) {
      shards = shards.filter(s => s.metrics.tps >= filter.minTps!);
    }

    // Apply sorting
    if (filter.sortBy) {
      shards = this.sortShards(shards, filter.sortBy, filter.sortDirection || 'desc');
    }

    return shards;
  }

  /**
   * Sort shards by specified criteria
   */
  private sortShards(
    shards: Shard[],
    sortBy: 'liquidity' | 'tps' | 'volume' | 'fees',
    direction: 'asc' | 'desc'
  ): Shard[] {
    const multiplier = direction === 'asc' ? 1 : -1;

    return shards.sort((a, b) => {
      let aValue: number, bValue: number;

      switch (sortBy) {
        case 'liquidity':
          aValue = Number(a.reserves.tokenA + a.reserves.tokenB);
          bValue = Number(b.reserves.tokenA + b.reserves.tokenB);
          break;
        case 'tps':
          aValue = a.metrics.tps;
          bValue = b.metrics.tps;
          break;
        case 'volume':
          aValue = a.metrics.volumeUSD;
          bValue = b.metrics.volumeUSD;
          break;
        case 'fees':
          aValue = Number(a.metrics.feesCollected);
          bValue = Number(b.metrics.feesCollected);
          break;
        default:
          return 0;
      }

      return (aValue - bValue) * multiplier;
    });
  }

  /**
   * Get token pair key for indexing
   */
  private getTokenPairKey(tokenPair: TokenPair): string {
    // Sort addresses to ensure consistent key regardless of order
    const addresses = [
      tokenPair.tokenA.toBase58(),
      tokenPair.tokenB.toBase58()
    ].sort();
    
    return `${addresses[0]}-${addresses[1]}`;
  }

  /**
   * Manually add a shard by address (useful for testing)
   */
  async addShardByAddress(address: PublicKey): Promise<Shard | null> {
    try {
      console.log(`Attempting to add shard: ${address.toBase58()}`);
      const accountInfo = await this.connection.getAccountInfo(address);
      if (!accountInfo) {
        console.error(`❌ Account not found: ${address.toBase58()}`);
        return null;
      }

      console.log(`✓ Account found, parsing...`);
      const shard = await this.parseShardAccount(address, accountInfo);
      if (shard) {
        this.addShard(shard);
        console.log(`✅ Successfully added shard: ${address.toBase58()}`);
        return shard;
      } else {
        console.error(`❌ parseShardAccount returned null for ${address.toBase58()}`);
      }
      return null;
    } catch (error) {
      console.error(`❌ Error adding shard ${address.toBase58()}:`, error);
      return null;
    }
  }

  /**
   * Load shards from a deployment file
   */
  async loadShardsFromDeployment(deploymentData: any): Promise<number> {
    console.log('Loading shards from deployment data...');
    let loaded = 0;

    if (deploymentData.pools && Array.isArray(deploymentData.pools)) {
      for (const pool of deploymentData.pools) {
        try {
          const address = new PublicKey(pool.poolAddress);
          const shard = await this.addShardByAddress(address);
          if (shard) loaded++;
        } catch (error) {
          console.error(`Error loading pool ${pool.poolAddress}:`, error);
        }
      }
    }

    console.log(`Loaded ${loaded} shards from deployment data`);
    return loaded;
  }

  /**
   * Get service statistics
   */
  getStats() {
    return {
      totalShards: this.shards.size,
      totalTokenPairs: this.tokenPairShards.size,
      isRunning: this.isRunning,
      refreshInterval: this.refreshInterval
    };
  }
}