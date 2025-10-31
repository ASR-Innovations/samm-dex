#!/usr/bin/env node

/**
 * Test SAMM Router - Comprehensive routing tests
 */

const fetch = require('node-fetch');
const fs = require('fs');

const ROUTER_API = 'http://localhost:3000/api';
const DEPLOYMENT_FILE = 'deployment-data/12-pools-devnet-1761808547140.json';

async function testRouting() {
  console.log('='.repeat(80));
  console.log('SAMM Router Routing Tests');
  console.log('='.repeat(80));
  console.log('');

  // Load deployment data
  const deployment = JSON.parse(fs.readFileSync(DEPLOYMENT_FILE, 'utf-8'));
  const tokens = {};
  deployment.tokens.forEach(t => tokens[t.symbol] = t);

  console.log('Tokens:');
  Object.values(tokens).forEach(t => {
    console.log(`  ${t.symbol}: ${t.mint}`);
  });
  console.log('');

  // Test 1: Get all shards
  console.log('Test 1: Get all shards');
  console.log('-'.repeat(80));
  try {
    const response = await fetch(`${ROUTER_API}/shards`);
    const result = await response.json();
    
    if (result.success) {
      console.log(`✅ Found ${result.data.count} shards`);
      
      // Group by token pair
      const pairs = {};
      result.data.shards.forEach(s => {
        const key = `${s.tokenPair.tokenASymbol || 'Unknown'}/${s.tokenPair.tokenBSymbol || 'Unknown'}`;
        if (!pairs[key]) pairs[key] = [];
        pairs[key].push(s);
      });
      
      console.log('');
      console.log('Shards by token pair:');
      Object.entries(pairs).forEach(([pair, shards]) => {
        console.log(`  ${pair}: ${shards.length} shard(s)`);
        shards.forEach(s => {
          const reserveA = (parseInt(s.reserves.tokenA) / Math.pow(10, 6)).toFixed(2);
          const reserveB = (parseInt(s.reserves.tokenB) / Math.pow(10, 9)).toFixed(2);
          console.log(`    - ${s.id.substring(0, 8)}... : ${reserveA} / ${reserveB}`);
        });
      });
    } else {
      console.error(`❌ Failed: ${result.error}`);
    }
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
  }
  console.log('');

  // Test 2: Get USDC/SOL shards
  console.log('Test 2: Get USDC/SOL shards');
  console.log('-'.repeat(80));
  try {
    const response = await fetch(
      `${ROUTER_API}/shards/pair/${tokens.USDC.mint}/${tokens.SOL.mint}`
    );
    const result = await response.json();
    
    if (result.success) {
      console.log(`✅ Found ${result.data.shards.length} USDC/SOL shards`);
      result.data.shards.forEach((s, i) => {
        const reserveA = (parseInt(s.reserves.tokenA) / Math.pow(10, 6)).toFixed(2);
        const reserveB = (parseInt(s.reserves.tokenB) / Math.pow(10, 9)).toFixed(2);
        console.log(`  ${i + 1}. ${s.id.substring(0, 8)}... : ${reserveA} USDC / ${reserveB} SOL`);
      });
    } else {
      console.error(`❌ Failed: ${result.error}`);
    }
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
  }
  console.log('');

  // Test 3: Get smallest shards for USDC input
  console.log('Test 3: Get smallest shards (USDC input)');
  console.log('-'.repeat(80));
  try {
    const response = await fetch(
      `${ROUTER_API}/shards/smallest/${tokens.USDC.mint}/${tokens.SOL.mint}/${tokens.USDC.mint}`
    );
    const result = await response.json();
    
    if (result.success) {
      console.log(`✅ Smallest shard identified`);
      console.log(`  Shard: ${result.data.shard.id.substring(0, 8)}...`);
      const reserveA = (parseInt(result.data.shard.reserves.tokenA) / Math.pow(10, 6)).toFixed(2);
      const reserveB = (parseInt(result.data.shard.reserves.tokenB) / Math.pow(10, 9)).toFixed(2);
      console.log(`  Reserves: ${reserveA} USDC / ${reserveB} SOL`);
      console.log(`  Reason: ${result.data.reason}`);
    } else {
      console.error(`❌ Failed: ${result.error}`);
    }
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
  }
  console.log('');

  // Test 4: Route a trade (100 USDC -> SOL)
  console.log('Test 4: Route trade (100 USDC -> SOL)');
  console.log('-'.repeat(80));
  try {
    const tradeRequest = {
      tokenIn: tokens.USDC.mint,
      tokenOut: tokens.SOL.mint,
      amountIn: (100 * Math.pow(10, 6)).toString(), // 100 USDC
      slippageTolerance: 0.01
    };
    
    const response = await fetch(`${ROUTER_API}/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tradeRequest)
    });
    const result = await response.json();
    
    if (result.success) {
      console.log(`✅ Trade routed successfully`);
      console.log(`  Selected shard: ${result.data.decision.shard.id.substring(0, 8)}...`);
      console.log(`  Reason: ${result.data.decision.reason}`);
      console.log(`  Expected output: ${(parseInt(result.data.decision.expectedOutput) / Math.pow(10, 9)).toFixed(4)} SOL`);
      console.log(`  Routing time: ${result.data.routingTime}ms`);
    } else {
      console.error(`❌ Failed: ${result.error}`);
    }
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
  }
  console.log('');

  // Test 5: Route a large trade (10000 USDC -> SOL)
  console.log('Test 5: Route large trade (10000 USDC -> SOL)');
  console.log('-'.repeat(80));
  try {
    const tradeRequest = {
      tokenIn: tokens.USDC.mint,
      tokenOut: tokens.SOL.mint,
      amountIn: (10000 * Math.pow(10, 6)).toString(), // 10K USDC
      slippageTolerance: 0.01
    };
    
    const response = await fetch(`${ROUTER_API}/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tradeRequest)
    });
    const result = await response.json();
    
    if (result.success) {
      console.log(`✅ Trade routed successfully`);
      console.log(`  Selected shard: ${result.data.decision.shard.id.substring(0, 8)}...`);
      const reserveA = (parseInt(result.data.decision.shard.reserves.tokenA) / Math.pow(10, 6)).toFixed(2);
      console.log(`  Shard reserve: ${reserveA} USDC`);
      console.log(`  Reason: ${result.data.decision.reason}`);
      console.log(`  Expected output: ${(parseInt(result.data.decision.expectedOutput) / Math.pow(10, 9)).toFixed(4)} SOL`);
    } else {
      console.error(`❌ Failed: ${result.error}`);
    }
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
  }
  console.log('');

  // Test 6: Route USDC -> USDT trade
  console.log('Test 6: Route trade (100 USDC -> USDT)');
  console.log('-'.repeat(80));
  try {
    const tradeRequest = {
      tokenIn: tokens.USDC.mint,
      tokenOut: tokens.USDT.mint,
      amountIn: (100 * Math.pow(10, 6)).toString(),
      slippageTolerance: 0.01
    };
    
    const response = await fetch(`${ROUTER_API}/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tradeRequest)
    });
    const result = await response.json();
    
    if (result.success) {
      console.log(`✅ Trade routed successfully`);
      console.log(`  Selected shard: ${result.data.decision.shard.id.substring(0, 8)}...`);
      console.log(`  Expected output: ${(parseInt(result.data.decision.expectedOutput) / Math.pow(10, 6)).toFixed(4)} USDT`);
    } else {
      console.error(`❌ Failed: ${result.error}`);
    }
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
  }
  console.log('');

  // Test 7: Route ETH -> SOL trade
  console.log('Test 7: Route trade (10 ETH -> SOL)');
  console.log('-'.repeat(80));
  try {
    const tradeRequest = {
      tokenIn: tokens.ETH.mint,
      tokenOut: tokens.SOL.mint,
      amountIn: (10 * Math.pow(10, 8)).toString(),
      slippageTolerance: 0.01
    };
    
    const response = await fetch(`${ROUTER_API}/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tradeRequest)
    });
    const result = await response.json();
    
    if (result.success) {
      console.log(`✅ Trade routed successfully`);
      console.log(`  Selected shard: ${result.data.decision.shard.id.substring(0, 8)}...`);
      console.log(`  Expected output: ${(parseInt(result.data.decision.expectedOutput) / Math.pow(10, 9)).toFixed(4)} SOL`);
    } else {
      console.error(`❌ Failed: ${result.error}`);
    }
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
  }
  console.log('');

  console.log('='.repeat(80));
  console.log('All Tests Complete!');
  console.log('='.repeat(80));
}

testRouting().catch(console.error);
