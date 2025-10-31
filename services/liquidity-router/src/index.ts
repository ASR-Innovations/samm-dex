import express from 'express';
import cors from 'cors';
import { Connection, PublicKey } from '@solana/web3.js';
import { LiquidityRouter } from './LiquidityRouter';

const app = express();
const PORT = process.env.PORT || 3001;
const RPC_URL = process.env.RPC_URL || 'https://api.devnet.solana.com';

app.use(cors());
app.use(express.json());

const connection = new Connection(RPC_URL, 'confirmed');
const liquidityRouter = new LiquidityRouter(connection);

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    service: 'liquidity-router',
    timestamp: new Date().toISOString()
  });
});

// Get optimal liquidity distribution
app.post('/api/liquidity/distribute', async (req, res) => {
  try {
    const { tokenA, tokenB, totalLiquidity, shards } = req.body;

    if (!tokenA || !tokenB || !totalLiquidity || !shards) {
      return res.status(400).json({ 
        error: 'Missing required fields: tokenA, tokenB, totalLiquidity, shards' 
      });
    }

    const distribution = await liquidityRouter.distributeOptimalLiquidity(
      new PublicKey(tokenA),
      new PublicKey(tokenB),
      totalLiquidity,
      shards
    );

    res.json({
      success: true,
      distribution,
      totalAllocated: distribution.reduce((sum, d) => sum + d.amount, 0)
    });
  } catch (error: any) {
    console.error('Liquidity distribution error:', error);
    res.status(500).json({ 
      error: 'Failed to calculate liquidity distribution',
      message: error.message 
    });
  }
});

// Get fillup strategy for existing pools
app.post('/api/liquidity/fillup', async (req, res) => {
  try {
    const { tokenA, tokenB, additionalLiquidity, existingPools } = req.body;

    if (!tokenA || !tokenB || !additionalLiquidity || !existingPools) {
      return res.status(400).json({ 
        error: 'Missing required fields: tokenA, tokenB, additionalLiquidity, existingPools' 
      });
    }

    const strategy = await liquidityRouter.getFillupStrategy(
      new PublicKey(tokenA),
      new PublicKey(tokenB),
      additionalLiquidity,
      existingPools
    );

    res.json({
      success: true,
      strategy,
      totalToAdd: strategy.reduce((sum, s) => sum + s.amountToAdd, 0)
    });
  } catch (error: any) {
    console.error('Fillup strategy error:', error);
    res.status(500).json({ 
      error: 'Failed to calculate fillup strategy',
      message: error.message 
    });
  }
});

// Analyze current liquidity distribution
app.post('/api/liquidity/analyze', async (req, res) => {
  try {
    const { pools } = req.body;

    if (!pools || !Array.isArray(pools)) {
      return res.status(400).json({ 
        error: 'Missing or invalid pools array' 
      });
    }

    const analysis = liquidityRouter.analyzeLiquidityDistribution(pools);

    res.json({
      success: true,
      analysis
    });
  } catch (error: any) {
    console.error('Liquidity analysis error:', error);
    res.status(500).json({ 
      error: 'Failed to analyze liquidity',
      message: error.message 
    });
  }
});

app.listen(PORT, () => {
  console.log(`🌊 SAMM Liquidity Router running on port ${PORT}`);
  console.log(`📡 Connected to: ${RPC_URL}`);
  console.log(`🔗 API endpoints:`);
  console.log(`   POST /api/liquidity/distribute - Calculate optimal distribution`);
  console.log(`   POST /api/liquidity/fillup - Get fillup strategy`);
  console.log(`   POST /api/liquidity/analyze - Analyze current distribution`);
});
