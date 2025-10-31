const express = require('express');
const cors = require('cors');
const { Connection, PublicKey } = require('@solana/web3.js');
const { getAccount } = require('@solana/spl-token');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const RPC_URL = 'https://api.devnet.solana.com';
const connection = new Connection(RPC_URL, 'confirmed');

const DEPLOYMENT_FILE = process.env.DEPLOYMENT_FILE || './deployment-data/12-pools-devnet-1761849195877.json';

let pools = [];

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

function getTokenDecimals(symbol) {
  if (symbol === 'USDC' || symbol === 'USDT') return 6;
  if (symbol === 'SOL') return 9;
  if (symbol === 'ETH') return 8;
  return 6;
}

async function loadPools() {
  console.log(`Loading pools from ${DEPLOYMENT_FILE}...`);
  const data = JSON.parse(fs.readFileSync(DEPLOYMENT_FILE, 'utf8'));
  
  for (const pool of data.pools) {
    try {
      const tokenAAccount = await getAccount(connection, new PublicKey(pool.tokenAccountA));
      const tokenBAccount = await getAccount(connection, new PublicKey(pool.tokenAccountB));
      
      pools.push({
        ...pool,
        reserveA: tokenAAccount.amount,
        reserveB: tokenBAccount.amount,
        tokenADecimals: getTokenDecimals(pool.tokenASymbol),
        tokenBDecimals: getTokenDecimals(pool.tokenBSymbol)
      });
      
      console.log(`✓ Loaded ${pool.tokenASymbol}/${pool.tokenBSymbol} shard ${pool.shardNumber}`);
    } catch (error) {
      console.error(`✗ Failed to load pool ${pool.poolAddress}:`, error.message);
    }
  }
  
  console.log(`✓ Loaded ${pools.length} pools`);
}

app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'samm-router',
    pools: pools.length,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'samm-router',
    pools: pools.length,
    timestamp: new Date().toISOString()
  });
});

app.post('/api/route', async (req, res) => {
  try {
    const { tokenIn, tokenOut, amountIn } = req.body;
    
    if (!tokenIn || !tokenOut || !amountIn) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: tokenIn, tokenOut, amountIn'
      });
    }
    
    const matchingPools = pools.filter(p => 
      (p.tokenA === tokenIn && p.tokenB === tokenOut) ||
      (p.tokenB === tokenIn && p.tokenA === tokenOut)
    );
    
    if (matchingPools.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'No pools found for this token pair'
      });
    }
    
    const isForward = matchingPools[0].tokenA === tokenIn;
    
    let bestPool = null;
    let bestOutput = 0n;
    
    for (const pool of matchingPools) {
      const reserveIn = isForward ? pool.reserveA : pool.reserveB;
      const reserveOut = isForward ? pool.reserveB : pool.reserveA;
      
      const { expectedOutput } = calculateSwapOutput(
        amountIn,
        reserveIn,
        reserveOut
      );
      
      if (BigInt(expectedOutput) > bestOutput) {
        bestOutput = BigInt(expectedOutput);
        bestPool = pool;
      }
    }
    
    const reserveIn = isForward ? bestPool.reserveA : bestPool.reserveB;
    const reserveOut = isForward ? bestPool.reserveB : bestPool.reserveA;
    const decimalsOut = isForward ? bestPool.tokenBDecimals : bestPool.tokenADecimals;
    
    const { expectedOutput, minimumOutput } = calculateSwapOutput(
      amountIn,
      reserveIn,
      reserveOut
    );
    
    const priceImpact = (Number(amountIn) / Number(reserveIn)) * 100;
    
    res.json({
      success: true,
      data: {
        shard: {
          poolAddress: bestPool.poolAddress,
          shardNumber: bestPool.shardNumber,
          tokenA: bestPool.tokenA,
          tokenB: bestPool.tokenB,
          tokenASymbol: bestPool.tokenASymbol,
          tokenBSymbol: bestPool.tokenBSymbol,
          reserveA: bestPool.reserveA.toString(),
          reserveB: bestPool.reserveB.toString(),
          authority: bestPool.authority,
          tokenAccountA: bestPool.tokenAccountA,
          tokenAccountB: bestPool.tokenAccountB,
          poolTokenMint: bestPool.poolTokenMint,
          feeAccount: bestPool.feeAccount
        },
        expectedOutput: expectedOutput.toString(),
        minimumOutput: minimumOutput.toString(),
        priceImpact: priceImpact.toFixed(4),
        route: {
          input: {
            token: tokenIn,
            amount: amountIn.toString()
          },
          output: {
            token: tokenOut,
            expectedAmount: expectedOutput.toString(),
            minimumAmount: minimumOutput.toString()
          }
        }
      }
    });
    
  } catch (error) {
    console.error('Route error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.get('/api/pools', (req, res) => {
  res.json({
    success: true,
    pools: pools.map(p => ({
      poolAddress: p.poolAddress,
      pair: `${p.tokenASymbol}/${p.tokenBSymbol}`,
      shard: p.shardNumber,
      reserveA: p.reserveA.toString(),
      reserveB: p.reserveB.toString()
    }))
  });
});

async function start() {
  console.log('='.repeat(60));
  console.log('SAMM Router API - Standalone');
  console.log('='.repeat(60));
  console.log('');
  
  await loadPools();
  
  app.listen(PORT, () => {
    console.log('');
    console.log('='.repeat(60));
    console.log(`✓ Router API listening on port ${PORT}`);
    console.log('='.repeat(60));
    console.log('');
    console.log('Endpoints:');
    console.log(`  GET  /health`);
    console.log(`  GET  /api/health`);
    console.log(`  POST /api/route`);
    console.log(`  GET  /api/pools`);
    console.log('');
  });
}

start().catch(console.error);
