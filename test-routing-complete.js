#!/usr/bin/env node

/**
 * Complete SAMM Routing Test
 * Tests routing logic and validates SAMM principles
 */

const { Connection, PublicKey } = require('@solana/web3.js');
const fs = require('fs');

class SAMMRoutingTest {
  constructor() {
    this.connection = new Connection('https://api.devnet.solana.com', 'confirmed');
    this.routerAPI = 'http://localhost:3000/api';
    
    // Load deployment data
    const deploymentFiles = fs.readdirSync('deployment-data')
      .filter(f => f.startsWith('12-pools-devnet'))
      .sort()
      .reverse();
    
    if (deploymentFiles.length === 0) {
      throw new Error('No deployment data found');
    }
    
    const deploymentData = JSON.parse(
      fs.readFileSync(`deployment-data/${deploymentFiles[0]}`, 'utf8')
    );
    
    // Convert tokens array to object for easy lookup
    this.tokens = {};
    deploymentData.tokens.forEach(token => {
      this.tokens[token.symbol] = token;
    });
    
    this.pools = deploymentData.pools;
    
    console.log(`📦 Loaded deployment: ${deploymentFiles[0]}`);
    console.log(`   Tokens: ${Object.keys(this.tokens).length}`);
    console.log(`   Pools: ${this.pools.length}`);
  }

  async testRouterHealth() {
    console.log('\n🔌 Testing router health...');
    
    try {
      const response = await fetch(`${this.routerAPI}/health`);
      const data = await response.json();
      
      if (data.status === 'healthy') {
        console.log('✅ Router is healthy');
        return true;
      } else {
        console.log('❌ Router unhealthy:', data);
        return false;
      }
    } catch (error) {
      console.log('❌ Router connection failed:', error.message);
      console.log('   Make sure router is running: npm run dev --prefix services/router');
      return false;
    }
  }

  async testShardLoading() {
    console.log('\n📊 Testing shard loading...');
    
    try {
      const response = await fetch(`${this.routerAPI}/stats`);
      const data = await response.json();
      
      if (data.success) {
        console.log(`✅ Router Stats:`);
        console.log(`   Total Shards: ${data.data.totalShards}`);
        console.log(`   Token Pairs: ${data.data.totalTokenPairs}`);
        
        if (data.data.totalShards === 0) {
          console.log('⚠️  No shards loaded! Run: node scripts/load-pools-to-router.js');
          return false;
        }
        
        return true;
      }
    } catch (error) {
      console.log('❌ Failed to get stats:', error.message);
      return false;
    }
  }

  async testShardsByPair() {
    console.log('\n🎯 Testing shard discovery by pair...');
    
    const USDC = this.tokens.USDC.mint;
    const SOL = this.tokens.SOL.mint;
    
    try {
      const response = await fetch(`${this.routerAPI}/shards/pair/${USDC}/${SOL}`);
      const data = await response.json();
      
      if (data.success && data.data.shards) {
        console.log(`✅ Found ${data.data.shards.length} USDC/SOL shards`);
        
        data.data.shards.forEach((shard, i) => {
          const reserveA = parseInt(shard.reserves.tokenA) / 1e6; // USDC decimals
          const reserveB = parseInt(shard.reserves.tokenB) / 1e9; // SOL decimals
          console.log(`   Shard ${i+1}: ${reserveA.toLocaleString()} USDC / ${reserveB.toLocaleString()} SOL`);
        });
        
        return data.data.shards;
      } else {
        console.log('❌ No shards found for USDC/SOL');
        return [];
      }
    } catch (error) {
      console.log('❌ Shard discovery failed:', error.message);
      return [];
    }
  }

