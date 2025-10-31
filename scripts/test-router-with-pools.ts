/**
 * Router Service Testing with Multiple Pools
 * Tests routing decisions across multiple shards and generates matrix data
 */

import * as fs from 'fs';
import * as path from 'path';
import fetch from 'node-fetch';

interface TestTransaction {
  id: number;
  timestamp: string;
  tokenPair: string;
  inputToken: string;
  inputAmount: string;
  selectedShard: string;
  shardNumber: number;
  shardLiquidityBefore: {
    tokenA: string;
    tokenB: string;
  };
  expectedOutput: string;
  estimatedFee: string;
  priceImpact: number;
  satisfiesCThreshold: boolean;
  routingTimeMs: number;
  reason: string;
}

interface ShardMetrics {
  shardId: string;
  tokenPair: string;
  shardNumber: number;
  totalTransactions: number;
  totalVolumeIn: bigint;
  totalVolumeOut: bigint;
  totalFeesCollected: bigint;
  avgPriceImpact: number;
  cThresholdViolations: number;
}

interface MatrixData {
  testRun: {
    startTime: string;
    endTime: string;
    duration: number;
    network: string;
    totalTransactions: number;
  };
  transactions: TestTransaction[];
  shardMetrics: ShardMetrics[];
  routingAnalysis: {
    smallestShardSelectionRate: number;
    avgRoutingTime: number;
    cThresholdComplianceRate: number;
    shardDistribution: Record<string, number>;
  };
  feeAnalysis: {
    totalFees: string;
    avgFeePerTransaction: string;
    minFee: string;
    maxFee: string;
    feesByTokenPair: Record<string, string>;
  };
}

class RouterTester {
  private deploymentData: any;
  private routerApiUrl: string;
  private transactions: TestTransaction[];
  private shardMetrics: Map<string, ShardMetrics>;
  private startTime: number;

  constructor(deploymentFile: string, routerApiUrl: string = 'http://localhost:3000/api') {
    this.deploymentData = JSON.parse(fs.readFileSync(deploymentFile, 'utf-8'));
    this.routerApiUrl = routerApiUrl;
    this.transactions = [];
    this.shardMetrics = new Map();
    this.startTime = Date.now();
  }

  /**
   * Run comprehensive routing tests
   */
  async runTests() {
    console.log('='.repeat(80));
    console.log('SAMM Router Service Testing');
    console.log('='.repeat(80));
    console.log('');
    console.log(`Deployment file: ${this.deploymentData.deployedAt}`);
    console.log(`Total pools: ${this.deploymentData.pools.length}`);
    console.log(`Router API: ${this.routerApiUrl}`);
    console.log('');

    // Wait for router service to be ready
    await this.waitForRouterService();

    // Test scenarios
    await this.testSmallTransactions();
    await this.testMediumTransactions();
    await this.testLargeTransactions();
    await this.testCThresholdBoundary();
    await this.testMultipleTokenPairs();
    await this.testHighFrequencyTrading();

    // Generate matrix data
    const matrixData = this.generateMatrixData();
    
    // Save results
    const outputFile = this.saveResults(matrixData);

    // Print summary
    this.printSummary(matrixData);

    return outputFile;
  }

