/**
 * Fix slippage calculation and verify token decimals
 */

const { Connection, PublicKey } = require('@solana/web3.js');
const { getMint } = require('@solana/spl-token');
const fs = require('fs');

const RPC_URL = 'https://api.devnet.solana.com';
const connection = new Connection(RPC_URL, 'confirmed');

async function verifyTokenDecimals() {
  console.log('🔍 Verifying Token Decimals\n');
  
  const tokens = [
    { symbol: 'USDC', mint: 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa', expected: 6 },
    { symbol: 'SOL', mint: '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r', expected: 9 },
    { symbol: 'USDT', mint: 'F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu', expected: 6 },
    { symbol: 'ETH', mint: '7K7yLbVHtvcP6zUk6KCCyedDLFuLdNu1eawvsL13LPd', expected: 8 },
  ];
  
  for (const token of tokens) {
    try {
      const mintInfo = await getMint(connection, new PublicKey(token.mint));
      const actual = mintInfo.decimals;
      const match = actual === token.expected ? '✅' : '❌';
      
      console.log(`${match} ${token.symbol}: ${actual} decimals (expected ${token.expected})`);
      
      if (actual !== token.expected) {
        console.log(`   ⚠️  MISMATCH! Update your deployment data!`);
      }
    } catch (error) {
      console.log(`❌ ${token.symbol}: Error fetching mint info`);
    }
  }
  
  console.log('\n');
}

async function testSlippageCalculation() {
  console.log('🧪 Testing Correct Slippage Calculation\n');
  
  // Load deployment data
  const deploymentData = JSON.parse(
    fs.readFileSync('deployment-data/12-pools-devnet-1761849195877.json', 'utf8')
  );
  
  // Find USDC/USDT shard 4
  const pool = deploymentData.pools.find(p => 
    p.poolAddress === 'EyBaC9wCz8STE31iFW9EBVfcNi4rbZukvFKVkdAJbaS7'
  );
  
  if (!pool) {
    console.error('❌ Pool not found');
    return;
  }
  
  console.log('📊 Pool Information:');
  console.log(`   Pool: ${pool.poolAddress}`);
  console.log(`   Pair: ${pool.tokenASymbol}/${pool.tokenBSymbol}`);
  console.log(`   Shard: ${pool.shardNumber}`);
  console.log(`   Liquidity A: ${pool.liquidityA} USDC`);
  console.log(`   Liquidity B: ${pool.liquidityB} USDT`);
  console.log('');
  
  // Get actual token decimals
  const usdcMint = await getMint(connection, new PublicKey(pool.tokenA));
  const usdtMint = await getMint(connection, new PublicKey(pool.tokenB));
  
  const usdcDecimals = usdcMint.decimals;
  const usdtDecimals = usdtMint.decimals;
  
  console.log('🔢 Token Decimals:');
  console.log(`   USDC: ${usdcDecimals} decimals`);
  console.log(`   USDT: ${usdtDecimals} decimals`);
  console.log('');
  
  // Convert liquidity to base units
  const reserveA = BigInt(pool.liquidityA) * BigInt(10 ** usdcDecimals); // 800000 USDC
  const reserveB = BigInt(pool.liquidityB) * BigInt(10 ** usdtDecimals); // 800000 USDT
  
  console.log('💰 Reserves (base units):');
  console.log(`   Reserve A: ${reserveA} (${Number(reserveA) / 10**usdcDecimals} USDC)`);
  console.log(`   Reserve B: ${reserveB} (${Number(reserveB) / 10**usdtDecimals} USDT)`);
  console.log('');
  
  // Test swap: 121 USDC -> USDT
  const swapAmount = BigInt(121 * 10**usdcDecimals); // 121 USDC
  
  console.log('💱 Swap Details:');
  console.log(`   Input: ${Number(swapAmount) / 10**usdcDecimals} USDC`);
  console.log(`   Input (base units): ${swapAmount}`);
  console.log('');
  
  // Calculate expected output WITH 0.3% trading fee
  const feeBps = 30n; // 0.3%
  const feeMultiplier = 10000n - feeBps;
  const amountInWithFee = (swapAmount * feeMultiplier) / 10000n;
  
  // Constant product formula: Δy = (y * Δx_fee) / (x + Δx_fee)
  const expectedOutput = (reserveB * amountInWithFee) / (reserveA + amountInWithFee);
  
  console.log('📈 Expected Output (with 0.3% fee):');
  console.log(`   ${Number(expectedOutput) / 10**usdtDecimals} USDT`);
  console.log(`   Base units: ${expectedOutput}`);
  console.log('');
  
  // Calculate minimum output with 5% slippage
  const slippageBps = 500n; // 5%
  const slippageMultiplier = 10000n - slippageBps;
  const minimumOutput = (expectedOutput * slippageMultiplier) / 10000n;
  
  console.log('✅ CORRECT Minimum Output (5% slippage):');
  console.log(`   ${Number(minimumOutput) / 10**usdtDecimals} USDT`);
  console.log(`   Base units: ${minimumOutput}`);
  console.log('');
  
  // Show the formula
  console.log('📝 Correct Formula:');
  console.log('');
  console.log('// Step 1: Apply trading fee (0.3%)');
  console.log('const amountInWithFee = (amountIn * 9970n) / 10000n;');
  console.log('');
  console.log('// Step 2: Calculate output using constant product');
  console.log('const expectedOutput = (reserveB * amountInWithFee) / (reserveA + amountInWithFee);');
  console.log('');
  console.log('// Step 3: Apply slippage tolerance (5% = 500 bps)');
  console.log('const minimumOutput = (expectedOutput * 9500n) / 10000n;');
  console.log('');
  
  // Common mistakes
  console.log('❌ Common Mistakes to Avoid:');
  console.log('');
  console.log('1. Wrong decimals:');
  console.log('   // USDT is 6 decimals, NOT 9!');
  console.log('   const wrong = 121 * 1e9; // ❌ Wrong for USDT');
  console.log('   const right = 121 * 1e6; // ✅ Correct for USDT');
  console.log('');
  console.log('2. Forgetting trading fee:');
  console.log('   // Must apply 0.3% fee BEFORE calculating output');
  console.log('   const wrong = (reserveB * amountIn) / (reserveA + amountIn); // ❌');
  console.log('   const right = (reserveB * amountInWithFee) / (reserveA + amountInWithFee); // ✅');
  console.log('');
  console.log('3. Wrong slippage calculation:');
  console.log('   const wrong = expectedOutput * 0.95; // ❌ Loses precision');
  console.log('   const right = (expectedOutput * 9500n) / 10000n; // ✅ Correct');
  console.log('');
  
  return {
    swapAmount: Number(swapAmount),
    expectedOutput: Number(expectedOutput),
    minimumOutput: Number(minimumOutput),
    usdcDecimals,
    usdtDecimals
  };
}

async function main() {
  await verifyTokenDecimals();
  const result = await testSlippageCalculation();
  
  console.log('🔧 Frontend Fix Required:\n');
  console.log('Update your token configuration to use CORRECT decimals:');
  console.log('');
  console.log('const TOKENS = {');
  console.log('  USDC: { decimals: 6 },  // ✅ Correct');
  console.log('  USDT: { decimals: 6 },  // ✅ Correct (NOT 9!)');
  console.log('  SOL: { decimals: 9 },   // ✅ Correct');
  console.log('  ETH: { decimals: 8 },   // ✅ Correct');
  console.log('};');
  console.log('');
  
  console.log('And use this swap calculation:');
  console.log('');
  console.log('function calculateSwapWithSlippage(amountIn, reserveA, reserveB, slippageBps = 500) {');
  console.log('  // Apply 0.3% trading fee');
  console.log('  const amountInWithFee = (amountIn * 9970n) / 10000n;');
  console.log('  ');
  console.log('  // Calculate expected output');
  console.log('  const expectedOutput = (reserveB * amountInWithFee) / (reserveA + amountInWithFee);');
  console.log('  ');
  console.log('  // Apply slippage tolerance');
  console.log('  const minimumOutput = (expectedOutput * (10000n - BigInt(slippageBps))) / 10000n;');
  console.log('  ');
  console.log('  return { expectedOutput, minimumOutput };');
  console.log('}');
  console.log('');
}

main().catch(console.error);
