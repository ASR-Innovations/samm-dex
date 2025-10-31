"use strict";
/**
 * Router Service REST API Routes
 * Provides HTTP endpoints for shard discovery and trade routing
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRoutes = createRoutes;
const express_1 = require("express");
const web3_js_1 = require("@solana/web3.js");
function createRoutes(routerService) {
    const router = (0, express_1.Router)();
    /**
     * GET /health
     * Health check endpoint
     */
    router.get('/health', (req, res) => {
        res.json({
            status: 'healthy',
            timestamp: Date.now(),
            service: 'samm-router'
        });
    });
    /**
     * GET /stats
     * Get router statistics
     */
    router.get('/stats', (req, res) => {
        try {
            const stats = routerService.getStats();
            res.json({
                success: true,
                data: stats
            });
        }
        catch (error) {
            res.status(500).json({
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            });
        }
    });
    /**
     * GET /shards
     * Get all shards or filter by criteria
     */
    router.get('/shards', (req, res) => {
        try {
            const filter = {};
            // Parse query parameters
            if (req.query.tokenA && req.query.tokenB) {
                filter.tokenPair = {
                    tokenA: new web3_js_1.PublicKey(req.query.tokenA),
                    tokenB: new web3_js_1.PublicKey(req.query.tokenB)
                };
            }
            if (req.query.minLiquidity) {
                filter.minLiquidity = BigInt(req.query.minLiquidity);
            }
            if (req.query.status) {
                filter.status = req.query.status;
            }
            if (req.query.minTps) {
                filter.minTps = parseFloat(req.query.minTps);
            }
            if (req.query.sortBy) {
                filter.sortBy = req.query.sortBy;
            }
            if (req.query.sortDirection) {
                filter.sortDirection = req.query.sortDirection;
            }
            const shards = routerService.findShards(filter);
            res.json({
                success: true,
                data: {
                    shards: shards.map(serializeShard),
                    count: shards.length
                }
            });
        }
        catch (error) {
            res.status(500).json({
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            });
        }
    });
    /**
     * GET /shards/:shardId
     * Get specific shard by ID
     */
    router.get('/shards/:shardId', (req, res) => {
        try {
            const { shardId } = req.params;
            const shard = routerService.getShard(shardId);
            if (!shard) {
                return res.status(404).json({
                    success: false,
                    error: 'Shard not found'
                });
            }
            res.json({
                success: true,
                data: serializeShard(shard)
            });
        }
        catch (error) {
            res.status(500).json({
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            });
        }
    });
    /**
     * GET /shards/pair/:tokenA/:tokenB
     * Get shards for a specific token pair
     */
    router.get('/shards/pair/:tokenA/:tokenB', (req, res) => {
        try {
            const { tokenA, tokenB } = req.params;
            const tokenPair = {
                tokenA: new web3_js_1.PublicKey(tokenA),
                tokenB: new web3_js_1.PublicKey(tokenB)
            };
            const shards = routerService.getShardsForTokenPair(tokenPair);
            res.json({
                success: true,
                data: {
                    tokenPair: {
                        tokenA: tokenA,
                        tokenB: tokenB
                    },
                    shards: shards.map(serializeShard),
                    count: shards.length
                }
            });
        }
        catch (error) {
            res.status(500).json({
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            });
        }
    });
    /**
     * GET /shards/smallest/:tokenA/:tokenB/:inputToken
     * Get smallest shards for a token pair
     */
    router.get('/shards/smallest/:tokenA/:tokenB/:inputToken', (req, res) => {
        try {
            const { tokenA, tokenB, inputToken } = req.params;
            const tokenPair = {
                tokenA: new web3_js_1.PublicKey(tokenA),
                tokenB: new web3_js_1.PublicKey(tokenB)
            };
            const inputTokenPubkey = new web3_js_1.PublicKey(inputToken);
            const shards = routerService.getSmallestShards(tokenPair, inputTokenPubkey);
            res.json({
                success: true,
                data: {
                    tokenPair: {
                        tokenA: tokenA,
                        tokenB: tokenB
                    },
                    inputToken: inputToken,
                    shards: shards.map(serializeShard),
                    count: shards.length
                }
            });
        }
        catch (error) {
            res.status(500).json({
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            });
        }
    });
    /**
     * POST /route
     * Route a trade to optimal shard
     */
    router.post('/route', async (req, res) => {
        try {
            const { tokenA, tokenB, inputToken, inputAmount, minOutputAmount, trader } = req.body;
            // Validate required fields
            if (!tokenA || !tokenB || !inputToken || !inputAmount || !trader) {
                return res.status(400).json({
                    success: false,
                    error: 'Missing required fields: tokenA, tokenB, inputToken, inputAmount, trader'
                });
            }
            // Build trade request
            const tradeRequest = {
                tokenPair: {
                    tokenA: new web3_js_1.PublicKey(tokenA),
                    tokenB: new web3_js_1.PublicKey(tokenB)
                },
                inputToken: new web3_js_1.PublicKey(inputToken),
                inputAmount: BigInt(inputAmount),
                minOutputAmount: minOutputAmount ? BigInt(minOutputAmount) : BigInt(0),
                trader: new web3_js_1.PublicKey(trader)
            };
            // Route the trade
            const decision = await routerService.routeTrade(tradeRequest);
            if (!decision) {
                return res.status(404).json({
                    success: false,
                    error: 'No suitable shard found for trade'
                });
            }
            res.json({
                success: true,
                data: {
                    shard: serializeShard(decision.shard),
                    reason: decision.reason,
                    expectedOutput: decision.expectedOutput.toString(),
                    estimatedFee: decision.estimatedFee.toString(),
                    priceImpact: decision.priceImpact,
                    satisfiesCThreshold: decision.satisfiesCThreshold,
                    alternatives: decision.alternatives?.map(serializeShard)
                }
            });
        }
        catch (error) {
            res.status(500).json({
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            });
        }
    });
    /**
     * POST /validate
     * Validate if a shard can handle a trade
     */
    router.post('/validate', (req, res) => {
        try {
            const { shardId, inputAmount, inputToken } = req.body;
            if (!shardId || !inputAmount || !inputToken) {
                return res.status(400).json({
                    success: false,
                    error: 'Missing required fields: shardId, inputAmount, inputToken'
                });
            }
            const validation = routerService.validateShardForTrade(shardId, BigInt(inputAmount), new web3_js_1.PublicKey(inputToken));
            res.json({
                success: true,
                data: validation
            });
        }
        catch (error) {
            res.status(500).json({
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            });
        }
    });
    /**
     * POST /cache/clear
     * Clear router cache
     */
    router.post('/cache/clear', (req, res) => {
        try {
            routerService.clearCache();
            res.json({
                success: true,
                message: 'Cache cleared successfully'
            });
        }
        catch (error) {
            res.status(500).json({
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            });
        }
    });
    /**
     * GET /config
     * Get current router configuration
     */
    router.get('/config', (req, res) => {
        try {
            const config = routerService.getConfig();
            res.json({
                success: true,
                data: {
                    rpcEndpoint: config.rpcEndpoint,
                    programId: config.programId.toBase58(),
                    refreshInterval: config.refreshInterval,
                    cThreshold: config.cThreshold,
                    enableCache: config.enableCache,
                    cacheTTL: config.cacheTTL,
                    maxShardsPerPair: config.maxShardsPerPair
                }
            });
        }
        catch (error) {
            res.status(500).json({
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            });
        }
    });
    /**
     * POST /shards/load
     * Load shards from deployment data
     */
    router.post('/shards/load', async (req, res) => {
        try {
            const deploymentData = req.body;
            if (!deploymentData || !deploymentData.pools) {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid deployment data: missing pools array'
                });
            }
            const loaded = await routerService.loadShardsFromDeployment(deploymentData);
            res.json({
                success: true,
                data: {
                    loaded,
                    totalShards: routerService.getStats().totalShards
                },
                message: `Loaded ${loaded} shards from deployment data`
            });
        }
        catch (error) {
            res.status(500).json({
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            });
        }
    });
    return router;
}
/**
 * Serialize shard for JSON response
 */
