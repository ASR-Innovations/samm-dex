/**
 * Liquidity Router Service
 * 
 * Implements the fillup strategy from the SAMM paper:
 * - Directs liquidity providers to smallest shards
 * - Calculates optimal liquidity distribution
 * - Provides recommendations for new deposits
 */

import { Connection, PublicKey } from '@solana/web3.js';
import { getAccount } from '@solana/spl-token';

export interface ShardLiquidity {
  shardId: string;
  shardAddress: PublicKey;
  shardNumber: number;
  tokenA: {
    mint: PublicKey;
    symbol: string;
    reserve: number;
    decimals: number;
  };
  tokenB: {
    mint: PublicKey;
    symbol: string;
    reserve: number;
    decimals: number;
  };
  totalLiquidityUSD: number;
  shareOfTotalLiquidity: number;
}

export interface LiquidityRecommendation {
  targetShard: ShardLiquidity;
  reason: string;
  tokenAAmount: number;
  tokenBAmount: number;
  expectedShareTokens: number;
  isSmallestShard: boolean;
}

export interface FillupStrategy {
  recommendations: LiquidityRecommendation[];
  smallestShards: ShardLiquidity[];
  totalLiquidity: number;
  averageLiquidity: number;
}

export class LiquidityRouter {
  constructor(
    private connection: Connection,
    private programId: PublicKey
  ) {}

  /**
   * Get all shards for a token pair with their liquidity info
   */
  async getShardLiquidity(
    tokenPair: { tokenA: PublicKey; tokenB: PublicKey },
    shards: any[]
  ): Promise<ShardLiquidity[]> {
    const shardLiquidity: ShardLiquidity[] = [];

    for (const shard of shards) {
      try {
        // Get token account balances
        const tokenAAccount = await getAccount(
          this.connection,
          new PublicKey(shard.tokenAccountA)
        );
        const tokenBAccount = await getAccount(
          this.connection,
          new PublicKey(shard.tokenAccountB)
        );

        const reserveA = Number(tokenAAccount.amount) / Math.pow(10, shard.tokenADecimals || 6);
        const reserveB = Number(tokenBAccount.amount) / Math.pow(10, shard.tokenBDecimals || 9);

        // Calculate USD value (simplified - assumes tokenA is stablecoin)
        const totalLiquidityUSD = reserveA * 2; // Assuming 50/50 split

        shardLiquidity.push({
          shardId: shard.poolAddress,
          shardAddress: new PublicKey(shard.poolAddress),
          shardNumber: shard.shardNumber,
          tokenA: {
            mint: new PublicKey(shard.tokenA),
            symbol: shard.tokenASymbol,
            reserve: reserveA,
            decimals: shard.tokenADecimals || 6,
          },
          tokenB: {
            mint: new PublicKey(shard.tokenB),
            symbol: shard.tokenBSymbol,
            reserve: reserveB,
            decimals: shard.tokenBDecimals || 9,
          },
          totalLiquidityUSD,
          shareOfTotalLiquidity: 0, // Will be calculated later
        });
      } catch (error) {
        console.error(`Error fetching shard ${shard.poolAddress}:`, error);
      }
    }

    // Calculate share of total liquidity
    const totalLiquidity = shardLiquidity.reduce((sum, s) => sum + s.totalLiquidityUSD, 0);
    shardLiquidity.forEach(s => {
      s.shareOfTotalLiquidity = (s.totalLiquidityUSD / totalLiquidity) * 100;
    });

    return shardLiquidity;
  }

  /**
   * Identify smallest shards (fillup strategy targets)
   */
  identifySmallestShards(shards: ShardLiquidity[]): ShardLiquidity[] {
    if (shards.length === 0) return [];

    // Sort by tokenA reserve (RA)
    const sorted = [...shards].sort((a, b) => a.tokenA.reserve - b.tokenA.reserve);
    
    // Find all shards with the minimum reserve
    const minReserve = sorted[0].tokenA.reserve;
    const smallestShards = sorted.filter(s => 
      Math.abs(s.tokenA.reserve - minReserve) < 0.01 // Allow small floating point differences
    );

    return smallestShards;
  }

