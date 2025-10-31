/**
 * SAMM Frontend Swap SDK
 * 
 * Complete swap integration for frontend applications
 * Works with Phantom, Solflare, and other Solana wallets
 */

import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';

import {
  TOKEN_PROGRAM_ID,
  getOrCreateAssociatedTokenAccount,
  getAccount,
} from '@solana/spl-token';

// Configuration
const SAMM_CONFIG = {
  programId: '6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z',
  rpcUrl: 'https://api.devnet.solana.com',
  routerApiUrl: 'http://209.38.123.139:3000',
  network: 'devnet',
};

/**
 * SAMM Swap Client
 */
export class SAMMSwapClient {
  constructor(connection, wallet) {
    this.connection = connection || new Connection(SAMM_CONFIG.rpcUrl, 'confirmed');
    this.wallet = wallet; // Phantom/Solflare wallet
    this.programId = new PublicKey(SAMM_CONFIG.programId);
  }

  /**
   * Get optimal shard for swap using Router API
   */
  async getOptimalShard(tokenA, tokenB, inputToken, outputAmount) {
    try {
      const response = await fetch(`${SAMM_CONFIG.routerApiUrl}/api/route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tokenA,
          tokenB,
          inputToken,
          outputAmount,
        }),
      });

      const data = await response.json();
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to get routing');
      }

      return data.decision.shard;
    } catch (error) {
      console.error('Router API error:', error);
      // Fallback: return null to use manual shard selection
      return null;
    }
  }

  /**
   * Execute swap on specific shard
   * 
   * @param {Object} pool - Pool/shard information
   * @param {number} swapAmount - Amount to swap (in base units)
   * @param {number} minimumOutput - Minimum output amount (slippage protection)
   * @returns {Promise<string>} Transaction signature
   */
  async executeSwap(pool, swapAmount, minimumOutput) {
    if (!this.wallet || !this.wallet.publicKey) {
      throw new Error('Wallet not connected');
    }

    // Get user token accounts
    const userSourceAccount = await getOrCreateAssociatedTokenAccount(
      this.connection,
      this.wallet, // Will use wallet for signing
      new PublicKey(pool.tokenA),
      this.wallet.publicKey
    );

    const userDestAccount = await getOrCreateAssociatedTokenAccount(
      this.connection,
      this.wallet,
      new PublicKey(pool.tokenB),
      this.wallet.publicKey
    );

    // Build swap instruction
    const swapInstruction = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: new PublicKey(pool.poolAddress), isSigner: false, isWritable: false },
        { pubkey: new PublicKey(pool.authority), isSigner: false, isWritable: false },
        { pubkey: this.wallet.publicKey, isSigner: true, isWritable: false },
        { pubkey: userSourceAccount.address, isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.tokenAccountA), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.tokenAccountB), isSigner: false, isWritable: true },
        { pubkey: userDestAccount.address, isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.poolTokenMint), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.feeAccount), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(pool.tokenA), isSigner: false, isWritable: false },
        { pubkey: new PublicKey(pool.tokenB), isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from([
        1, // Swap instruction discriminator
        ...new Uint8Array(new BigUint64Array([BigInt(swapAmount)]).buffer),
        ...new Uint8Array(new BigUint64Array([BigInt(minimumOutput)]).buffer),
      ]),
    });

    // Create transaction
    const transaction = new Transaction().add(swapInstruction);
    transaction.feePayer = this.wallet.publicKey;
    transaction.recentBlockhash = (await this.connection.getLatestBlockhash()).blockhash;

    // Sign and send transaction
    const signed = await this.wallet.signTransaction(transaction);
    const signature = await this.connection.sendRawTransaction(signed.serialize());
    
    // Wait for confirmation
    await this.connection.confirmTransaction(signature, 'confirmed');

    return signature;
  }

  /**
   * Get pool reserves (for calculating expected output)
   */
  async getPoolReserves(pool) {
    const poolTokenAAccount = await getAccount(
      this.connection,
      new PublicKey(pool.tokenAccountA)
    );
    const poolTokenBAccount = await getAccount(
      this.connection,
      new PublicKey(pool.tokenAccountB)
    );

    return {
      reserveA: Number(poolTokenAAccount.amount),
      reserveB: Number(poolTokenBAccount.amount),
    };
  }

  /**
   * Calculate expected output amount (constant product formula)
   */
  calculateExpectedOutput(reserveA, reserveB, inputAmount) {
    return (reserveB * inputAmount) / (reserveA + inputAmount);
  }

  /**
   * Calculate minimum output with slippage tolerance
   */
  calculateMinimumOutput(expectedOutput, slippageBps = 50) {
    // slippageBps: 50 = 0.5%, 100 = 1%, 500 = 5%
    const slippageMultiplier = (10000 - slippageBps) / 10000;
    return Math.floor(expectedOutput * slippageMultiplier);
  }

  /**
   * Complete swap flow with routing
   * 
   * @param {string} tokenAMint - Input token mint address
   * @param {string} tokenBMint - Output token mint address
   * @param {number} amount - Amount to swap (in base units)
   * @param {number} slippageBps - Slippage tolerance in basis points (default 50 = 0.5%)
   * @returns {Promise<Object>} Swap result with signature and amounts
   */
  async swap(tokenAMint, tokenBMint, amount, slippageBps = 50) {
    try {
      // Step 1: Get optimal shard from router
      console.log('🎯 Finding optimal shard...');
      const optimalShard = await this.getOptimalShard(
        tokenAMint,
        tokenBMint,
        tokenAMint,
        amount
      );

      if (!optimalShard) {
        throw new Error('No suitable shard found for swap');
      }

      console.log(`✅ Routing to shard: ${optimalShard.id}`);
      console.log(`   Estimated fee: ${(optimalShard.estimatedFee || 0.012) * 100}%`);

      // Step 2: Get pool reserves
      const reserves = await this.getPoolReserves(optimalShard);
      
      // Step 3: Calculate expected output
      const expectedOutput = this.calculateExpectedOutput(
        reserves.reserveA,
        reserves.reserveB,
        amount
      );

      // Step 4: Calculate minimum output with slippage
      const minimumOutput = this.calculateMinimumOutput(expectedOutput, slippageBps);

      console.log(`📊 Expected output: ${expectedOutput}`);
      console.log(`📊 Minimum output: ${minimumOutput} (${slippageBps / 100}% slippage)`);

      // Step 5: Execute swap
      console.log('⚡ Executing swap...');
      const signature = await this.executeSwap(optimalShard, amount, minimumOutput);

      console.log(`✅ Swap successful!`);
      console.log(`   Signature: ${signature}`);

      return {
        success: true,
        signature,
        shard: optimalShard.id,
        expectedOutput,
        minimumOutput,
        estimatedFee: optimalShard.estimatedFee || 0.012,
      };
    } catch (error) {
      console.error('❌ Swap failed:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Get user token balance
   */
  async getUserBalance(tokenMint) {
    try {
      const tokenAccount = await getOrCreateAssociatedTokenAccount(
        this.connection,
        this.wallet,
        new PublicKey(tokenMint),
        this.wallet.publicKey
      );

      const accountInfo = await getAccount(this.connection, tokenAccount.address);
      return Number(accountInfo.amount);
    } catch (error) {
      console.error('Error getting balance:', error);
      return 0;
    }
  }
}

/**
 * React Hook for SAMM Swaps
 */
export function useSAMMSwap(wallet, connection) {
  const [swapClient, setSwapClient] = React.useState(null);
  const [isSwapping, setIsSwapping] = React.useState(false);
  const [swapResult, setSwapResult] = React.useState(null);

  React.useEffect(() => {
    if (wallet && connection) {
      setSwapClient(new SAMMSwapClient(connection, wallet));
    }
  }, [wallet, connection]);

  const executeSwap = async (tokenA, tokenB, amount, slippage = 50) => {
    if (!swapClient) {
      throw new Error('Swap client not initialized');
    }

    setIsSwapping(true);
    setSwapResult(null);

    try {
      const result = await swapClient.swap(tokenA, tokenB, amount, slippage);
      setSwapResult(result);
      return result;
    } catch (error) {
      setSwapResult({ success: false, error: error.message });
      throw error;
    } finally {
      setIsSwapping(false);
    }
  };

  return {
    swapClient,
    executeSwap,
    isSwapping,
    swapResult,
  };
}

/**
 * Example Usage in React Component
 */
export const SwapExample = () => {
  const wallet = useWallet(); // From @solana/wallet-adapter-react
  const connection = new Connection(SAMM_CONFIG.rpcUrl);
  const { executeSwap, isSwapping, swapResult } = useSAMMSwap(wallet, connection);

  const handleSwap = async () => {
    const USDC = 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa';
    const SOL = '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r';
    const amount = 10_000_000; // 10 USDC
    const slippage = 50; // 0.5%

    try {
      const result = await executeSwap(USDC, SOL, amount, slippage);
      
      if (result.success) {
        console.log('Swap successful!', result.signature);
      } else {
        console.error('Swap failed:', result.error);
      }
    } catch (error) {
      console.error('Error:', error);
    }
  };

  return (
    <div>
      <button onClick={handleSwap} disabled={isSwapping}>
        {isSwapping ? 'Swapping...' : 'Swap 10 USDC → SOL'}
      </button>
      
      {swapResult && (
        <div>
          {swapResult.success ? (
            <div>
              ✅ Success! 
              <a href={`https://explorer.solana.com/tx/${swapResult.signature}?cluster=devnet`}>
                View Transaction
              </a>
            </div>
          ) : (
            <div>❌ Error: {swapResult.error}</div>
          )}
        </div>
      )}
    </div>
  );
};

// Export configuration
export { SAMM_CONFIG };