function serializeShard(shard) {
    return {
        id: shard.id,
        address: shard.address.toBase58(),
        tokenPair: {
            tokenA: shard.tokenPair.tokenA.toBase58(),
            tokenB: shard.tokenPair.tokenB.toBase58(),
            tokenASymbol: shard.tokenPair.tokenASymbol,
            tokenBSymbol: shard.tokenPair.tokenBSymbol
        },
        reserves: {
            tokenA: shard.reserves.tokenA.toString(),
            tokenB: shard.reserves.tokenB.toString(),
            poolTokenSupply: shard.reserves.poolTokenSupply.toString(),
            timestamp: shard.reserves.timestamp
        },
        metrics: {
            totalTransactions: shard.metrics.totalTransactions,
            tps: shard.metrics.tps,
            volumeUSD: shard.metrics.volumeUSD,
            feesCollected: shard.metrics.feesCollected.toString(),
            avgTradeSize: shard.metrics.avgTradeSize.toString(),
            utilizationRate: shard.metrics.utilizationRate,
            price: shard.metrics.price
        },
        fees: shard.fees ? {
            feeNumerator: shard.fees.feeNumerator,
            feeDenominator: shard.fees.feeDenominator,
            beta1: shard.fees.beta1,
            rmin: shard.fees.rmin,
            rmax: shard.fees.rmax,
            cThreshold: shard.fees.cThreshold
        } : null,
        lastUpdated: shard.lastUpdated,
        status: shard.status
    };
}
//# sourceMappingURL=routes.js.map