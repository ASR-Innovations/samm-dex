#!/usr/bin/env node

/**
 * Load Deployment Pools to Router
 * Loads pool data from deployment file into the router service
 */

const fs = require('fs');
const fetch = require('node-fetch');

const ROUTER_API_URL = process.env.ROUTER_API_URL || 'http://localhost:3000/api';

async function loadPoolsToRouter(deploymentFile) {
  console.log('='.repeat(80));
  console.log('Loading Pools to Router Service');
  console.log('='.repeat(80));
  console.log('');
  console.log(`Deployment file: ${deploymentFile}`);
  console.log(`Router API: ${ROUTER_API_URL}`);
  console.log('');

  // Read deployment data
  const deploymentData = JSON.parse(fs.readFileSync(deploymentFile, 'utf-8'));
  
  console.log(`Found ${deploymentData.pools.length} pools in deployment data`);
  console.log('');

  // Wait for router service
  console.log('⏳ Waiting for router service...');
  let ready = false;
  for (let i = 0; i < 30; i++) {
    try {
      const response = await fetch(`${ROUTER_API_URL}/health`);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch (error) {
      // Service not ready yet
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  if (!ready) {
    console.error('❌ Router service not ready');
    process.exit(1);
  }

  console.log('✅ Router service is ready');
  console.log('');

  // Load pools
  console.log('📤 Loading pools to router...');
  
  try {
    const response = await fetch(`${ROUTER_API_URL}/shards/load`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(deploymentData)
    });

    const result = await response.json();

    if (result.success) {
      console.log(`✅ ${result.message}`);
      console.log(`   Total shards in router: ${result.data.totalShards}`);
    } else {
      console.error(`❌ Failed to load pools: ${result.error}`);
      process.exit(1);
    }
  } catch (error) {
    console.error(`❌ Error loading pools:`, error.message);
    process.exit(1);
  }

  console.log('');

  // Get router stats
  try {
    const response = await fetch(`${ROUTER_API_URL}/stats`);
    const result = await response.json();

    if (result.success) {
      console.log('Router Statistics:');
      console.log(`  Total Shards: ${result.data.totalShards}`);
      console.log(`  Token Pairs: ${result.data.totalTokenPairs}`);
      console.log(`  Total Routes: ${result.data.totalRoutes}`);
      console.log(`  Cache Hits: ${result.data.totalCacheHits}`);
    }
  } catch (error) {
    console.warn('Could not fetch router stats');
  }

  console.log('');
  console.log('🎉 Pools loaded successfully!');
  console.log('');
  console.log('Next steps:');
  console.log('1. Test routing: npm run test-router');
  console.log('2. View shards: curl http://localhost:3000/api/shards');
  console.log('');
}

// Run if called directly
if (require.main === module) {
  const deploymentFile = process.argv[2];
  
  if (!deploymentFile) {
    console.error('Usage: node load-pools-to-router.js <deployment-file>');
    process.exit(1);
  }

  if (!fs.existsSync(deploymentFile)) {
    console.error(`Error: Deployment file not found: ${deploymentFile}`);
    process.exit(1);
  }

  loadPoolsToRouter(deploymentFile).catch(error => {
    console.error('Error:', error);
    process.exit(1);
  });
}

module.exports = { loadPoolsToRouter };
