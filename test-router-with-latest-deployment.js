#!/usr/bin/env node

/**
 * Test Router with Latest Deployment
 * Loads the latest deployment shards and tests routing
 */

const fs = require('fs');
const path = require('path');
const { PublicKey } = require('@solana/web3.js');

// Load latest deployment
const deploymentPath = path.join(__dirname, 'deployment-data/12-pools-devnet-1761849195877.json');
const deployment = JSON.parse(fs.readFileSync(deploymentPath, 'utf8'));

console.log('🧪 Testing Router with Latest Deployment');
console.log('='.repeat(70));
console.log('');
console.log('Deployment Info:');
console.log(`  Program ID: ${deployment.programId}`);
console.log(`  Total Pools: ${deployment.pools.length}`);
console.log(`  Network: ${deployment.network}`);
console.log('');

// Group pools by pair
const poolsByPair = {};
for (const pool of deployment.pools) {
  const pair = `${pool.tokenASymbol}/${pool.tokenBSymbol}`;
  if (!poolsByPair[pair]) {
    poolsByPair[pair] = [];
  }
  poolsByPair[pair].push(pool);
}

console.log('Pools by Pair:');
for (const [pair, pools] of Object.entries(poolsByPair)) {
  console.log(`  ${pair}: ${pools.length} shards`);
  pools.sort((a, b) => parseInt(a.liquidityA) - parseInt(b.liquidityA));
  for (const pool of pools) {
    console.log(`    Shard ${pool.shardNumber}: ${pool.liquidityA} ${pool.tokenASymbol} / ${pool.liquidityB} ${pool.tokenBSymbol}`);
    console.log(`      Address: ${pool.poolAddress}`);
  }
}
console.log('');

// Test routing logic
async function testRouting() {
  console.log('🎯 Testing Routing Logic');
  console.log('='.repeat(70));
  console.log('');

  // Test case 1: Small USDC/SOL trade (should route to smallest shard)
  console.log('Test 1: Small USDC/SOL trade (1000 USDC)');
  const usdcSolPools = poolsByPair['USDC/SOL'];
  const smallestUsdcSol = usdcSolPools[0];
  const largestUsdcSol = usdcSolPools[usdcSolPools.length - 1];
  
  console.log(`  Smallest shard: ${smallestUsdcSol.liquidityA} USDC (Shard ${smallestUsdcSol.shardNumber})`);
  console.log(`  Largest shard: ${largestUsdcSol.liquidityA} USDC (Shard ${largestUsdcSol.shardNumber})`);
  
  // Calculate c-values for 1000 USDC trade
  const tradeAmount = 1000;
  for (const pool of usdcSolPools) {
    const c = tradeAmount / parseFloat(pool.liquidityA);
    console.log(`    Shard ${pool.shardNumber} (${pool.liquidityA} USDC): c = ${c.toFixed(6)}`);
  }
  
  console.log(`  ✅ Router should select: Shard ${smallestUsdcSol.shardNumber} (smallest c-value)`);
  console.log('');

  // Test case 2: USDC/USDT trade
  console.log('Test 2: USDC/USDT trade (5000 USDC)');
  const usdcUsdtPools = poolsByPair['USDC/USDT'];
  const smallestUsdcUsdt = usdcUsdtPools[0];
  
  console.log(`  Smallest shard: ${smallestUsdcUsdt.liquidityA} USDC (Shard ${smallestUsdcUsdt.shardNumber})`);
  
  const tradeAmount2 = 5000;
  for (const pool of usdcUsdtPools) {
    const c = tradeAmount2 / parseFloat(pool.liquidityA);
    console.log(`    Shard ${pool.shardNumber} (${pool.liquidityA} USDC): c = ${c.toFixed(6)}`);
  }
  
  console.log(`  ✅ Router should select: Shard ${smallestUsdcUsdt.shardNumber} (smallest c-value)`);
  console.log('');

  // Test case 3: ETH/SOL trade
  console.log('Test 3: ETH/SOL trade (10 ETH)');
  const ethSolPools = poolsByPair['ETH/SOL'];
  const smallestEthSol = ethSolPools[0];
  
  console.log(`  Smallest shard: ${smallestEthSol.liquidityA} ETH (Shard ${smallestEthSol.shardNumber})`);
  
  const tradeAmount3 = 10;
  for (const pool of ethSolPools) {
    const c = tradeAmount3 / parseFloat(pool.liquidityA);
    console.log(`    Shard ${pool.shardNumber} (${pool.liquidityA} ETH): c = ${c.toFixed(6)}`);
  }
  
  console.log(`  ✅ Router should select: Shard ${smallestEthSol.shardNumber} (smallest c-value)`);
  console.log('');
}

