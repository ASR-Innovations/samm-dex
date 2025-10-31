/**
 * Full SAMM System Test
 * Deploys pools, starts router service, runs tests, generates matrix data
 */

import { spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import fetch from 'node-fetch';
import { MultiPoolDeployer } from './deploy-multiple-pools';
import { RouterTester } from './test-router-with-pools';

class FullSystemTester {
  private routerProcess?: ChildProcess;

  async run() {
    console.log('='.repeat(80));
    console.log('SAMM FULL SYSTEM TEST');
    console.log('='.repeat(80));
    console.log('');

    try {
      // Step 1: Deploy multiple pools
      console.log('Step 1: Deploying multiple pools and shards...');
      console.log('');
      
      const deployer = new MultiPoolDeployer();
      const deploymentFile = await deployer.run();
      
      console.log('');
      console.log(`✅ Pools deployed successfully`);
      console.log(`   Deployment file: ${deploymentFile}`);
      console.log('');

      // Step 2: Start router service
      console.log('Step 2: Starting router service...');
      console.log('');
      
      await this.startRouterService();
      
      console.log('');
      console.log('✅ Router service started');
      console.log('');

      // Step 3: Run routing tests
      console.log('Step 3: Running routing tests...');
      console.log('');
      
      const tester = new RouterTester(deploymentFile);
      const testResultsFile = await tester.runTests();
      
      console.log('');
      console.log('✅ Tests completed successfully');
      console.log(`   Results file: ${testResultsFile}`);
      console.log('');

      // Step 4: Generate visualizations
      console.log('Step 4: Generating visualizations...');
      console.log('');
      
      await this.generateVisualizations(testResultsFile);
      
      console.log('');
      console.log('✅ Visualizations generated');
      console.log('');

      // Step 5: Cleanup
      console.log('Step 5: Cleaning up...');
      this.stopRouterService();
      console.log('✅ Cleanup complete');
      console.log('');

      // Final summary
      this.printFinalSummary(deploymentFile, testResultsFile);

    } catch (error) {
      console.error('❌ Test failed:', error);
      this.stopRouterService();
      process.exit(1);
    }
  }

  /**
   * Start router service
   */
  private async startRouterService(): Promise<void> {
    return new Promise((resolve, reject) => {
      // Check if router service is already running
      fetch('http://localhost:3000/api/health')
        .then(() => {
          console.log('Router service is already running');
          resolve();
        })
        .catch(() => {
          // Start router service
          console.log('Starting router service...');
          
          this.routerProcess = spawn('npm', ['run', 'dev'], {
            cwd: path.join(__dirname, '../services/router'),
            stdio: 'pipe'
          });

          let started = false;

          this.routerProcess.stdout?.on('data', (data) => {
            const output = data.toString();
            console.log(output);
            
            if (output.includes('Router Service API listening') && !started) {
              started = true;
              setTimeout(() => resolve(), 2000); // Wait 2 seconds for full startup
            }
          });

          this.routerProcess.stderr?.on('data', (data) => {
            console.error(data.toString());
          });

          this.routerProcess.on('error', (error) => {
            reject(error);
          });

          // Timeout after 30 seconds
          setTimeout(() => {
            if (!started) {
              reject(new Error('Router service failed to start in time'));
            }
          }, 30000);
        });
    });
  }

  /**
   * Stop router service
   */
  private stopRouterService(): void {
    if (this.routerProcess) {
      console.log('Stopping router service...');
      this.routerProcess.kill();
      this.routerProcess = undefined;
    }
  }

  /**
   * Generate visualizations from test results
   */
  private async generateVisualizations(testResultsFile: string): Promise<void> {
    const data = JSON.parse(fs.readFileSync(testResultsFile, 'utf-8'));
    
    // Generate markdown report
    const report = this.generateMarkdownReport(data);
    const reportFile = testResultsFile.replace('.json', '-report.md');
    fs.writeFileSync(reportFile, report);
    
    console.log(`✅ Markdown report: ${reportFile}`);

    // Generate ASCII charts
    const charts = this.generateASCIICharts(data);
    const chartsFile = testResultsFile.replace('.json', '-charts.txt');
    fs.writeFileSync(chartsFile, charts);
    
    console.log(`✅ ASCII charts: ${chartsFile}`);
  }

  /**
   * Generate markdown report
   */
  private generateMarkdownReport(data: any): string {
    const lines = [
      '# SAMM Router Service Test Report',
      '',
      `**Test Date:** ${data.testRun.startTime}`,
      `**Network:** ${data.testRun.network}`,
      `**Duration:** ${(data.testRun.duration / 1000).toFixed(2)}s`,
      `**Total Transactions:** ${data.testRun.totalTransactions}`,
      '',
      '## Summary',
      '',
      `- **Average Routing Time:** ${data.routingAnalysis.avgRoutingTime.toFixed(2)}ms`,
      `- **C-Threshold Compliance Rate:** ${data.routingAnalysis.cThresholdComplianceRate.toFixed(2)}%`,
      `- **Total Fees Collected:** ${data.feeAnalysis.totalFees}`,
      `- **Average Fee per Transaction:** ${data.feeAnalysis.avgFeePerTransaction}`,
      '',
      '## Shard Distribution',
      '',
      '| Shard | Transactions | Percentage |',
      '|-------|--------------|------------|'
    ];

    for (const [shard, count] of Object.entries(data.routingAnalysis.shardDistribution)) {
      const percentage = ((count as number) / data.testRun.totalTransactions * 100).toFixed(2);
      lines.push(`| ${shard} | ${count} | ${percentage}% |`);
    }

    lines.push('');
    lines.push('## Shard Metrics');
    lines.push('');
    lines.push('| Token Pair | Shard | Transactions | Total Fees | Avg Price Impact | C-Violations |');
    lines.push('|------------|-------|--------------|------------|------------------|--------------|');

    for (const metrics of data.shardMetrics) {
      lines.push(
        `| ${metrics.tokenPair} | ${metrics.shardNumber} | ${metrics.totalTransactions} | ${metrics.totalFeesCollected} | ${metrics.avgPriceImpact.toFixed(4)}% | ${metrics.cThresholdViolations} |`
      );
    }

    lines.push('');
    lines.push('## Fee Analysis by Token Pair');
    lines.push('');
    lines.push('| Token Pair | Total Fees |');
    lines.push('|------------|------------|');

    for (const [pair, fees] of Object.entries(data.feeAnalysis.feesByTokenPair)) {
      lines.push(`| ${pair} | ${fees} |`);
    }

    lines.push('');
    lines.push('## Transaction Details');
    lines.push('');
    lines.push('| ID | Token Pair | Input | Amount | Shard | Fee | Impact | C-OK |');
    lines.push('|----|------------|-------|--------|-------|-----|--------|------|');

    for (const tx of data.transactions.slice(0, 20)) { // First 20 transactions
      lines.push(
        `| ${tx.id} | ${tx.tokenPair} | ${tx.inputToken} | ${tx.inputAmount} | ${tx.shardNumber} | ${tx.estimatedFee} | ${tx.priceImpact.toFixed(4)}% | ${tx.satisfiesCThreshold ? '✓' : '✗'} |`
      );
    }

    if (data.transactions.length > 20) {
      lines.push(`| ... | ... | ... | ... | ... | ... | ... | ... |`);
      lines.push(`| *${data.transactions.length - 20} more transactions* |`);
    }

    return lines.join('\n');
  }

  /**
   * Generate ASCII charts
   */
  private generateASCIICharts(data: any): string {
    const lines = [
      '='.repeat(80),
      'SAMM ROUTER SERVICE - ASCII CHARTS',
      '='.repeat(80),
      '',
      'SHARD DISTRIBUTION',
      '-'.repeat(80),
      ''
    ];

    // Shard distribution bar chart
    const maxCount = Math.max(...Object.values(data.routingAnalysis.shardDistribution).map(v => v as number));
    const barWidth = 50;

    for (const [shard, count] of Object.entries(data.routingAnalysis.shardDistribution)) {
      const numCount = count as number;
      const barLength = Math.floor((numCount / maxCount) * barWidth);
      const bar = '█'.repeat(barLength);
      const percentage = (numCount / data.testRun.totalTransactions * 100).toFixed(1);
      lines.push(`${shard.padEnd(20)} ${bar} ${numCount} (${percentage}%)`);
    }

    lines.push('');
    lines.push('FEE DISTRIBUTION BY TOKEN PAIR');
    lines.push('-'.repeat(80));
    lines.push('');

    // Fee distribution
    const feeValues = Object.values(data.feeAnalysis.feesByTokenPair).map(v => Number(BigInt(v as string)));
    const maxFee = Math.max(...feeValues);
    
    for (const [pair, fees] of Object.entries(data.feeAnalysis.feesByTokenPair)) {
      const feesNumber = Number(BigInt(fees as string));
      const barLength = Math.floor((feesNumber / maxFee) * barWidth);
      const bar = '█'.repeat(barLength);
      lines.push(`${pair.padEnd(15)} ${bar} ${fees}`);
    }

    lines.push('');
    lines.push('PRICE IMPACT DISTRIBUTION');
    lines.push('-'.repeat(80));
    lines.push('');

    // Price impact histogram
    const impactBuckets = [0, 0.5, 1, 2, 5, 10];
    const impactCounts = new Array(impactBuckets.length).fill(0);

    for (const tx of data.transactions) {
      for (let i = impactBuckets.length - 1; i >= 0; i--) {
        if (tx.priceImpact >= impactBuckets[i]) {
          impactCounts[i]++;
          break;
        }
      }
    }

    const maxImpactCount = Math.max(...impactCounts);
    for (let i = 0; i < impactBuckets.length; i++) {
      const label = i < impactBuckets.length - 1 
        ? `${impactBuckets[i]}% - ${impactBuckets[i + 1]}%`
        : `${impactBuckets[i]}%+`;
      const barLength = Math.floor((impactCounts[i] / maxImpactCount) * barWidth);
      const bar = '█'.repeat(barLength);
      lines.push(`${label.padEnd(15)} ${bar} ${impactCounts[i]}`);
    }

    lines.push('');
    lines.push('='.repeat(80));

    return lines.join('\n');
  }

  /**
   * Print final summary
   */
  private printFinalSummary(deploymentFile: string, testResultsFile: string): void {
    console.log('='.repeat(80));
    console.log('FULL SYSTEM TEST COMPLETE');
    console.log('='.repeat(80));
    console.log('');
    console.log('Generated Files:');
    console.log(`  1. Deployment Data: ${deploymentFile}`);
    console.log(`  2. Test Results (JSON): ${testResultsFile}`);
    console.log(`  3. Test Results (CSV): ${testResultsFile.replace('.json', '.csv')}`);
    console.log(`  4. Test Report (MD): ${testResultsFile.replace('.json', '-report.md')}`);
    console.log(`  5. ASCII Charts: ${testResultsFile.replace('.json', '-charts.txt')}`);
    console.log('');
    console.log('Next Steps:');
    console.log('  1. Review test results and matrix data');
    console.log('  2. Analyze shard distribution and routing decisions');
    console.log('  3. Verify c-threshold compliance rates');
    console.log('  4. Check fee collection across shards');
    console.log('  5. Integrate router service with frontend');
    console.log('');
    console.log('='.repeat(80));
  }
}

// Run if called directly
if (require.main === module) {
  const tester = new FullSystemTester();
  tester.run().catch(console.error);
}

export { FullSystemTester };