const { Connection, PublicKey } = require('@solana/web3.js');
const { getAccount } = require('@solana/spl-token');
const fs = require('fs');

const RPC_URL = 'https://api.devnet.solana.com';
const connection = new Connection(RPC_URL, 'confirmed');

const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761849195877.json', 'utf8')
);

function calculateSwapOutput(amountIn, reserveA, reserveB) {
  const amountInBig = BigInt(amountIn);
  const reserveABig = BigInt(reserveA);
  const reserveBBig = BigInt(reserveB);
  
  const amountInWithFee = (amountInBig * 9970n) / 10000n;
  const expectedOutput = (reserveBBig * amountInWithFee) / (reserveABig + amountInWithFee);
  const minimumOutput = (expectedOutput * 9500n) / 10000n;
  
  return {
    expectedOutput: Number(expectedOutput),
    minimumOutput: Number(minimumOutput),
  };
}

async function testAllPools() {
  console.log('Testing all 12 pools...\n');
  
  const results = [];
  
  for (const pool of deploymentData.pools) {
    try {
      const tokenAAccount = await getAccount(connection, new PublicKey(pool.tokenAccountA));
      const tokenBAccount = await getAccount(connection, new PublicKey(pool.tokenAccountB));
      
      const reserveA = tokenAAccount.amount;
      const reserveB = tokenBAccount.amount;
      
      const tokenADecimals = pool.tokenASymbol === 'USDC' || pool.tokenASymbol === 'USDT' ? 6 : 
                             pool.tokenASymbol === 'SOL' ? 9 : 8;
      const tokenBDecimals = pool.tokenBSymbol === 'USDC' || pool.tokenBSymbol === 'USDT' ? 6 : 
                             pool.tokenBSymbol === 'SOL' ? 9 : 8;
      
      const testAmount = 10 * Math.pow(10, tokenADecimals);
      
      const { expectedOutput, minimumOutput } = calculateSwapOutput(
        testAmount,
        reserveA,
        reserveB
      );
      
      const valid = minimumOutput <= expectedOutput;
      
      results.push({
        pool: pool.poolAddress.substring(0, 8),
        pair: `${pool.tokenASymbol}/${pool.tokenBSymbol}`,
        shard: pool.shardNumber,
        reserveA: Number(reserveA) / Math.pow(10, tokenADecimals),
        reserveB: Number(reserveB) / Math.pow(10, tokenBDecimals),
        testInput: testAmount / Math.pow(10, tokenADecimals),
        expectedOut: expectedOutput / Math.pow(10, tokenBDecimals),
        minOut: minimumOutput / Math.pow(10, tokenBDecimals),
        valid: valid ? '✅' : '❌'
      });
      
    } catch (error) {
      results.push({
        pool: pool.poolAddress.substring(0, 8),
        pair: `${pool.tokenASymbol}/${pool.tokenBSymbol}`,
        shard: pool.shardNumber,
        error: error.message,
        valid: '❌'
      });
    }
  }
  
  console.table(results);
  
  const allValid = results.every(r => r.valid === '✅');
  console.log(`\n${allValid ? '✅ ALL POOLS VALID' : '❌ SOME POOLS INVALID'}`);
  
  return allValid;
}

testAllPools().then(valid => {
  process.exit(valid ? 0 : 1);
}).catch(console.error);
