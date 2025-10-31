"use strict";
/**
 * SAMM Router Service - Main Entry Point
 * Starts the router service with REST API
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RouterService = void 0;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const web3_js_1 = require("@solana/web3.js");
const RouterService_1 = require("./services/RouterService");
Object.defineProperty(exports, "RouterService", { enumerable: true, get: function () { return RouterService_1.RouterService; } });
const routes_1 = require("./api/routes");
const dotenv = __importStar(require("dotenv"));
// Load environment variables
dotenv.config();
// Configuration
const PORT = parseInt(process.env.PORT || '3000');
const RPC_ENDPOINT = process.env.RPC_ENDPOINT || 'https://api.devnet.solana.com';
const PROGRAM_ID = process.env.PROGRAM_ID || '6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z';
const REFRESH_INTERVAL = parseInt(process.env.REFRESH_INTERVAL || '10000');
const C_THRESHOLD = parseFloat(process.env.C_THRESHOLD || '0.0104');
const ENABLE_CACHE = process.env.ENABLE_CACHE === 'true';
const CACHE_TTL = parseInt(process.env.CACHE_TTL || '30000');
const MAX_SHARDS_PER_PAIR = parseInt(process.env.MAX_SHARDS_PER_PAIR || '100');
const DEPLOYMENT_FILE = process.env.DEPLOYMENT_FILE;
async function main() {
    console.log('='.repeat(60));
    console.log('SAMM Router Service');
    console.log('='.repeat(60));
    console.log('');
    // Create router configuration
    const config = {
        rpcEndpoint: RPC_ENDPOINT,
        programId: new web3_js_1.PublicKey(PROGRAM_ID),
        refreshInterval: REFRESH_INTERVAL,
        cThreshold: C_THRESHOLD,
        enableCache: ENABLE_CACHE,
        cacheTTL: CACHE_TTL,
        maxShardsPerPair: MAX_SHARDS_PER_PAIR
    };
    console.log('Configuration:');
    console.log(`  RPC Endpoint: ${config.rpcEndpoint}`);
    console.log(`  Program ID: ${config.programId.toBase58()}`);
    console.log(`  Refresh Interval: ${config.refreshInterval}ms`);
    console.log(`  C-Threshold: ${config.cThreshold}`);
    console.log(`  Cache Enabled: ${config.enableCache}`);
    console.log(`  Cache TTL: ${config.cacheTTL}ms`);
    console.log(`  Max Shards Per Pair: ${config.maxShardsPerPair}`);
    console.log('');
    // Create router service
    const routerService = new RouterService_1.RouterService(config);
    // Set up event listeners
    setupEventListeners(routerService);
    // Start router service (skip initial discovery for faster startup)
    const skipDiscovery = true;
    await routerService.start(skipDiscovery);
    // Load shards from deployment file if provided
    if (DEPLOYMENT_FILE) {
        console.log(`Loading shards from: ${DEPLOYMENT_FILE}`);
        const fs = await Promise.resolve().then(() => __importStar(require('fs')));
        const deploymentData = JSON.parse(fs.readFileSync(DEPLOYMENT_FILE, 'utf8'));
        const loaded = await routerService.loadShardsFromDeployment(deploymentData);
        console.log(`✓ Loaded ${loaded} shards from deployment file`);
    }
    // Create Express app
    const app = (0, express_1.default)();
    // Middleware
    app.use((0, cors_1.default)());
    app.use(express_1.default.json());
    // Request logging middleware
    app.use((req, res, next) => {
        const start = Date.now();
        res.on('finish', () => {
            const duration = Date.now() - start;
            console.log(`${req.method} ${req.path} - ${res.statusCode} (${duration}ms)`);
        });
        next();
    });
    // API routes
    app.use('/api', (0, routes_1.createRoutes)(routerService));
    // Root endpoint
    app.get('/', (req, res) => {
        res.json({
            service: 'SAMM Router Service',
            version: '1.0.0',
            status: 'running',
            endpoints: {
                health: '/api/health',
                stats: '/api/stats',
                shards: '/api/shards',
                route: 'POST /api/route',
                validate: 'POST /api/validate'
            }
        });
    });
    // Error handling middleware
    app.use((err, req, res, next) => {
        console.error('Unhandled error:', err);
        res.status(500).json({
            success: false,
            error: 'Internal server error'
        });
    });
    // Start HTTP server
    const server = app.listen(PORT, () => {
        console.log('');
        console.log('='.repeat(60));
        console.log(`Router Service API listening on port ${PORT}`);
        console.log(`API Base URL: http://localhost:${PORT}/api`);
        console.log('='.repeat(60));
        console.log('');
        console.log('Available endpoints:');
        console.log(`  GET  /api/health                          - Health check`);
        console.log(`  GET  /api/stats                           - Router statistics`);
        console.log(`  GET  /api/shards                          - Get all shards`);
        console.log(`  GET  /api/shards/:shardId                 - Get specific shard`);
        console.log(`  GET  /api/shards/pair/:tokenA/:tokenB     - Get shards for token pair`);
        console.log(`  GET  /api/shards/smallest/:tokenA/:tokenB/:inputToken - Get smallest shards`);
        console.log(`  POST /api/route                           - Route a trade`);
        console.log(`  POST /api/validate                        - Validate shard for trade`);
        console.log(`  POST /api/cache/clear                     - Clear router cache`);
        console.log(`  GET  /api/config                          - Get router configuration`);
        console.log('');
    });
    // Graceful shutdown
    process.on('SIGINT', async () => {
        console.log('');
        console.log('Shutting down gracefully...');
        server.close(() => {
            console.log('HTTP server closed');
        });
        routerService.stop();
        process.exit(0);
    });
    process.on('SIGTERM', async () => {
        console.log('');
        console.log('Shutting down gracefully...');
        server.close(() => {
            console.log('HTTP server closed');
        });
        routerService.stop();
        process.exit(0);
    });
}
/**
 * Set up event listeners for router service
 */
