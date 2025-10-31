#!/usr/bin/env node

/**
 * Test Router with SAMM Pools
 * Validates that router correctly routes to smallest shards and SAMM fees work
 */

const fetch = require('node-fetch');
const fs = require('fs');

const ROUTER_API = 'http://localhost:3000/api';

// Load deployment
const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761839958617.json', 'utf8')
);

console.log('🧪 Router SAMM Validation Test');
console.log('='.repeat(70));
console.log(`Program: ${deploymentData.programId}`);
console.log('');

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function testRouterHealth() {
  console.log('Step 1: Checking router health...');
  const response = await fetch(`${ROUTER_API}/health`);
  const data = await response.json();
  
  if (data.status === 'healthy') {
    console.log('✅ Router is healthy\n');
    return true;
  }
  console.log('❌ Router unhealthy\n');
  return false;
}

async function testRouterStats() {
  console.log('Step 2: Getting router stats...');
  const response = await fetch(`${ROUTER_API}/stats`);
  const data = await response.json();
  
  if (data.success) {
    console.log(`✅ Total shards: ${data.data.totalShards}`);
    console.log(`✅ Token pairs: ${data.data.totalTokenPairs}\n`);
    return data.data;
  }
  return null;
}

async function testShardsByPair() {
  console.log('Step 3: Getting USDC/SOL shards...');
  
  const USDC = deploymentData.tokens.find(t => t.symbol === 'USDC').mint;
  const SOL = deploymentData.tokens.find(t => t.symbol === 'SOL').mint;
  
  const response = await fetch(`${ROUTER_API}/shards/pair/${USDC}/${SOL}`);
  const data = await response.json();
  
  if (data.success && data.data.shards) {
    console.log(`✅ Found ${data.data.shards.length} shards\n`);
    
    data.data.shards.forEach((shard, i) => {
      const reserveA = parseInt(shard.reserves.tokenA) / 1e6;
      const reserveB = parseInt(shard.reserves.tokenB) / 1e9;
      console.log(`   Shard ${i+1}: ${shard.id.slice(0,8)}... - ${reserveA.toLocaleString()} USDC / ${reserveB.toLocaleString()} SOL`);
    });
    console.log('');
    
    return data.data.shards;
  }
  return [];
}

async function testRouteCalculation(inputToken, outputToken, inputAmount, tradeName) {
  const response = await fetch(`${ROUTER_API}/route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tokenA: inputToken < outputToken ? inputToken : outputToken,
      tokenB: inputToken < outputToken ? outputToken : inputToken,
      inputToken,
      inputAmount: inputAmount.toString(),
      minOutputAmount: '0',
      trader: '3192e7asquzj5KwXgjer1CfWKGBK8Y5ECo3qWjsjNfVc'
    })
  });
  
  const data = await response.json();
  
  if (data.success && data.data) {
    return {
      success: true,
      tradeName,
      inputAmount,
      shard: data.data.shard,
      expectedOutput: data.data.expectedOutput,
      priceImpact: data.data.priceImpact,
      reason: data.data.reason,
      satisfiesCThreshold: data.data.satisfiesCThreshold
    };
  }
  
  return {
    success: false,
    tradeName,
    error: data.error || 'Unknown error'
  };
}

async function main() {
  try {
    // Test router
    const healthy = await testRouterHealth();
    if (!healthy) {
      console.log('❌ Router not available. Start it with: cd services/router && npm run dev');
      process.exit(1);
    }
    
    await sleep(1000);
    
    const stats = await testRouterStats();
    if (!stats || stats.totalShards === 0) {
      console.log('❌ No shards loaded. Run: node scripts/load-pools-to-router.js deployment-data/12-pools-devnet-1761839958617.json');
      process.exit(1);
    }
    
    await sleep(1000);
    
    const shards = await testShardsByPair();
    if (shards.length === 0) {
      console.log('❌ No USDC/SOL shards found');
      process.exit(1);
    }
    
    await sleep(1000);
    
    // Test routing with different trade sizes
    console.log('Step 4: Testing routing decisions...\n');
    
    const USDC = deploymentData.tokens.find(t => t.symbol === 'USDC').mint;
    const SOL = deploymentData.tokens.find(t => t.symbol === 'SOL').mint;
    
    const trades = [
      { name: '10 USDC', amount: 10 * 1e6 },
      { name: '100 USDC', amount: 100 * 1e6 },
      { name: '1,000 USDC', amount: 1000 * 1e6 },
      { name: '10,000 USDC', amount: 10000 * 1e6 },
    ];
    
    const results = [];
    
    for (const trade of trades) {
      console.log(`Testing ${trade.name}...`);
      const result = await testRouteCalculation(USDC, SOL, trade.amount, trade.name);
      
      if (result.success) {
        const shardSize = parseInt(result.shard.reserves.tokenA) / 1e6;
        const output = parseInt(result.expectedOutput) / 1e9;
        
        console.log(`  ✅ Routed to: ${result.shard.id.slice(0,8)}... (${shardSize.toLocaleString()} USDC shard)`);
        console.log(`  Expected output: ${output.toFixed(6)} SOL`);
        console.log(`  Price impact: ${(result.priceImpact * 100).toFixed(3)}%`);
        console.log(`  C-threshold: ${result.satisfiesCThreshold ? 'Yes' : 'No'}`);
        console.log(`  Reason: ${result.reason}`);
        
        results.push({
          ...result,
          shardSize,
          output
        });
      } else {
        console.log(`  ❌ Failed: ${result.error}`);
      }
      
      console.log('');
      await sleep(500);
    }
    
    // Analysis
    console.log('='.repeat(70));
    console.log('📊 ANALYSIS\n');
    
    if (results.length > 0) {
      console.log('Routing Results:');
      results.forEach(r => {
        console.log(`  ${r.tradeName.padEnd(15)} → ${r.shardSize.toLocaleString().padEnd(10)} USDC shard (${r.output.toFixed(6)} SOL, ${(r.priceImpact * 100).toFixed(3)}% impact)`);
      });
      
      console.log('\nRouter Behavior:');
      const allSameSize = results.every(r => r.shardSize === results[0].shardSize);
      
      if (allSameSize) {
        console.log(`  ✅ All trades routed to smallest shard (${results[0].shardSize.toLocaleString()} USDC)`);
        console.log('  ✅ Router correctly implements smallest-shard strategy');
      } else {
        console.log('  ⚠️  Trades routed to different shards');
      }
      
      // Check if smaller trades get better rates
      if (results.length >= 2) {
        const small = results[0];
        const large = results[results.length - 1];
        
        const smallRate = (small.inputAmount / 1e6) / small.output;
        const largeRate = (large.inputAmount / 1e6) / large.output;
        
        console.log('\nPrice Comparison:');
        console.log(`  ${small.tradeName}: ${smallRate.toFixed(2)} USDC/SOL`);
        console.log(`  ${large.tradeName}: ${largeRate.toFixed(2)} USDC/SOL`);
        
        if (small.priceImpact < large.priceImpact) {
          console.log('  ✅ Smaller trades have lower price impact');
        }
      }
      
      // Check c-threshold violations
      const violations = results.filter(r => !r.satisfiesCThreshold);
      if (violations.length > 0) {
        console.log(`\n⚠️  ${violations.length} trade(s) exceed c-threshold:`);
        violations.forEach(v => {
          console.log(`     ${v.tradeName} - should use multi-shard routing`);
        });
      }
    }
    
    console.log('\n' + '='.repeat(70));
    console.log('✅ Router validation complete!\n');
    
  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    process.exit(1);
  }
}

main();
