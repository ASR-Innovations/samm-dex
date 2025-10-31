/**
 * SAMM Router Service
 * Main service that coordinates shard discovery, selection, and trade routing
 */
import { PublicKey } from '@solana/web3.js';
import { RouterConfig, TradeRequest, RoutingDecision, TokenPair, Shard, ShardFilter, RouterStats } from '../types/shard';
import { EventEmitter } from 'events';
export declare class RouterService extends EventEmitter {
    private connection;
    private config;
    private discoveryService;
    private selectorService;
    private cache;
    private stats;
    constructor(config: RouterConfig);
    /**
     * Start the router service
     */
    start(skipInitialDiscovery?: boolean): Promise<void>;
    /**
     * Stop the router service
     */
    stop(): void;
    /**
     * Route a trade to the optimal shard
     * @param tradeRequest Trade parameters
     * @returns Routing decision or null if no suitable shard found
     */
    routeTrade(tradeRequest: TradeRequest): Promise<RoutingDecision | null>;
    /**
     * Get all available shards
     * @returns Array of all shards
     */
    getAllShards(): Shard[];
    /**
     * Get shards for a specific token pair
     * @param tokenPair Token pair to query
     * @returns Array of shards for the token pair
     */
    getShardsForTokenPair(tokenPair: TokenPair): Shard[];
    /**
     * Find shards matching filter criteria
     * @param filter Filter criteria
     * @returns Array of matching shards
     */
    findShards(filter: ShardFilter): Shard[];
    /**
     * Get shard by ID
     * @param shardId Shard identifier
     * @returns Shard or undefined if not found
     */
    getShard(shardId: string): Shard | undefined;
    /**
     * Get router statistics
     * @returns Router statistics
     */
    getStats(): RouterStats;
    /**
     * Get smallest shards for a token pair
     * @param tokenPair Token pair to query
     * @param inputToken Input token mint address
     * @returns Array of smallest shards sorted by size
     */
    getSmallestShards(tokenPair: TokenPair, inputToken: PublicKey): Shard[];
    /**
     * Validate if a shard can handle a trade
     * @param shardId Shard identifier
     * @param inputAmount Trade input amount
     * @param inputToken Input token mint address
     * @returns Validation result
     */
    validateShardForTrade(shardId: string, inputAmount: bigint, inputToken: PublicKey): {
        valid: boolean;
        reason: string;
    };
    /**
     * Get cached route for a trade request
     */
    private getCachedRoute;
    /**
     * Cache a routing decision
     */
    private cacheRoute;
    /**
     * Generate cache key for a trade request
     */
    private getCacheKey;
    /**
     * Set up cache cleanup interval
     */
    private setupCacheCleanup;
    /**
     * Set up event forwarding from discovery service
     */
    private setupEventForwarding;
    /**
     * Invalidate cache entries for a specific shard
     */
    private invalidateCacheForShard;
    /**
     * Clear all cached routes
     */
    clearCache(): void;
    /**
     * Update router configuration
     */
    updateConfig(partialConfig: Partial<RouterConfig>): void;
    /**
     * Get current configuration
     */
    getConfig(): RouterConfig;
    /**
     * Load shards from deployment data
     */
    loadShardsFromDeployment(deploymentData: any): Promise<number>;
}
//# sourceMappingURL=RouterService.d.ts.map