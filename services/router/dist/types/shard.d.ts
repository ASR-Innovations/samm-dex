/**
 * SAMM Shard Types and Interfaces
 * Defines data structures for shard discovery, monitoring, and routing
 */
import { PublicKey } from '@solana/web3.js';
/**
 * Represents a SAMM shard (liquidity pool)
 */
export interface Shard {
    /** Unique identifier for the shard */
    id: string;
    /** Program address of the shard */
    address: PublicKey;
    /** Token pair information */
    tokenPair: TokenPair;
    /** Current reserves in the shard */
    reserves: ShardReserves;
    /** Shard metrics and statistics */
    metrics: ShardMetrics;
    /** Fee configuration */
    fees: FeeConfig;
    /** Last update timestamp */
    lastUpdated: number;
    /** Shard status */
    status: ShardStatus;
}
/**
 * Token pair definition
 */
export interface TokenPair {
    /** Token A mint address */
    tokenA: PublicKey;
    /** Token B mint address */
    tokenB: PublicKey;
    /** Token A symbol (optional) */
    tokenASymbol?: string;
    /** Token B symbol (optional) */
    tokenBSymbol?: string;
}
/**
 * Shard reserve amounts
 */
export interface ShardReserves {
    /** Reserve amount of token A (RA) */
    tokenA: bigint;
    /** Reserve amount of token B (RB) */
    tokenB: bigint;
    /** Total pool token supply (RS) */
    poolTokenSupply: bigint;
    /** Timestamp of last reserve update */
    timestamp: number;
}
/**
 * Shard performance metrics
 */
export interface ShardMetrics {
    /** Total transaction count */
    totalTransactions: number;
    /** Transactions per second (current epoch) */
    tps: number;
    /** Total volume in USD (current epoch) */
    volumeUSD: number;
    /** Total fees collected */
    feesCollected: bigint;
    /** Average trade size */
    avgTradeSize: bigint;
    /** Liquidity utilization percentage */
    utilizationRate: number;
    /** Price (marginal price = RB/RA) */
    price: number;
}
/**
 * Fee configuration for SAMM
 */
export interface FeeConfig {
    /** Base fee numerator */
    feeNumerator: number;
    /** Base fee denominator */
    feeDenominator: number;
    /** SAMM parameter β1 (scaled) */
    beta1: number;
    /** SAMM parameter rmin (scaled) */
    rmin: number;
    /** SAMM parameter rmax (scaled) */
    rmax: number;
    /** c-threshold for non-splitting property */
    cThreshold: number;
}
/**
 * Shard status enumeration
 */
export declare enum ShardStatus {
    ACTIVE = "active",
    INACTIVE = "inactive",
    REBALANCING = "rebalancing",
    CREATING = "creating",
    REMOVING = "removing",
    ERROR = "error"
}
/**
 * Routing decision result
 */
export interface RoutingDecision {
    /** Selected shard for the trade */
    shard: Shard;
    /** Reason for selection */
    reason: string;
    /** Expected output amount */
    expectedOutput: bigint;
    /** Estimated fee */
    estimatedFee: bigint;
    /** Price impact percentage */
    priceImpact: number;
    /** Whether trade satisfies c-threshold */
    satisfiesCThreshold: boolean;
    /** Alternative shards (if any) */
    alternatives?: Shard[];
}
/**
 * Trade request parameters
 */
export interface TradeRequest {
    /** Token pair to trade */
    tokenPair: TokenPair;
    /** Input token (tokenA or tokenB) */
    inputToken: PublicKey;
    /** Input amount */
    inputAmount: bigint;
    /** Minimum output amount (slippage tolerance) */
    minOutputAmount: bigint;
    /** Trader's public key */
    trader: PublicKey;
    /** Optional: preferred shard */
    preferredShard?: string;
}
/**
 * Shard discovery filter
 */
export interface ShardFilter {
    /** Filter by token pair */
    tokenPair?: TokenPair;
    /** Filter by minimum liquidity */
    minLiquidity?: bigint;
    /** Filter by status */
    status?: ShardStatus;
    /** Filter by minimum TPS */
    minTps?: number;
    /** Sort order */
    sortBy?: 'liquidity' | 'tps' | 'volume' | 'fees';
    /** Sort direction */
    sortDirection?: 'asc' | 'desc';
}
/**
 * Shard update event
 */
export interface ShardUpdateEvent {
    /** Shard ID */
    shardId: string;
    /** Event type */
    type: 'created' | 'updated' | 'removed' | 'rebalanced';
    /** Event timestamp */
    timestamp: number;
    /** Event data */
    data: any;
}
/**
 * Router configuration
 */
export interface RouterConfig {
    /** Solana RPC endpoint */
    rpcEndpoint: string;
    /** SAMM program ID */
    programId: PublicKey;
    /** Refresh interval for shard data (ms) */
    refreshInterval: number;
    /** c-threshold value (default: 0.0104) */
    cThreshold: number;
    /** Enable caching */
    enableCache: boolean;
    /** Cache TTL (ms) */
    cacheTTL: number;
    /** Maximum shards to track per token pair */
    maxShardsPerPair: number;
}
/**
 * Router statistics
 */
export interface RouterStats {
    /** Total shards tracked */
    totalShards: number;
    /** Total token pairs */
    totalTokenPairs: number;
    /** Total routes served */
    totalRoutes: number;
    /** Average routing time (ms) */
    avgRoutingTime: number;
    /** Cache hit rate */
    cacheHitRate: number;
    /** Last update timestamp */
    lastUpdate: number;
}
//# sourceMappingURL=shard.d.ts.map