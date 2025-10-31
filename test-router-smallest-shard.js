#!/usr/bin/env node

/**
 * Test Router Smallest-Shard Selection
 * Validates that router correctly identifies and routes to smallest shards
 */

const fetch = require('node-fetch');
const fs = require('fs');

const ROUTER_API_URL = 'http://localhost:3000/api';

const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761846043364.json', 'utf8')
);

async function testRouterSelection() {
  console.log('🧪 Testing Router Smallest-Shard Selection');
  console.log('='.repeat(70));
  console.log('');
  
  // Get USDC and SOL mints
  const usdcMint = deploymentData.tokens.find(t => t.symbol === 'USDC').mint;
  const solMint = deploymentData.tokens.find(t => t.symbol === 'SOL').mint;
  
  console.log(`Token Pair: USDC/SOL`);
  console.log(`  USDC: ${usdcMint}`);
  console.log(`  SOL:  ${solMint}`);
  console.log('');
  
  // Test 1: Get all shards for the pair
  console.log('Test 1: Get all shards for USDC/SOL');
  const shardsResponse = await fetch(
    `${ROUTER_API_URL}/shards/pair/${usdcMint}/${solMint}`
  );
  const shardsData = await shardsResponse.json();
  
  if (!shardsData.success) {
    console.log('❌ Failed to get shards');
    return;
  }
  
  console.log(`  Found ${shardsData.data.shards.length} shards`);
  shardsData.data.shards.forEach((shard, i) => {
    const reserveA = Number(shard.reserves.tokenA) / 1e6;
    console.log(`    ${i+1}. ${reserveA.toLocaleString()} USDC`);
  });
  console.log('');
  
  // Test 2: Get smallest shards
  console.log('Test 2: Get smallest shards');
  const smallestResponse = await fetch(
    `${ROUTER_API_URL}/shards/smallest/${usdcMint}/${solMint}/${usdcMint}`
  );
  const smallestData = await smallestResponse.json();
  
  if (!smallestData.success) {
    console.log('❌ Failed to get smallest shards');
    return;
  }
  
  console.log(`  Found ${smallestData.data.shards.length} smallest shards`);
  const smallestReserves = smallestData.data.shards.map(s => Number(s.reserves.tokenA) / 1e6);
  const minReserve = Math.min(...smallestReserves);
  
  smallestData.data.shards.forEach((shard, i) => {
    const reserveA = Number(shard.reserves.tokenA) / 1e6;
    const isSmallest = reserveA === minReserve;
    const marker = isSmallest ? '🏆' : '  ';
    console.log(`  ${marker} ${i+1}. ${reserveA.toLocaleString()} USDC ${isSmallest ? '(SMALLEST)' : ''}`);
  });
  console.log('');
  
  // Test 3: Route a trade
  console.log('Test 3: Route a 50 USDC trade');
  const routeResponse = await fetch(`${ROUTER_API_URL}/route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tokenA: usdcMint,
      tokenB: solMint,
      inputToken: usdcMint,
      inputAmount: '50000000', // 50 USDC
      trader: '3192e7asquzj5KwXgjer1CfWKGBK8Y5ECo3qWjsjNfVc',
    }),
  });
  const routeData = await routeResponse.json();
  
  if (!routeData.success) {
    console.log('❌ Failed to route trade');
    console.log(`   Error: ${routeData.error}`);
    return;
  }
  
  const selectedShard = routeData.data.shard;
  const selectedReserve = Number(selectedShard.reserves.tokenA) / 1e6;
  
  console.log(`  Router selected shard with ${selectedReserve.toLocaleString()} USDC`);
  console.log(`  Is smallest? ${selectedReserve === minReserve ? '✅ YES' : '❌ NO'}`);
  console.log('');
  
  // Test 4: Validate routing decision
  console.log('Test 4: Validate routing decision');
  const allReserves = shardsData.data.shards.map(s => Number(s.reserves.tokenA) / 1e6);
  const actualSmallest = Math.min(...allReserves);
  
  console.log(`  Actual smallest shard: ${actualSmallest.toLocaleString()} USDC`);
  console.log(`  Router selected: ${selectedReserve.toLocaleString()} USDC`);
  
  if (selectedReserve === actualSmallest) {
    console.log(`  ✅ Router correctly selected smallest shard!`);
  } else {
    console.log(`  ❌ Router did NOT select smallest shard`);
    console.log(`     Expected: ${actualSmallest.toLocaleString()} USDC`);
    console.log(`     Got: ${selectedReserve.toLocaleString()} USDC`);
  }
  console.log('');
  
  // Test 5: Check c-threshold validation
  console.log('Test 5: C-threshold validation');
  const cThreshold = selectedShard.fees.cThreshold || 0.0104;
  const tradeRatio = 50 / selectedReserve;
  const withinThreshold = tradeRatio <= cThreshold;
  
  console.log(`  Trade amount: 50 USDC`);
  console.log(`  Shard reserve: ${selectedReserve.toLocaleString()} USDC`);
  console.log(`  Trade ratio (OA/RA): ${tradeRatio.toFixed(6)}`);
  console.log(`  C-threshold: ${cThreshold}`);
  console.log(`  Within threshold? ${withinThreshold ? '✅ YES' : '❌ NO'}`);
  console.log('');
  
  // Summary
  console.log('='.repeat(70));
  console.log('📊 SUMMARY');
  console.log('='.repeat(70));
  console.log('');
  console.log('Router Functionality:');
  console.log(`  ✅ Discovers all shards for token pair`);
  console.log(`  ${selectedReserve === actualSmallest ? '✅' : '❌'} Identifies smallest shard correctly`);
  console.log(`  ${selectedReserve === actualSmallest ? '✅' : '❌'} Routes to smallest shard`);
  console.log(`  ${withinThreshold ? '✅' : '⚠️ '} Validates c-threshold`);
  console.log('');
  console.log('Recommendation:');
  console.log(`  🎯 For 50 USDC trades, use shard with ${actualSmallest.toLocaleString()} USDC`);
  console.log(`     This is the smallest shard and follows SAMM strategy`);
}

testRouterSelection().catch(console.error);
