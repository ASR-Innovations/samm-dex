"use strict";
/**
 * SAMM Router Service
 * Main service that coordinates shard discovery, selection, and trade routing
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.RouterService = void 0;
const web3_js_1 = require("@solana/web3.js");
const ShardDiscovery_1 = require("./ShardDiscovery");
const ShardSelector_1 = require("./ShardSelector");
const events_1 = require("events");
class RouterService extends events_1.EventEmitter {
    constructor(config) {
        super();
        this.config = config;
        this.connection = new web3_js_1.Connection(config.rpcEndpoint, 'confirmed');
        // Initialize services
        this.discoveryService = new ShardDiscovery_1.ShardDiscoveryService(this.connection, config.programId, config.refreshInterval);
        this.selectorService = new ShardSelector_1.ShardSelectorService(config.cThreshold);
        // Initialize cache
        this.cache = new Map();
        // Initialize stats
        this.stats = {
            totalRoutes: 0,
            totalCacheHits: 0,
            routingTimes: []
        };
        // Set up event forwarding from discovery service
        this.setupEventForwarding();
    }
    /**
     * Start the router service
     */
    async start(skipInitialDiscovery = false) {
        console.log('Starting SAMM Router Service...');
        await this.discoveryService.start(skipInitialDiscovery);
        // Set up cache cleanup if enabled
        if (this.config.enableCache) {
            this.setupCacheCleanup();
        }
        console.log('SAMM Router Service started successfully');
        this.emit('router:started');
    }
    /**
     * Stop the router service
     */
    stop() {
        console.log('Stopping SAMM Router Service...');
        this.discoveryService.stop();
        this.cache.clear();
        console.log('SAMM Router Service stopped');
        this.emit('router:stopped');
    }
    /**
     * Route a trade to the optimal shard
     * @param tradeRequest Trade parameters
     * @returns Routing decision or null if no suitable shard found
     */
    async routeTrade(tradeRequest) {
        const startTime = Date.now();
        try {
            // Check cache if enabled
            if (this.config.enableCache) {
                const cached = this.getCachedRoute(tradeRequest);
                if (cached) {
                    this.stats.totalCacheHits++;
                    this.emit('route:cache-hit', tradeRequest);
                    return cached;
                }
            }
            // Get available shards for token pair
            const shards = this.discoveryService.getShardsForTokenPair(tradeRequest.tokenPair);
            if (shards.length === 0) {
                console.log('No shards found for token pair');
                this.emit('route:no-shards', tradeRequest);
                return null;
            }
            // Select optimal shard
            const decision = this.selectorService.selectShard(shards, tradeRequest);
            if (!decision) {
                console.log('No suitable shard found for trade');
                this.emit('route:no-suitable-shard', tradeRequest);
                return null;
            }
            // Cache the decision if enabled
            if (this.config.enableCache) {
                this.cacheRoute(tradeRequest, decision);
            }
            // Update stats
            this.stats.totalRoutes++;
            const routingTime = Date.now() - startTime;
            this.stats.routingTimes.push(routingTime);
            // Keep only last 1000 routing times
            if (this.stats.routingTimes.length > 1000) {
                this.stats.routingTimes.shift();
            }
            this.emit('route:success', { tradeRequest, decision, routingTime });
            return decision;
        }
        catch (error) {
            console.error('Error routing trade:', error);
            this.emit('route:error', { tradeRequest, error });
            throw error;
        }
    }
    /**
     * Get all available shards
     * @returns Array of all shards
     */
    getAllShards() {
        return this.discoveryService.getAllShards();
    }
    /**
     * Get shards for a specific token pair
     * @param tokenPair Token pair to query
     * @returns Array of shards for the token pair
     */
    getShardsForTokenPair(tokenPair) {
        return this.discoveryService.getShardsForTokenPair(tokenPair);
    }
    /**
     * Find shards matching filter criteria
     * @param filter Filter criteria
     * @returns Array of matching shards
     */
    findShards(filter) {
        return this.discoveryService.findShards(filter);
    }
    /**
     * Get shard by ID
     * @param shardId Shard identifier
     * @returns Shard or undefined if not found
     */
    getShard(shardId) {
        return this.discoveryService.getShard(shardId);
    }
    /**
     * Get router statistics
     * @returns Router statistics
     */
    getStats() {
        const discoveryStats = this.discoveryService.getStats();
        const avgRoutingTime = this.stats.routingTimes.length > 0
            ? this.stats.routingTimes.reduce((a, b) => a + b, 0) / this.stats.routingTimes.length
            : 0;
        const cacheHitRate = this.stats.totalRoutes > 0
            ? (this.stats.totalCacheHits / this.stats.totalRoutes) * 100
            : 0;
        return {
            totalShards: discoveryStats.totalShards,
            totalTokenPairs: discoveryStats.totalTokenPairs,
            totalRoutes: this.stats.totalRoutes,
            avgRoutingTime,
            cacheHitRate,
            lastUpdate: Date.now()
        };
    }
    /**
     * Get smallest shards for a token pair
     * @param tokenPair Token pair to query
     * @param inputToken Input token mint address
     * @returns Array of smallest shards sorted by size
     */
    getSmallestShards(tokenPair, inputToken) {
        const shards = this.getShardsForTokenPair(tokenPair);
        return this.selectorService.getSortedShardsBySize(shards, inputToken);
    }
    /**
     * Validate if a shard can handle a trade
     * @param shardId Shard identifier
     * @param inputAmount Trade input amount
     * @param inputToken Input token mint address
     * @returns Validation result
     */
    validateShardForTrade(shardId, inputAmount, inputToken) {
        const shard = this.getShard(shardId);
        if (!shard) {
            return {
                valid: false,
                reason: 'Shard not found'
            };
        }
        return this.selectorService.validateShardCapacity(shard, inputAmount, inputToken);
    }
    /**
     * Get cached route for a trade request
     */
    getCachedRoute(tradeRequest) {
        const cacheKey = this.getCacheKey(tradeRequest);
        const cached = this.cache.get(cacheKey);
        if (!cached) {
            return null;
        }
        // Check if cache entry is still valid
        const age = Date.now() - cached.shard.lastUpdated;
        if (age > this.config.cacheTTL) {
            this.cache.delete(cacheKey);
            return null;
        }
        return cached;
    }
    /**
     * Cache a routing decision
     */
    cacheRoute(tradeRequest, decision) {
        const cacheKey = this.getCacheKey(tradeRequest);
        this.cache.set(cacheKey, decision);
    }
    /**
     * Generate cache key for a trade request
     */
    getCacheKey(tradeRequest) {
        return `${tradeRequest.tokenPair.tokenA.toBase58()}-${tradeRequest.tokenPair.tokenB.toBase58()}-${tradeRequest.inputToken.toBase58()}-${tradeRequest.inputAmount.toString()}`;
    }
    /**
     * Set up cache cleanup interval
     */
    setupCacheCleanup() {
        setInterval(() => {
            const now = Date.now();
            const keysToDelete = [];
            for (const [key, decision] of this.cache.entries()) {
                const age = now - decision.shard.lastUpdated;
                if (age > this.config.cacheTTL) {
                    keysToDelete.push(key);
                }
            }
            for (const key of keysToDelete) {
                this.cache.delete(key);
            }
            if (keysToDelete.length > 0) {
                console.log(`Cleaned up ${keysToDelete.length} expired cache entries`);
            }
        }, this.config.cacheTTL);
    }
    /**
     * Set up event forwarding from discovery service
     */
    setupEventForwarding() {
        // Forward discovery events
        this.discoveryService.on('shard:added', (event) => {
            this.emit('shard:added', event);
        });
        this.discoveryService.on('shard:updated', (event) => {
            this.emit('shard:updated', event);
            // Invalidate cache entries for this shard
            this.invalidateCacheForShard(event.shardId);
        });
        this.discoveryService.on('shard:removed', (event) => {
            this.emit('shard:removed', event);
            // Invalidate cache entries for this shard
            this.invalidateCacheForShard(event.shardId);
        });
        this.discoveryService.on('discovery:complete', (count) => {
            this.emit('discovery:complete', count);
        });
        this.discoveryService.on('error', (error) => {
            this.emit('error', error);
        });
    }
    /**
     * Invalidate cache entries for a specific shard
     */
    invalidateCacheForShard(shardId) {
        const keysToDelete = [];
        for (const [key, decision] of this.cache.entries()) {
            if (decision.shard.id === shardId) {
                keysToDelete.push(key);
            }
        }
        for (const key of keysToDelete) {
            this.cache.delete(key);
        }
    }
    /**
     * Clear all cached routes
     */
    clearCache() {
        this.cache.clear();
        console.log('Router cache cleared');
    }
    /**
     * Update router configuration
     */
    updateConfig(partialConfig) {
        this.config = { ...this.config, ...partialConfig };
        if (partialConfig.cThreshold !== undefined) {
            this.selectorService.setCThreshold(partialConfig.cThreshold);
        }
        console.log('Router configuration updated');
        this.emit('config:updated', this.config);
    }
    /**
     * Get current configuration
     */
    getConfig() {
        return { ...this.config };
    }
    /**
     * Load shards from deployment data
     */
    async loadShardsFromDeployment(deploymentData) {
        return await this.discoveryService.loadShardsFromDeployment(deploymentData);
    }
}
exports.RouterService = RouterService;
//# sourceMappingURL=RouterService.js.map