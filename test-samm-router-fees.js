#!/usr/bin/env node

/**
 * Test SAMM Fees via Router
 * Tests routing through the SAMM program to see actual fee calculations
 */

const fs = require('fs');

const routerAPI = 'http://localhost:3000/api';

// Load deployment
const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761839958617.json', 'utf8')
);

// Convert tokens array to object
const tokens = {};
deploymentData.tokens.forEach(token => {
  tokens[token.symbol] = token;
});

console.log('🧪 SAMM Router Fee Test');
console.log('='.repeat(60));
console.log(`Program ID: ${deploymentData.programId}`);
console.log('');

async function testRoute(inputToken, outputToken, inputAmount, tradeName) {
  try {
    // Determine token order
    const tokenA = inputToken < outputToken ? inputToken : outputToken;
    const tokenB = inputToken < outputToken ? outputToken : inputToken;
    
    const response = await fetch(`${routerAPI}/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tokenA,
        tokenB,
        inputToken,
        inputAmount: inputAmount.toString(),
        minOutputAmount: '0',
        trader: '3192e7asquzj5KwXgjer1CfWKGBK8Y5ECo3qWjsjNfVc'
      })
    });
    
    const data = await response.json();
    
    if (data.success && data.data) {
      const shard = data.data.shard;
      const expectedOutput = data.data.expectedOutput;
      const estimatedFee = data.data.estimatedFee;
      const priceImpact = data.data.priceImpact;
      
      return {
        success: true,
        tradeName,
        shardId: shard.id,
        shardSize: parseInt(shard.reserves.tokenA),
        expectedOutput: BigInt(expectedOutput),
        estimatedFee: BigInt(estimatedFee),
        priceImpact: priceImpact
      };
    }
    
    return {
      success: false,
      tradeName,
      error: data.error || 'Unknown error'
    };
    
  } catch (error) {
    return {
      success: false,
      tradeName,
      error: error.message
    };
  }
}

async function main() {
  try {
    // Check router health
    const healthResponse = await fetch(`${routerAPI}/health`);
    const health = await healthResponse.json();
    
    if (health.status !== 'healthy') {
      throw new Error('Router is not healthy');
    }
    
    console.log('✅ Router is healthy\n');
    
    // Get stats
    const statsResponse = await fetch(`${routerAPI}/stats`);
    const stats = await statsResponse.json();
    
    console.log(`📊 Router has ${stats.data.totalShards} shards loaded\n`);
    
    // Test different trade sizes on USDC/SOL
    const USDC = tokens.USDC.mint;
    const SOL = tokens.SOL.mint;
    
    const trades = [
      { name: '10 USDC', amount: BigInt(10 * 1e6) },
      { name: '100 USDC', amount: BigInt(100 * 1e6) },
      { name: '1,000 USDC', amount: BigInt(1000 * 1e6) },
      { name: '10,000 USDC', amount: BigInt(10000 * 1e6) },
    ];
    
    console.log('💱 Testing USDC → SOL trades:\n');
    
    const results = [];
    
    for (const trade of trades) {
      console.log(`Testing ${trade.name}...`);
      const result = await testRoute(USDC, SOL, trade.amount, trade.name);
      
      if (result.success) {
        const outputSOL = Number(result.expectedOutput) / 1e9;
        const feeSOL = Number(result.estimatedFee) / 1e9;
        const inputUSDC = Number(trade.amount) / 1e6;
        const effectivePrice = inputUSDC / outputSOL;
        
        console.log(`  ✅ Routed to shard: ${result.shardId.slice(0,8)}...`);
        console.log(`     Shard size: ${(result.shardSize / 1e6).toLocaleString()} USDC`);
        console.log(`     Output: ${outputSOL.toFixed(6)} SOL`);
        console.log(`     Fee: ${feeSOL.toFixed(6)} SOL`);
        console.log(`     Effective price: ${effectivePrice.toFixed(2)} USDC/SOL`);
        console.log(`     Price impact: ${(result.priceImpact * 100).toFixed(3)}%`);
        
        results.push({
          ...result,
          inputUSDC,
          outputSOL,
          feeSOL,
          effectivePrice
        });
      } else {
        console.log(`  ❌ Failed: ${result.error}`);
      }
      
      console.log('');
    }
    
    // Analysis
    if (results.length >= 2) {
      console.log('='.repeat(60));
      console.log('📈 SAMM Fee Analysis:\n');
      
      console.log('Trade Size vs Fee:');
      results.forEach(r => {
        const feePercent = (r.feeSOL / r.outputSOL) * 100;
        console.log(`  ${r.tradeName.padEnd(15)} → Fee: ${r.feeSOL.toFixed(6)} SOL (${feePercent.toFixed(3)}%)`);
      });
      
      console.log('\nTrade Size vs Price Impact:');
      results.forEach(r => {
        console.log(`  ${r.tradeName.padEnd(15)} → ${(r.priceImpact * 100).toFixed(3)}% impact`);
      });
      
      // Check if fees follow SAMM pattern
      console.log('\n📊 SAMM Fee Pattern Check:');
      
      const feeRates = results.map(r => (r.feeSOL / r.outputSOL));
      let feesDecreasing = true;
      for (let i = 1; i < feeRates.length; i++) {
        if (feeRates[i] > feeRates[i-1]) {
          feesDecreasing = false;
          break;
        }
      }
      
      if (feesDecreasing) {
        console.log('✅ Fee rates DECREASE with larger trades (SAMM behavior)');
      } else {
        console.log('⚠️  Fee rates do NOT decrease consistently');
      }
      
      // Check if smallest shard is selected
      const allSameShard = results.every(r => r.shardId === results[0].shardId);
      if (allSameShard) {
        console.log(`✅ All trades routed to smallest shard (${(results[0].shardSize / 1e6).toLocaleString()} USDC)`);
      } else {
        console.log('⚠️  Trades routed to different shards');
      }
    }
    
    console.log('\n' + '='.repeat(60));
    
  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    process.exit(1);
  }
}

main();