  async testRouteCalculation(inputToken, outputToken, inputAmount, tradeName) {
    try {
      // Determine which token is A and which is B (use lexicographic order)
      const tokenA = inputToken < outputToken ? inputToken : outputToken;
      const tokenB = inputToken < outputToken ? outputToken : inputToken;
      
      const response = await fetch(`${this.routerAPI}/route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tokenA,
          tokenB,
          inputToken,
          inputAmount: inputAmount.toString(),
          minOutputAmount: '0',
          trader: '3192e7asquzj5KwXgjer1CfWKGBK8Y5ECo3qWjsjNfVc' // Use payer as trader
        })
      });
      
      const data = await response.json();
      
      if (data.success && data.data) {
        // The response has shard, expectedOutput, priceImpact, etc.
        const shard = data.data.shard;
        const expectedOutput = data.data.expectedOutput;
        const priceImpact = data.data.priceImpact;
        const reason = data.data.reason;
        const satisfiesCThreshold = data.data.satisfiesCThreshold;
        
        return {
          success: true,
          tradeName,
          inputAmount,
          shardId: shard.id,
          expectedOutput: BigInt(expectedOutput),
          priceImpact: priceImpact,
          reason: reason,
          satisfiesCThreshold: satisfiesCThreshold,
          shard: shard
        };
      }
      
      return {
        success: false,
        tradeName,
        error: data.error || 'Route not found'
      };
    } catch (error) {
      return {
        success: false,
        tradeName,
        error: error.message
      };
    }
  }

  async testSAMMPriceImpact() {
    console.log('\n💰 Testing SAMM Price Impact (smaller shards = better prices)...');
    
    const USDC = this.tokens.USDC.mint;
    const SOL = this.tokens.SOL.mint;
    
    // Test different trade sizes
    const trades = [
      { name: 'Tiny (10 USDC)', amount: BigInt(10 * 1e6) },
      { name: 'Small (100 USDC)', amount: BigInt(100 * 1e6) },
      { name: 'Medium (1,000 USDC)', amount: BigInt(1000 * 1e6) },
      { name: 'Large (10,000 USDC)', amount: BigInt(10000 * 1e6) },
      { name: 'Very Large (50,000 USDC)', amount: BigInt(50000 * 1e6) },
    ];
    
    const results = [];
    
    for (const trade of trades) {
      console.log(`\n  Testing: ${trade.name}`);
      const result = await this.testRouteCalculation(USDC, SOL, trade.amount, trade.name);
      
      if (result.success) {
        console.log(`  ✅ Route found:`);
        console.log(`     Shard: ${result.shardId?.slice(0, 8)}...`);
        
        if (result.expectedOutput) {
          const outputSOL = Number(result.expectedOutput) / 1e9;
          const inputUSDC = Number(result.inputAmount) / 1e6;
          const effectivePrice = inputUSDC / outputSOL;
          
          console.log(`     Output: ${outputSOL.toFixed(4)} SOL`);
          console.log(`     Effective price: ${effectivePrice.toFixed(2)} USDC/SOL`);
          console.log(`     Price impact: ${(result.priceImpact * 100).toFixed(3)}%`);
          
          results.push({
            ...result,
            outputSOL,
            inputUSDC,
            effectivePrice
          });
        } else {
          console.log(`     Decision: ${JSON.stringify(result.decision, null, 2)}`);
        }
      } else {
        console.log(`  ❌ Route failed: ${result.error}`);
      }
    }
    
    // Analyze results
    if (results.length >= 2) {
      console.log('\n📈 SAMM Analysis:');
      console.log('   Trade Size vs Price Impact:');
      results.forEach(r => {
        console.log(`   ${r.tradeName.padEnd(25)} → ${(r.priceImpact * 100).toFixed(3)}% impact`);
      });
      
      // Verify SAMM principle: larger trades should have higher price impact
      let priceImpactIncreasing = true;
      for (let i = 1; i < results.length; i++) {
        if (results[i].priceImpact < results[i-1].priceImpact) {
          priceImpactIncreasing = false;
          break;
        }
      }
      
      if (priceImpactIncreasing) {
        console.log('\n✅ SAMM VALIDATED: Price impact increases with trade size');
      } else {
        console.log('\n⚠️  SAMM WARNING: Price impact not consistently increasing');
      }
    }
    
    return results;
  }

  async testMultiShardRouting() {
    console.log('\n🔀 Testing multi-shard routing...');
    
    const USDC = this.tokens.USDC.mint;
    const SOL = this.tokens.SOL.mint;
    
    // Very large trade that should use multiple shards
    const largeAmount = BigInt(100000 * 1e6); // 100k USDC
    
    console.log('  Testing 100,000 USDC trade (should use multiple shards)...');
    const result = await this.testRouteCalculation(USDC, SOL, largeAmount, 'Huge trade');
    
    if (result.success) {
      console.log(`  ✅ Route found`);
      console.log(`     Shard: ${result.shardId.slice(0,8)}...`);
      console.log(`     Price impact: ${(result.priceImpact * 100).toFixed(2)}%`);
      console.log(`     Satisfies c-threshold: ${result.satisfiesCThreshold}`);
      
      if (!result.satisfiesCThreshold) {
        console.log('  ⚠️  Trade exceeds c-threshold - should use multiple shards');
        console.log('  ⚠️  Multi-shard routing not implemented yet');
      }
    } else {
      console.log(`  ❌ Route failed: ${result.error}`);
    }
  }

  async runAllTests() {
    console.log('🧪 SAMM Routing Complete Test Suite');
    console.log('='.repeat(60));
    
    // Test 1: Router health
    const healthy = await this.testRouterHealth();
    if (!healthy) {
      console.log('\n❌ Cannot continue - router not available');
      return;
    }
    
    // Test 2: Shard loading
    const shardsLoaded = await this.testShardLoading();
    if (!shardsLoaded) {
      console.log('\n❌ Cannot continue - no shards loaded');
      return;
    }
    
    // Test 3: Shard discovery
    const shards = await this.testShardsByPair();
    if (shards.length === 0) {
      console.log('\n❌ Cannot continue - no shards found for test pair');
      return;
    }
    
    // Test 4: SAMM price impact validation
    await this.testSAMMPriceImpact();
    
    // Test 5: Multi-shard routing
    await this.testMultiShardRouting();
    
    console.log('\n' + '='.repeat(60));
    console.log('🎉 SAMM Routing Tests Complete!');
  }
}

// Run tests
if (require.main === module) {
  const tester = new SAMMRoutingTest();
  tester.runAllTests().catch(console.error);
}

module.exports = { SAMMRoutingTest };
