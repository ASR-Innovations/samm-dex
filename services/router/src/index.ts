/**
 * SAMM Router Service - Main Entry Point
 * Starts the router service with REST API
 */

import express from 'express';
import cors from 'cors';
import { PublicKey } from '@solana/web3.js';
import { RouterService } from './services/RouterService';
import { RouterConfig } from './types/shard';
import { createRoutes } from './api/routes';
import * as dotenv from 'dotenv';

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
  const config: RouterConfig = {
    rpcEndpoint: RPC_ENDPOINT,
    programId: new PublicKey(PROGRAM_ID),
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
  const routerService = new RouterService(config);

  // Set up event listeners
  setupEventListeners(routerService);

  // Start router service (skip initial discovery for faster startup)
  const skipDiscovery = true;
  await routerService.start(skipDiscovery);
  
  // Load shards from deployment file if provided
  if (DEPLOYMENT_FILE) {
    console.log(`Loading shards from: ${DEPLOYMENT_FILE}`);
    const fs = await import('fs');
    const deploymentData = JSON.parse(fs.readFileSync(DEPLOYMENT_FILE, 'utf8'));
    
    const loaded = await routerService.loadShardsFromDeployment(deploymentData);
    console.log(`✓ Loaded ${loaded} shards from deployment file`);
  }

  // Create Express app
  const app = express();

  // Middleware
  app.use(cors());
  app.use(express.json());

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
  app.use('/api', createRoutes(routerService));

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
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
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
function setupEventListeners(routerService: RouterService) {
  routerService.on('router:started', () => {
    console.log('✓ Router service started');
  });

  routerService.on('router:stopped', () => {
    console.log('✓ Router service stopped');
  });

  routerService.on('discovery:complete', (count: number) => {
    console.log(`✓ Shard discovery complete: ${count} shards found`);
  });

  routerService.on('shard:added', (event: any) => {
    console.log(`✓ Shard added: ${event.shardId}`);
  });

  routerService.on('shard:updated', (event: any) => {
    console.log(`✓ Shard updated: ${event.shardId}`);
  });

  routerService.on('shard:removed', (event: any) => {
    console.log(`✓ Shard removed: ${event.shardId}`);
  });

  routerService.on('route:success', (data: any) => {
    console.log(`✓ Trade routed to shard: ${data.decision.shard.id} (${data.routingTime}ms)`);
  });

  routerService.on('route:cache-hit', (tradeRequest: any) => {
    console.log(`✓ Cache hit for trade routing`);
  });

  routerService.on('route:no-shards', (tradeRequest: any) => {
    console.log(`⚠ No shards found for token pair`);
  });

  routerService.on('route:no-suitable-shard', (tradeRequest: any) => {
    console.log(`⚠ No suitable shard found for trade`);
  });

  routerService.on('route:error', (data: any) => {
    console.error(`✗ Error routing trade:`, data.error);
  });

  routerService.on('error', (error: any) => {
    console.error(`✗ Router service error:`, error);
  });
}

// Start the service
main().catch((error) => {
  console.error('Fatal error starting router service:', error);
  process.exit(1);
});

// Export for testing
export { RouterService };
export * from './types/shard';
export * from './services/ShardDiscovery';
export * from './services/ShardSelector';