  /**
   * Calculate optimal liquidity deposit using fillup strategy
   * 
   * According to the paper:
   * - Liquidity providers should deposit to smallest shards
   * - This maintains the c-smaller-better property
   * - Helps balance liquidity across shards
   */
  async calculateFillupStrategy(
    tokenPair: { tokenA: PublicKey; tokenB: PublicKey },
    shards: any[],
    depositAmountUSD: number
  ): Promise<FillupStrategy> {
    // Get current liquidity state
    const shardLiquidity = await this.getShardLiquidity(tokenPair, shards);
    
    if (shardLiquidity.length === 0) {
      throw new Error('No shards available for token pair');
    }

    // Identify smallest shards
    const smallestShards = this.identifySmallestShards(shardLiquidity);
    
    // Calculate statistics
    const totalLiquidity = shardLiquidity.reduce((sum, s) => sum + s.totalLiquidityUSD, 0);
    const averageLiquidity = totalLiquidity / shardLiquidity.length;

    // Generate recommendations
    const recommendations: LiquidityRecommendation[] = [];

    if (smallestShards.length === 1) {
      // Single smallest shard - recommend full deposit there
      const targetShard = smallestShards[0];
      const ratio = targetShard.tokenA.reserve / targetShard.tokenB.reserve;
      
      recommendations.push({
        targetShard,
        reason: 'Smallest shard - optimal for fillup strategy',
        tokenAAmount: depositAmountUSD / 2,
        tokenBAmount: (depositAmountUSD / 2) / ratio,
        expectedShareTokens: 0, // Would need pool token supply to calculate
        isSmallestShard: true,
      });
    } else {
      // Multiple smallest shards - split deposit equally
      const amountPerShard = depositAmountUSD / smallestShards.length;
      
      for (const shard of smallestShards) {
        const ratio = shard.tokenA.reserve / shard.tokenB.reserve;
        
        recommendations.push({
          targetShard: shard,
          reason: `One of ${smallestShards.length} equally-sized smallest shards`,
          tokenAAmount: amountPerShard / 2,
          tokenBAmount: (amountPerShard / 2) / ratio,
          expectedShareTokens: 0,
          isSmallestShard: true,
        });
      }
    }

    return {
      recommendations,
      smallestShards,
      totalLiquidity,
      averageLiquidity,
    };
  }

  /**
   * Validate if a shard should accept new liquidity
   * 
   * Checks:
   * - Shard is not over-concentrated (>50% of total liquidity)
   * - Deposit won't create imbalance
   */
  validateLiquidityDeposit(
    shard: ShardLiquidity,
    depositAmountUSD: number,
    totalLiquidity: number
  ): { valid: boolean; reason: string } {
    const newShardLiquidity = shard.totalLiquidityUSD + depositAmountUSD;
    const newTotalLiquidity = totalLiquidity + depositAmountUSD;
    const newShare = (newShardLiquidity / newTotalLiquidity) * 100;

    // Check if deposit would create over-concentration
    if (newShare > 50) {
      return {
        valid: false,
        reason: `Deposit would create over-concentration (${newShare.toFixed(2)}% of total liquidity)`,
      };
    }

    // Check if shard is already largest
    if (shard.shareOfTotalLiquidity > 40) {
      return {
        valid: false,
        reason: `Shard already holds ${shard.shareOfTotalLiquidity.toFixed(2)}% of liquidity`,
      };
    }

    return {
      valid: true,
      reason: 'Deposit acceptable',
    };
  }

  /**
   * Get liquidity routing recommendation for a specific deposit
   */
  async getLiquidityRouting(
    tokenPair: { tokenA: PublicKey; tokenB: PublicKey },
    shards: any[],
    depositAmountUSD: number
  ): Promise<LiquidityRecommendation> {
    const strategy = await this.calculateFillupStrategy(tokenPair, shards, depositAmountUSD);
    
    if (strategy.recommendations.length === 0) {
      throw new Error('No valid liquidity routing found');
    }

    // Return the first (primary) recommendation
    const recommendation = strategy.recommendations[0];

    // Validate the recommendation
    const validation = this.validateLiquidityDeposit(
      recommendation.targetShard,
      depositAmountUSD,
      strategy.totalLiquidity
    );

    if (!validation.valid) {
      console.warn(`Warning: ${validation.reason}`);
    }

    return recommendation;
  }

  /**
   * Get comprehensive liquidity distribution report
   */
  async getLiquidityDistribution(
    tokenPair: { tokenA: PublicKey; tokenB: PublicKey },
    shards: any[]
  ): Promise<{
    shards: ShardLiquidity[];
    totalLiquidity: number;
    averageLiquidity: number;
    smallestShards: ShardLiquidity[];
    largestShards: ShardLiquidity[];
    isBalanced: boolean;
  }> {
    const shardLiquidity = await this.getShardLiquidity(tokenPair, shards);
    
    const totalLiquidity = shardLiquidity.reduce((sum, s) => sum + s.totalLiquidityUSD, 0);
    const averageLiquidity = totalLiquidity / shardLiquidity.length;
    
    const smallestShards = this.identifySmallestShards(shardLiquidity);
    const largestShards = [...shardLiquidity]
      .sort((a, b) => b.tokenA.reserve - a.tokenA.reserve)
      .slice(0, Math.min(3, shardLiquidity.length));
    
    // Check if distribution is balanced (no shard > 40% of total)
    const isBalanced = shardLiquidity.every(s => s.shareOfTotalLiquidity <= 40);

    return {
      shards: shardLiquidity,
      totalLiquidity,
      averageLiquidity,
      smallestShards,
      largestShards,
      isBalanced,
    };
  }
}
