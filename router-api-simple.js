const express = require('express');
const cors = require('cors');
const { Connection, PublicKey } = require('@solana/web3.js');
const { getAccount } = require('@solana/spl-token');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const RPC_URL = 'https://api.devnet.solana.com';
const connection = new Connection(RPC_URL, 'confirmed');

app.use(cors());
app.use(express.json());

const deploymentData = JSON.parse(
  fs.readFileSync('deployment-data/12-pools-devnet-1761849195877.json', 'utf8')
);

const DECIMALS = {
  'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa': 6,
  'F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu': 6,
  '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r': 9,
  '7K7yLbVHtvcP6zUk6KCCyedDLFuLdNu1eawvsL13LPd': 8
};

function calculateSwapOutput(amountIn, reserveA, reserveB) {
  const amountInBig = BigInt(amountIn);
  const reserveABig = BigInt(reserveA);
  const reserveBBig = BigInt(reserveB);
  const amountInWithFee = (amountInBig * 9970n) / 10000n;
  const expectedOutput = (reserveBBig * amountInWithFee) / (reserveABig + amountInWithFee);
  return Number(expectedOutput);
}

app.get('/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

app.post('/api/route', async (req, res) => {
  try {
    const { tokenIn, tokenOut, amountIn } = req.body;
    
    const pools = deploymentData.pools.filter(p => 
      (p.tokenA === tokenIn && p.tokenB === tokenOut) ||
      (p.tokenA === tokenOut && p.tokenB === tokenIn)
    );
    
    if (pools.length === 0) {
      return res.json({ success: false, error: 'No pools found for token pair' });
    }
    
    let bestPool = null;
    let bestOutput = 0;
    
    for (const pool of pools) {
      try {
        const tokenAAccount = await getAccount(connection, new PublicKey(pool.tokenAccountA));
        const tokenBAccount = await getAccount(connection, new PublicKey(pool.tokenAccountB));
        
        const reserveA = tokenAAccount.amount;
        const reserveB = tokenBAccount.amount;
        
        const isForward = pool.tokenA === tokenIn;
        const output = isForward 
          ? calculateSwapOutput(amountIn, reserveA, reserveB)
          : calculateSwapOutput(amountIn, reserveB, reserveA);
        
        if (output > bestOutput) {
          bestOutput = output;
          bestPool = {
            poolAddress: pool.poolAddress,
            shardNumber: pool.shardNumber,
            authority: pool.authority,
            tokenAccountA: pool.tokenAccountA,
            tokenAccountB: pool.tokenAccountB,
            poolTokenMint: pool.poolTokenMint,
            feeAccount: pool.feeAccount,
            tokenA: pool.tokenA,
            tokenB: pool.tokenB,
            reserveA: reserveA.toString(),
            reserveB: reserveB.toString(),
            expectedOutput: bestOutput
          };
        }
      } catch (e) {
        console.error(`Error checking pool ${pool.poolAddress}:`, e.message);
      }
    }
    
    if (!bestPool) {
      return res.json({ success: false, error: 'No valid pools available' });
    }
    
    res.json({
      success: true,
      data: {
        shard: bestPool,
        expectedOutput: bestOutput,
        priceImpact: 0.3
      }
    });
    
  } catch (error) {
    console.error('Route error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/shards', (req, res) => {
  res.json({
    success: true,
    shards: deploymentData.pools.map(p => ({
      poolAddress: p.poolAddress,
      pair: `${p.tokenASymbol}/${p.tokenBSymbol}`,
      shard: p.shardNumber
    }))
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Router API running on port ${PORT}`);
  console.log(`Loaded ${deploymentData.pools.length} pools`);
});
