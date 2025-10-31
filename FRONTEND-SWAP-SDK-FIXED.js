/**
 * SAMM DEX Frontend SDK - FIXED VERSION
 * 
 * Fixes:
 * 1. Correct USDT decimals (6, not 9)
 * 2. Proper slippage calculation
 * 3. Trading fee applied correctly
 */

import { Connection, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import { struct, u8, u64 } from '@solana/buffer-layout';

// CORRECT token decimals
const TOKENS = {
  'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa': { symbol: 'USDC', decimals: 6 },
  '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r': { symbol: 'SOL', decimals: 9 },
  'F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu': { symbol: 'USDT', decimals: 6 }, // ✅ FIXED: Was 9
  '7K7yLbVHtvcP6zUk6KCCyedDLFuLdNu1eawvsL13LPd': { symbol: 'ETH', decimals: 8 },
};

const PROGRAM_ID = new PublicKey('6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z');
const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ROUTER_API = 'https://divisor.school:3000';

export class ShardedDexSDK {
  constructor(connection, wallet) {
    this.connection = connection;
    this.wallet = wallet;
  }

  /**
   * Get optimal shard from router API
   */
  async getOptimalShard(tokenAMint, tokenBMint, amountIn) {
    const response = await fetch(`${ROUTER_API}/api/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tokenIn: tokenAMint,
        tokenOut: tokenBMint,
        amountIn: amountIn.toString(),
      }),
    });

    if (!response.ok) {
      throw new Error(`Router API error: ${response.statusText}`);
    }

    const data = await response.json();
    if (!data.success) {
      throw new Error(data.error || 'Failed to get route');
    }

    return data.data;
  }

  /**
   * Calculate swap output with CORRECT formula
   * 
   * CRITICAL FIXES:
   * 1. Apply 0.3% trading fee FIRST
   * 2. Use BigInt for precision
   * 3. Return both expected and minimum output
   */
  calculateSwapOutput(amountIn, reserveA, reserveB, slippageBps = 500) {
    // Convert to BigInt for precision
    const amountInBig = BigInt(amountIn);
    const reserveABig = BigInt(reserveA);
    const reserveBBig = BigInt(reserveB);

    // Step 1: Apply 0.3% trading fee (30 bps)
    const amountInWithFee = (amountInBig * 9970n) / 10000n;

    // Step 2: Constant product formula: Δy = (y * Δx_fee) / (x + Δx_fee)
    const expectedOutput = (reserveBBig * amountInWithFee) / (reserveABig + amountInWithFee);

    // Step 3: Apply slippage tolerance
    const slippageMultiplier = 10000n - BigInt(slippageBps);
    const minimumOutput = (expectedOutput * slippageMultiplier) / 10000n;

    return {
      expectedOutput: Number(expectedOutput),
      minimumOutput: Number(minimumOutput),
    };
  }

  /**
   * Get token decimals
   */
  getTokenDecimals(mintAddress) {
    const token = TOKENS[mintAddress];
    if (!token) {
      throw new Error(`Unknown token: ${mintAddress}`);
    }
    return token.decimals;
  }

  /**
   * Create swap instruction with CORRECT data layout
   */
  createSwapInstruction(
    poolAddress,
    poolAuthority,
    userTransferAuthority,
    sourceAccount,
    poolSourceAccount,
    poolDestAccount,
    destAccount,
    poolMint,
    feeAccount,
    amountIn,
    minimumAmountOut
  ) {
    const dataLayout = struct([
      u8('instruction'),
      u64('amountIn'),
      u64('minimumAmountOut'),
    ]);

    const data = Buffer.alloc(dataLayout.span);
    dataLayout.encode(
      {
        instruction: 1, // Swap instruction
        amountIn: BigInt(amountIn),
        minimumAmountOut: BigInt(minimumAmountOut),
      },
      data
    );

    const keys = [
      { pubkey: new PublicKey(poolAddress), isSigner: false, isWritable: false },
      { pubkey: new PublicKey(poolAuthority), isSigner: false, isWritable: false },
      { pubkey: userTransferAuthority, isSigner: true, isWritable: false },
      { pubkey: new PublicKey(sourceAccount), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(poolSourceAccount), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(poolDestAccount), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(destAccount), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(poolMint), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(feeAccount), isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ];

    return new TransactionInstruction({
      keys,
      programId: PROGRAM_ID,
      data,
    });
  }

  /**
   * Execute swap with FIXED calculations
   */
  async swap(tokenAMint, tokenBMint, amountIn, slippageBps = 500) {
    console.log('🔄 Starting swap...');
    console.log(`   Input: ${amountIn} base units`);
    console.log(`   Slippage: ${slippageBps / 100}%`);

    // Step 1: Get optimal shard from router
    console.log('📡 Getting optimal shard from router...');
    const route = await this.getOptimalShard(tokenAMint, tokenBMint, amountIn);
    
    const shard = route.shard;
    console.log(`✅ Selected shard ${shard.shardNumber}`);
    console.log(`   Pool: ${shard.poolAddress}`);

    // Step 2: Get token decimals (FIXED)
    const tokenADecimals = this.getTokenDecimals(tokenAMint);
    const tokenBDecimals = this.getTokenDecimals(tokenBMint);
    
    console.log(`   Token A decimals: ${tokenADecimals}`);
    console.log(`   Token B decimals: ${tokenBDecimals}`);

    // Step 3: Get reserves in base units
    const reserveA = BigInt(shard.reserveA);
    const reserveB = BigInt(shard.reserveB);

    console.log(`   Reserve A: ${Number(reserveA) / 10**tokenADecimals}`);
    console.log(`   Reserve B: ${Number(reserveB) / 10**tokenBDecimals}`);

    // Step 4: Calculate output with FIXED formula
    const { expectedOutput, minimumOutput } = this.calculateSwapOutput(
      amountIn,
      reserveA,
      reserveB,
      slippageBps
    );

    console.log(`📊 Expected output: ${expectedOutput / 10**tokenBDecimals}`);
    console.log(`📊 Minimum output: ${minimumOutput / 10**tokenBDecimals}`);
    console.log(`📊 Expected (raw): ${expectedOutput}`);
    console.log(`📊 Minimum (raw): ${minimumOutput}`);

    // Step 5: Get user token accounts
    const userPublicKey = this.wallet.publicKey;
    
    // Find or create token accounts
    const sourceAccount = await this.getAssociatedTokenAddress(userPublicKey, new PublicKey(tokenAMint));
    const destAccount = await this.getAssociatedTokenAddress(userPublicKey, new PublicKey(tokenBMint));

    console.log(`   Source account: ${sourceAccount.toString()}`);
    console.log(`   Dest account: ${destAccount.toString()}`);

    // Step 6: Build transaction
    const swapInstruction = this.createSwapInstruction(
      shard.poolAddress,
      shard.authority,
      userPublicKey,
      sourceAccount,
      shard.tokenAccountA,
      shard.tokenAccountB,
      destAccount,
      shard.poolTokenMint,
      shard.feeAccount,
      amountIn,
      minimumOutput // ✅ FIXED: Using correct minimum output
    );

    const transaction = new Transaction().add(swapInstruction);
    transaction.feePayer = userPublicKey;
    transaction.recentBlockhash = (await this.connection.getLatestBlockhash()).blockhash;

    console.log('🔐 Requesting wallet signature...');

    // Step 7: Sign and send
    const signed = await this.wallet.signTransaction(transaction);
    
    console.log('📤 Sending transaction...');
    
    const signature = await this.connection.sendRawTransaction(signed.serialize(), {
      skipPreflight: false,
      preflightCommitment: 'confirmed',
    });

    console.log(`✅ Transaction sent: ${signature}`);
    console.log('⏳ Confirming...');

    await this.connection.confirmTransaction(signature, 'confirmed');

    console.log('✅ Swap completed!');

    return {
      success: true,
      signature,
      expectedOutput,
      minimumOutput,
      actualOutput: expectedOutput, // Would need to parse logs for actual
    };
  }

  /**
   * Get associated token address
   */
  async getAssociatedTokenAddress(owner, mint) {
    const [address] = await PublicKey.findProgramAddress(
      [
        owner.toBuffer(),
        TOKEN_PROGRAM_ID.toBuffer(),
        mint.toBuffer(),
      ],
      new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
    );
    return address;
  }

  /**
   * Get quote without executing swap
   */
  async getQuote(tokenAMint, tokenBMint, amountIn, slippageBps = 500) {
    const route = await this.getOptimalShard(tokenAMint, tokenBMint, amountIn);
    const shard = route.shard;

    const { expectedOutput, minimumOutput } = this.calculateSwapOutput(
      amountIn,
      shard.reserveA,
      shard.reserveB,
      slippageBps
    );

    const tokenBDecimals = this.getTokenDecimals(tokenBMint);

    return {
      shard: shard.shardNumber,
      poolAddress: shard.poolAddress,
      expectedOutput,
      minimumOutput,
      expectedOutputDecimal: expectedOutput / 10**tokenBDecimals,
      minimumOutputDecimal: minimumOutput / 10**tokenBDecimals,
      priceImpact: route.priceImpact,
    };
  }
}

// React Hook
export function useShardedDex(wallet, connection) {
  const [sdk, setSdk] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (wallet && connection) {
      setSdk(new ShardedDexSDK(connection, wallet));
    }
  }, [wallet, connection]);

  const executeSwap = async (tokenA, tokenB, amount, slippage = 500) => {
    setLoading(true);
    setError(null);

    try {
      const result = await sdk.swap(tokenA, tokenB, amount, slippage);
      return result;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const getQuote = async (tokenA, tokenB, amount, slippage = 500) => {
    try {
      return await sdk.getQuote(tokenA, tokenB, amount, slippage);
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  return { sdk, executeSwap, getQuote, loading, error };
}

export default ShardedDexSDK;