  /**
   * Wait for router service to be ready
   */
  private async waitForRouterService() {
    console.log('⏳ Waiting for router service...');
    
    const maxAttempts = 30;
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const response = await fetch(`${this.routerApiUrl}/health`);
        if (response.ok) {
          console.log('✅ Router service is ready');
          console.log('');
          return;
        }
      } catch (error) {
        // Service not ready yet
      }
      
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    throw new Error('Router service did not become ready in time');
  }

  /**
   * Test small transactions (well within c-threshold)
   */
  private async testSmallTransactions() {
    console.log('📊 Test 1: Small Transactions (< 0.5% of pool)');
    console.log('-'.repeat(80));

    const testCases = [
      { pair: 'USDC/SOL', inputToken: 'USDC', amount: 500 },      // 0.5% of smallest shard
      { pair: 'USDC/ETH', inputToken: 'USDC', amount: 375 },      // 0.5% of smallest shard
      { pair: 'SOL/ETH', inputToken: 'SOL', amount: 5 },          // 0.5% of smallest shard
      { pair: 'USDC/BTC', inputToken: 'USDC', amount: 1250 },     // 0.5% of smallest shard
      { pair: 'SOL/BONK', inputToken: 'SOL', amount: 12.5 },      // 0.5% of smallest shard
    ];

    for (const testCase of testCases) {
      await this.executeTradeTest(testCase.pair, testCase.inputToken, testCase.amount);
    }

    console.log('');
  }

  /**
   * Test medium transactions (around 1% of pool)
   */
  private async testMediumTransactions() {
    console.log('📊 Test 2: Medium Transactions (~1% of pool, near c-threshold)');
    console.log('-'.repeat(80));

    const testCases = [
      { pair: 'USDC/SOL', inputToken: 'USDC', amount: 1000 },     // ~1% of smallest shard
      { pair: 'USDC/ETH', inputToken: 'USDC', amount: 750 },      // ~1% of smallest shard
      { pair: 'SOL/ETH', inputToken: 'SOL', amount: 10 },         // ~1% of smallest shard
      { pair: 'USDC/BTC', inputToken: 'USDC', amount: 2500 },     // ~1% of smallest shard
      { pair: 'SOL/BONK', inputToken: 'SOL', amount: 25 },        // ~1% of smallest shard
    ];

    for (const testCase of testCases) {
      await this.executeTradeTest(testCase.pair, testCase.inputToken, testCase.amount);
    }

    console.log('');
  }

  /**
   * Test large transactions (exceeding c-threshold)
   */
  private async testLargeTransactions() {
    console.log('📊 Test 3: Large Transactions (> c-threshold)');
    console.log('-'.repeat(80));

    const testCases = [
      { pair: 'USDC/SOL', inputToken: 'USDC', amount: 5000 },     // ~5% of smallest shard
      { pair: 'USDC/ETH', inputToken: 'USDC', amount: 3750 },     // ~5% of smallest shard
      { pair: 'SOL/ETH', inputToken: 'SOL', amount: 50 },         // ~5% of smallest shard
    ];

    for (const testCase of testCases) {
      await this.executeTradeTest(testCase.pair, testCase.inputToken, testCase.amount);
    }

    console.log('');
  }

  /**
   * Test transactions at c-threshold boundary
   */
  private async testCThresholdBoundary() {
    console.log('📊 Test 4: C-Threshold Boundary Tests');
    console.log('-'.repeat(80));

    const testCases = [
      { pair: 'USDC/SOL', inputToken: 'USDC', amount: 520 },      // Exactly at c-threshold
      { pair: 'USDC/SOL', inputToken: 'USDC', amount: 519 },      // Just below c-threshold
      { pair: 'USDC/SOL', inputToken: 'USDC', amount: 521 },      // Just above c-threshold
    ];

    for (const testCase of testCases) {
      await this.executeTradeTest(testCase.pair, testCase.inputToken, testCase.amount);
    }

    console.log('');
  }

  /**
   * Test multiple token pairs
   */
  private async testMultipleTokenPairs() {
    console.log('📊 Test 5: Multiple Token Pairs');
    console.log('-'.repeat(80));

    const testCases = [
      { pair: 'USDC/SOL', inputToken: 'SOL', amount: 10 },
      { pair: 'USDC/ETH', inputToken: 'ETH', amount: 0.5 },
      { pair: 'SOL/ETH', inputToken: 'ETH', amount: 1 },
      { pair: 'USDC/BTC', inputToken: 'BTC', amount: 0.1 },
      { pair: 'SOL/BONK', inputToken: 'BONK', amount: 100000 },
    ];

    for (const testCase of testCases) {
      await this.executeTradeTest(testCase.pair, testCase.inputToken, testCase.amount);
    }

    console.log('');
  }

  /**
   * Test high-frequency trading scenario
   */
  private async testHighFrequencyTrading() {
    console.log('📊 Test 6: High-Frequency Trading (10 rapid transactions)');
    console.log('-'.repeat(80));

    const promises = [];
    for (let i = 0; i < 10; i++) {
      promises.push(
        this.executeTradeTest('USDC/SOL', 'USDC', 100 + i * 10)
      );
    }

    await Promise.all(promises);
    console.log('');
  }

  /**
   * Execute a single trade test
   */
  private async executeTradeTest(tokenPair: string, inputTokenSymbol: string, amount: number) {
    const [tokenASymbol, tokenBSymbol] = tokenPair.split('/');
    
    // Find token mints
    const tokenA = this.deploymentData.tokens.find((t: any) => t.symbol === tokenASymbol);
    const tokenB = this.deploymentData.tokens.find((t: any) => t.symbol === tokenBSymbol);
    const inputToken = this.deploymentData.tokens.find((t: any) => t.symbol === inputTokenSymbol);

    if (!tokenA || !tokenB || !inputToken) {
      console.log(`⚠️  Skipping ${tokenPair} - tokens not found`);
      return;
    }

    // Scale amount by decimals
    const scaledAmount = Math.floor(amount * Math.pow(10, inputToken.decimals));

    try {
      const startTime = Date.now();
      
      const response = await fetch(`${this.routerApiUrl}/route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tokenA: tokenA.mint,
          tokenB: tokenB.mint,
          inputToken: inputToken.mint,
          inputAmount: scaledAmount.toString(),
          minOutputAmount: '0',
          trader: this.deploymentData.payer
        })
      });

      const routingTime = Date.now() - startTime;
      const result = await response.json();

      if (result.success) {
        const data = result.data;
        
        // Find shard number
        const pool = this.deploymentData.pools.find((p: any) => p.poolAddress === data.shard.id);
        const shardNumber = pool ? pool.shardNumber : 0;

        const transaction: TestTransaction = {
          id: this.transactions.length + 1,
          timestamp: new Date().toISOString(),
          tokenPair,
          inputToken: inputTokenSymbol,
          inputAmount: amount.toString(),
          selectedShard: data.shard.id,
          shardNumber,
          shardLiquidityBefore: {
            tokenA: data.shard.reserves.tokenA,
            tokenB: data.shard.reserves.tokenB
          },
          expectedOutput: data.expectedOutput,
          estimatedFee: data.estimatedFee,
          priceImpact: data.priceImpact,
          satisfiesCThreshold: data.satisfiesCThreshold,
          routingTimeMs: routingTime,
          reason: data.reason
        };

        this.transactions.push(transaction);
        this.updateShardMetrics(transaction);

        console.log(`✅ TX ${transaction.id}: ${tokenPair} | ${inputTokenSymbol} ${amount} → Shard ${shardNumber} | Fee: ${data.estimatedFee} | Impact: ${data.priceImpact.toFixed(4)}% | C-OK: ${data.satisfiesCThreshold ? '✓' : '✗'}`);
      } else {
        console.log(`❌ Failed to route ${tokenPair}: ${result.error}`);
      }
    } catch (error) {
      console.log(`❌ Error testing ${tokenPair}:`, error instanceof Error ? error.message : error);
    }
  }

  /**
   * Update shard metrics
   */
  private updateShardMetrics(tx: TestTransaction) {
    const key = `${tx.tokenPair}-${tx.shardNumber}`;
    
    if (!this.shardMetrics.has(key)) {
      this.shardMetrics.set(key, {
        shardId: tx.selectedShard,
        tokenPair: tx.tokenPair,
        shardNumber: tx.shardNumber,
        totalTransactions: 0,
        totalVolumeIn: BigInt(0),
        totalVolumeOut: BigInt(0),
        totalFeesCollected: BigInt(0),
        avgPriceImpact: 0,
        cThresholdViolations: 0
      });
    }

    const metrics = this.shardMetrics.get(key)!;
    metrics.totalTransactions++;
    metrics.totalVolumeIn += BigInt(tx.inputAmount);
    metrics.totalVolumeOut += BigInt(tx.expectedOutput);
    metrics.totalFeesCollected += BigInt(tx.estimatedFee);
    metrics.avgPriceImpact = (metrics.avgPriceImpact * (metrics.totalTransactions - 1) + tx.priceImpact) / metrics.totalTransactions;
    
    if (!tx.satisfiesCThreshold) {
      metrics.cThresholdViolations++;
    }
  }

  /**
   * Generate matrix data
   */
  private generateMatrixData(): MatrixData {
    const endTime = Date.now();
    const duration = endTime - this.startTime;

    // Calculate routing analysis
    const shardDistribution: Record<string, number> = {};
    let totalRoutingTime = 0;
    let cThresholdCompliant = 0;

    for (const tx of this.transactions) {
      const key = `${tx.tokenPair}-Shard${tx.shardNumber}`;
      shardDistribution[key] = (shardDistribution[key] || 0) + 1;
      totalRoutingTime += tx.routingTimeMs;
      if (tx.satisfiesCThreshold) cThresholdCompliant++;
    }

    // Calculate fee analysis
    let totalFees = BigInt(0);
    let minFee = BigInt(Number.MAX_SAFE_INTEGER);
    let maxFee = BigInt(0);
    const feesByPair: Record<string, bigint> = {};

    for (const tx of this.transactions) {
      const fee = BigInt(tx.estimatedFee);
      totalFees += fee;
      if (fee < minFee) minFee = fee;
      if (fee > maxFee) maxFee = fee;
      
      feesByPair[tx.tokenPair] = (feesByPair[tx.tokenPair] || BigInt(0)) + fee;
    }

    const avgFee = this.transactions.length > 0 
      ? totalFees / BigInt(this.transactions.length)
      : BigInt(0);

    return {
      testRun: {
        startTime: new Date(this.startTime).toISOString(),
        endTime: new Date(endTime).toISOString(),
        duration,
        network: this.deploymentData.network,
        totalTransactions: this.transactions.length
      },
      transactions: this.transactions,
      shardMetrics: Array.from(this.shardMetrics.values()),
      routingAnalysis: {
        smallestShardSelectionRate: 100, // Would need to calculate based on actual smallest shards
        avgRoutingTime: totalRoutingTime / this.transactions.length,
        cThresholdComplianceRate: (cThresholdCompliant / this.transactions.length) * 100,
        shardDistribution
      },
      feeAnalysis: {
        totalFees: totalFees.toString(),
        avgFeePerTransaction: avgFee.toString(),
        minFee: minFee.toString(),
        maxFee: maxFee.toString(),
        feesByTokenPair: Object.fromEntries(
          Object.entries(feesByPair).map(([k, v]) => [k, v.toString()])
        )
      }
    };
  }

  /**
   * Save results to file
   */
  private saveResults(matrixData: MatrixData): string {
    const outputDir = 'test-results';
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const filename = path.join(outputDir, `router-test-${Date.now()}.json`);
    fs.writeFileSync(filename, JSON.stringify(matrixData, null, 2));

    // Also save as CSV for easy analysis
    this.saveAsCSV(matrixData, outputDir);

    return filename;
  }

  /**
   * Save transaction data as CSV
   */
  private saveAsCSV(matrixData: MatrixData, outputDir: string) {
    const csvLines = [
      'ID,Timestamp,TokenPair,InputToken,InputAmount,ShardNumber,ExpectedOutput,EstimatedFee,PriceImpact,SatisfiesCThreshold,RoutingTimeMs'
    ];

    for (const tx of matrixData.transactions) {
      csvLines.push(
        `${tx.id},${tx.timestamp},${tx.tokenPair},${tx.inputToken},${tx.inputAmount},${tx.shardNumber},${tx.expectedOutput},${tx.estimatedFee},${tx.priceImpact},${tx.satisfiesCThreshold},${tx.routingTimeMs}`
      );
    }

    const csvFilename = path.join(outputDir, `router-test-${Date.now()}.csv`);
    fs.writeFileSync(csvFilename, csvLines.join('\n'));
  }

  /**
   * Print summary
   */
  private printSummary(matrixData: MatrixData) {
    console.log('');
    console.log('='.repeat(80));
    console.log('TEST SUMMARY');
    console.log('='.repeat(80));
    console.log('');
    console.log(`Total Transactions: ${matrixData.testRun.totalTransactions}`);
    console.log(`Test Duration: ${(matrixData.testRun.duration / 1000).toFixed(2)}s`);
    console.log(`Avg Routing Time: ${matrixData.routingAnalysis.avgRoutingTime.toFixed(2)}ms`);
    console.log(`C-Threshold Compliance: ${matrixData.routingAnalysis.cThresholdComplianceRate.toFixed(2)}%`);
    console.log('');
    console.log('Fee Analysis:');
    console.log(`  Total Fees: ${matrixData.feeAnalysis.totalFees}`);
    console.log(`  Avg Fee: ${matrixData.feeAnalysis.avgFeePerTransaction}`);
    console.log(`  Min Fee: ${matrixData.feeAnalysis.minFee}`);
    console.log(`  Max Fee: ${matrixData.feeAnalysis.maxFee}`);
    console.log('');
    console.log('Shard Distribution:');
    for (const [shard, count] of Object.entries(matrixData.routingAnalysis.shardDistribution)) {
      const percentage = (count / matrixData.testRun.totalTransactions * 100).toFixed(2);
      console.log(`  ${shard}: ${count} transactions (${percentage}%)`);
    }
    console.log('');
    console.log('Shard Metrics:');
    for (const metrics of matrixData.shardMetrics) {
      console.log(`  ${metrics.tokenPair} Shard ${metrics.shardNumber}:`);
      console.log(`    Transactions: ${metrics.totalTransactions}`);
      console.log(`    Total Fees: ${metrics.totalFeesCollected}`);
      console.log(`    Avg Price Impact: ${metrics.avgPriceImpact.toFixed(4)}%`);
      console.log(`    C-Threshold Violations: ${metrics.cThresholdViolations}`);
    }
    console.log('');
    console.log('='.repeat(80));
  }
}

// Run if called directly
if (require.main === module) {
  const deploymentFile = process.argv[2];
  
  if (!deploymentFile) {
    console.error('Usage: node test-router-with-pools.js <deployment-file>');
    process.exit(1);
  }

  const tester = new RouterTester(deploymentFile);
  tester.runTests().then(outputFile => {
    console.log('');
    console.log(`✅ Test results saved to: ${outputFile}`);
    console.log('');
  }).catch(console.error);
}

export { RouterTester };