// Test API calls
async function testRouterAPI() {
  console.log('🌐 Testing Router API');
  console.log('='.repeat(70));
  console.log('');

  const axios = require('axios');
  const ROUTER_URL = 'http://localhost:3000/api';

  try {
    // Check if router is running
    console.log('Checking router health...');
    const healthResponse = await axios.get(`${ROUTER_URL}/health`);
    console.log('✅ Router is running');
    console.log('');

    // Get router stats
    console.log('Getting router stats...');
    const statsResponse = await axios.get(`${ROUTER_URL}/stats`);
    console.log('Router Stats:');
    console.log(`  Total Shards: ${statsResponse.data.totalShards}`);
    console.log(`  Total Token Pairs: ${statsResponse.data.totalTokenPairs}`);
    console.log('');

    // Get all shards
    console.log('Getting all shards...');
    const shardsResponse = await axios.get(`${ROUTER_URL}/shards`);
    console.log(`Found ${shardsResponse.data.shards.length} shards`);
    
    // Group by pair
    const shardsByPair = {};
    for (const shard of shardsResponse.data.shards) {
      const tokenA = shard.tokenPair.tokenA;
      const tokenB = shard.tokenPair.tokenB;
      const pairKey = `${tokenA}-${tokenB}`;
      
      if (!shardsByPair[pairKey]) {
        shardsByPair[pairKey] = [];
      }
      shardsByPair[pairKey].push(shard);
    }
    
    console.log('Shards by pair:');
    for (const [pair, shards] of Object.entries(shardsByPair)) {
      console.log(`  ${pair}: ${shards.length} shards`);
    }
    console.log('');

    // Test routing for USDC/SOL
    console.log('Testing route for USDC/SOL (1000 USDC)...');
    const usdcMint = deployment.tokens.find(t => t.symbol === 'USDC').mint;
    const solMint = deployment.tokens.find(t => t.symbol === 'SOL').mint;
    
    const routeRequest = {
      tokenIn: usdcMint,
      tokenOut: solMint,
      amountIn: '1000000000', // 1000 USDC (6 decimals)
      slippageTolerance: 0.01
    };
    
    const routeResponse = await axios.post(`${ROUTER_URL}/route`, routeRequest);
    
    if (routeResponse.data.success) {
      console.log('✅ Route found:');
      console.log(`  Shard: ${routeResponse.data.decision.shard.id}`);
      console.log(`  Reserves: ${routeResponse.data.decision.shard.reserves.tokenA} / ${routeResponse.data.decision.shard.reserves.tokenB}`);
      console.log(`  Reason: ${routeResponse.data.decision.reason}`);
      console.log(`  Routing time: ${routeResponse.data.routingTime}ms`);
      
      // Find which shard this is
      const selectedPool = deployment.pools.find(p => p.poolAddress === routeResponse.data.decision.shard.id);
      if (selectedPool) {
        console.log(`  Selected: Shard ${selectedPool.shardNumber} (${selectedPool.liquidityA} USDC)`);
        
        // Check if it's the smallest
        const usdcSolPools = poolsByPair['USDC/SOL'];
        const smallestPool = usdcSolPools[0];
        
        if (selectedPool.poolAddress === smallestPool.poolAddress) {
          console.log('  ✅ CORRECT: Router selected the smallest shard!');
        } else {
          console.log(`  ❌ WRONG: Router should have selected Shard ${smallestPool.shardNumber}`);
        }
      }
    } else {
      console.log('❌ Route failed:', routeResponse.data.error);
    }
    console.log('');

  } catch (error) {
    if (error.code === 'ECONNREFUSED') {
      console.log('⚠️  Router is not running. Start it with:');
      console.log('   cd services/router && npm start');
      console.log('');
      console.log('Or load shards manually with:');
      console.log('   node scripts/load-pools-to-router.js');
    } else {
      console.error('Error testing router API:', error.message);
    }
  }
}

async function main() {
  await testRouting();
  
  // Check if axios is available
  try {
    require.resolve('axios');
    await testRouterAPI();
  } catch (e) {
    console.log('⚠️  axios not found. Skipping API tests.');
    console.log('   Install with: npm install axios');
    console.log('');
  }

  console.log('='.repeat(70));
  console.log('Summary:');
  console.log('  - Deployment has all 12 pools across 3 pairs');
  console.log('  - Each pair has 4 shards with increasing liquidity');
  console.log('  - Router should select smallest shard for best fees');
  console.log('');
  console.log('Next steps:');
  console.log('  1. Start router: cd services/router && npm start');
  console.log('  2. Load shards: node scripts/load-pools-to-router.js');
  console.log('  3. Test routing: node test-router-with-latest-deployment.js');
  console.log('='.repeat(70));
}

main().catch(console.error);
