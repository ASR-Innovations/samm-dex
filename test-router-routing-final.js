#!/usr/bin/env node

/**
 * Final Router Routing Test
 * Tests that router correctly routes to smallest shards
 */

const axios = require('axios');
const fs = require('fs');
const path = require('path');

const ROUTER_URL = 'http://localhost:3000/api';
const deploymentPath = path.join(__dirname, 'deployment-data/12-pools-devnet-1761849195877.json');
const deployment = JSON.parse(fs.readFileSync(deploymentPath, 'utf8'));

console.log('🧪 Final Router Routing Test');
console.log('='.repeat(70));
console.log('');

async function testRouting() {
  try {
    // Check health
    await axios.get(`${ROUTER_URL}/health`);
    console.log('✅ Router is running\n');

    // Get all shards
    const shardsResponse = await axios.get(`${ROUTER_URL}/shards`);
    const shards = shardsResponse.data.data.shards;
    console.log(`📊 Router has ${shards.length} shards loaded\n`);

    // Group shards by pair
    const shardsByPair = {};
    for (const shard of shards) {
      const key = `${shard.tokenPair.tokenA}-${shard.tokenPair.tokenB}`;
      if (!shardsByPair[key]) {
        shardsByPair[key] = [];
      }
      shardsByPair[key].push(shard);
    }

    console.log('Shards by pair:');
    for (const [pair, pairShards] of Object.entries(shardsByPair)) {
      console.log(`  ${pair}: ${pairShards.length} shards`);
    }
    console.log('');

    // Test 1: USDC/SOL routing
    console.log('Test 1: USDC/SOL (1000 USDC)');
    console.log('-'.repeat(70));
    
    const usdcMint = deployment.tokens.find(t => t.symbol === 'USDC').mint;
    const solMint = deployment.tokens.find(t => t.symbol === 'SOL').mint;
    
    const routeRequest1 = {
      tokenA: usdcMint,
      tokenB: solMint,
      inputToken: usdcMint,
      inputAmount: '1000000000', // 1000 USDC
      trader: deployment.payer
    };
    
    const route1 = await axios.post(`${ROUTER_URL}/route`, routeRequest1);
    
    if (route1.data.success) {
      const selectedShard = route1.data.data.shard;
      console.log(`  Selected Shard: ${selectedShard.id}`);
      console.log(`  Reserves: ${(BigInt(selectedShard.reserves.tokenA) / BigInt(1e6)).toString()} USDC / ${(BigInt(selectedShard.reserves.tokenB) / BigInt(1e9)).toString()} SOL`);
      console.log(`  Reason: ${route1.data.data.reason}`);
      
      // Find which shard this is
      const pool = deployment.pools.find(p => p.poolAddress === selectedShard.id);
      if (pool) {
        console.log(`  Pool: Shard ${pool.shardNumber} (${pool.liquidityA} USDC)`);
        
        // Check if it's the smallest
        const usdcSolPools = deployment.pools.filter(p => 
          p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL'
        ).sort((a, b) => parseInt(a.liquidityA) - parseInt(b.liquidityA));
        
        if (pool.poolAddress === usdcSolPools[0].poolAddress) {
          console.log('  ✅ CORRECT: Router selected the smallest shard!');
        } else {
          console.log(`  ❌ WRONG: Router should have selected Shard ${usdcSolPools[0].shardNumber}`);
        }
      }
    } else {
      console.log('  ❌ Routing failed:', route1.data.error);
    }
    console.log('');

    // Test 2: USDC/USDT routing
    console.log('Test 2: USDC/USDT (5000 USDC)');
    console.log('-'.repeat(70));
    
    const usdtMint = deployment.tokens.find(t => t.symbol === 'USDT').mint;
    
    const routeRequest2 = {
      tokenA: usdcMint,
      tokenB: usdtMint,
      inputToken: usdcMint,
      inputAmount: '5000000000', // 5000 USDC
      trader: deployment.payer
    };
    
    const route2 = await axios.post(`${ROUTER_URL}/route`, routeRequest2);
    
    if (route2.data.success) {
      const selectedShard = route2.data.data.shard;
      console.log(`  Selected Shard: ${selectedShard.id}`);
      console.log(`  Reserves: ${(BigInt(selectedShard.reserves.tokenA) / BigInt(1e6)).toString()} USDC / ${(BigInt(selectedShard.reserves.tokenB) / BigInt(1e6)).toString()} USDT`);
      console.log(`  Reason: ${route2.data.data.reason}`);
      
      const pool = deployment.pools.find(p => p.poolAddress === selectedShard.id);
      if (pool) {
        console.log(`  Pool: Shard ${pool.shardNumber} (${pool.liquidityA} USDC)`);
        
        const usdcUsdtPools = deployment.pools.filter(p => 
          p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'USDT'
        ).sort((a, b) => parseInt(a.liquidityA) - parseInt(b.liquidityA));
        
        if (pool.poolAddress === usdcUsdtPools[0].poolAddress) {
          console.log('  ✅ CORRECT: Router selected the smallest shard!');
        } else {
          console.log(`  ❌ WRONG: Router should have selected Shard ${usdcUsdtPools[0].shardNumber}`);
        }
      }
    } else {
      console.log('  ❌ Routing failed:', route2.data.error);
    }
    console.log('');

    // Test 3: ETH/SOL routing
    console.log('Test 3: ETH/SOL (10 ETH)');
    console.log('-'.repeat(70));
    
    const ethMint = deployment.tokens.find(t => t.symbol === 'ETH').mint;
    
    const routeRequest3 = {
      tokenA: ethMint,
      tokenB: solMint,
      inputToken: ethMint,
      inputAmount: '1000000000', // 10 ETH (8 decimals)
      trader: deployment.payer
    };
    
    const route3 = await axios.post(`${ROUTER_URL}/route`, routeRequest3);
    
    if (route3.data.success) {
      const selectedShard = route3.data.data.shard;
      console.log(`  Selected Shard: ${selectedShard.id}`);
      console.log(`  Reserves: ${(BigInt(selectedShard.reserves.tokenA) / BigInt(1e8)).toString()} ETH / ${(BigInt(selectedShard.reserves.tokenB) / BigInt(1e9)).toString()} SOL`);
      console.log(`  Reason: ${route3.data.data.reason}`);
      
      const pool = deployment.pools.find(p => p.poolAddress === selectedShard.id);
      if (pool) {
        console.log(`  Pool: Shard ${pool.shardNumber} (${pool.liquidityA} ETH)`);
        
        const ethSolPools = deployment.pools.filter(p => 
          p.tokenASymbol === 'ETH' && p.tokenBSymbol === 'SOL'
        ).sort((a, b) => parseInt(a.liquidityA) - parseInt(b.liquidityA));
        
        if (pool.poolAddress === ethSolPools[0].poolAddress) {
          console.log('  ✅ CORRECT: Router selected the smallest shard!');
        } else {
          console.log(`  ❌ WRONG: Router should have selected Shard ${ethSolPools[0].shardNumber}`);
        }
      }
    } else {
      console.log('  ❌ Routing failed:', route3.data.error);
    }
    console.log('');

    console.log('='.repeat(70));
    console.log('✅ Router routing test complete!');
    console.log('='.repeat(70));

  } catch (error) {
    if (error.code === 'ECONNREFUSED') {
      console.error('❌ Router is not running. Start it with:');
      console.error('   cd services/router && npm start');
    } else {
      console.error('❌ Error:', error.message);
      if (error.response) {
        console.error('   Response:', error.response.data);
      }
    }
    process.exit(1);
  }
}

testRouting();