function setupEventListeners(routerService) {
    routerService.on('router:started', () => {
        console.log('✓ Router service started');
    });
    routerService.on('router:stopped', () => {
        console.log('✓ Router service stopped');
    });
    routerService.on('discovery:complete', (count) => {
        console.log(`✓ Shard discovery complete: ${count} shards found`);
    });
    routerService.on('shard:added', (event) => {
        console.log(`✓ Shard added: ${event.shardId}`);
    });
    routerService.on('shard:updated', (event) => {
        console.log(`✓ Shard updated: ${event.shardId}`);
    });
    routerService.on('shard:removed', (event) => {
        console.log(`✓ Shard removed: ${event.shardId}`);
    });
    routerService.on('route:success', (data) => {
        console.log(`✓ Trade routed to shard: ${data.decision.shard.id} (${data.routingTime}ms)`);
    });
    routerService.on('route:cache-hit', (tradeRequest) => {
        console.log(`✓ Cache hit for trade routing`);
    });
    routerService.on('route:no-shards', (tradeRequest) => {
        console.log(`⚠ No shards found for token pair`);
    });
    routerService.on('route:no-suitable-shard', (tradeRequest) => {
        console.log(`⚠ No suitable shard found for trade`);
    });
    routerService.on('route:error', (data) => {
        console.error(`✗ Error routing trade:`, data.error);
    });
    routerService.on('error', (error) => {
        console.error(`✗ Router service error:`, error);
    });
}
// Start the service
main().catch((error) => {
    console.error('Fatal error starting router service:', error);
    process.exit(1);
});
__exportStar(require("./types/shard"), exports);
__exportStar(require("./services/ShardDiscovery"), exports);
__exportStar(require("./services/ShardSelector"), exports);
//# sourceMappingURL=index.js.map