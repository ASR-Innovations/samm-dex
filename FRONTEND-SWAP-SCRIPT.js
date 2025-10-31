/**
 * SAMM SWAP - Frontend Integration Script
 * 
 * This is the EXACT swap logic that executes real on-chain swaps
 * Copy this into your frontend application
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

// ============================================================================
// CONFIGURATION
// ============================================================================

const SAMM_CONFIG = {
  programId: '6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z',
  rpcUrl: 'https://api.devnet.solana.com',
  routerApiUrl: 'http://209.38.123.139:3000',
};

// ============================================================================
// MAIN SWAP FUNCTION - USE THIS IN YOUR FRONTEND
// ============================================================================

/**
 * Execute a swap on SAMM
 * 
 * @param {Object} wallet - Solana wallet (Phantom, Solflare, etc.)
 * @param {string} inputMint - Input token mint address
 * @param {string} outputMint - Output token mint address  
 * @param {number} amount - Amount to swap in base units (e.g., 10 USDC = 10000000)
 * @param {number} slippageBps - Slippage tolerance in basis points (50 = 0.5%)
 * @returns {Promise<Object>} { success, signature, outputAmount, fee }
 */
export async function executeSwap(wallet, inputMint, outputMint, amount, slippageBps = 50) {
  const connection = new Connection(SAMM_CONFIG.rpcUrl, 'confirmed');
  const programId = new PublicKey(SAMM_CONFIG.programId);

  try {
    // Step 1: Get optimal shard from router
    console.log('🎯 Finding optimal shard...');
    const shard = await getOptimalShard(inputMint, outputMint, amount);
    
    if (!shard) {
      throw new Error('No suitable shard found');
    }

    console.log(`✅ Routing to shard: ${shard.poolAddress}`);

    // Step 2: Get user token accounts
    const userSourceAccount = await getOrCreateAssociatedTokenAccount(
      connection,
      wallet,
      new PublicKey(inputMint),
      wallet.publicKey
    );

    const userDestAccount = await getOrCreateAssociatedTokenAccount(
      connection,
      wallet,
      new PublicKey(outputMint),
      wallet.publicKey
    );

    // Step 3: Get pool reserves and calculate output
    const poolTokenAAccount = await getAccount(
      connection,
      new PublicKey(shard.tokenAccountA)
    );
    const poolTokenBAccount = await getAccount(
      connection,
      new PublicKey(shard.tokenAccountB)
    );

    const reserveA = Number(poolTokenAAccount.amount);
    const reserveB = Number(poolTokenBAccount.amount);

    // Calculate expected output (constant product formula)
    const expectedOutput = (reserveB * amount) / (reserveA + amount);
    
    // Calculate minimum output with slippage protection
    const slippageMultiplier = (10000 - slippageBps) / 10000;
    const minimumOutput = BigInt(Math.floor(expectedOutput * slippageMultiplier));

    console.log(`📊 Expected output: ${expectedOutput}`);
    console.log(`📊 Minimum output: ${minimumOutput} (${slippageBps / 100}% slippage)`);

    // Step 4: Build swap instruction
    const swapInstruction = new TransactionInstruction({
      programId: programId,
      keys: [
        { pubkey: new PublicKey(shard.poolAddress), isSigner: false, isWritable: false },
        { pubkey: new PublicKey(shard.authority), isSigner: false, isWritable: false },
        { pubkey: wallet.publicKey, isSigner: true, isWritable: false },
        { pubkey: userSourceAccount.address, isSigner: false, isWritable: true },
        { pubkey: new PublicKey(shard.tokenAccountA), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(shard.tokenAccountB), isSigner: false, isWritable: true },
        { pubkey: userDestAccount.address, isSigner: false, isWritable: true },
        { pubkey: new PublicKey(shard.poolTokenMint), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(shard.feeAccount), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(inputMint), isSigner: false, isWritable: false },
        { pubkey: new PublicKey(outputMint), isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from([
        1, // Swap instruction discriminator
        ...new Uint8Array(new BigUint64Array([BigInt(amount)]).buffer),
        ...new Uint8Array(new BigUint64Array([minimumOutput]).buffer),
      ]),
    });

    // Step 5: Create and send transaction
    const transaction = new Transaction().add(swapInstruction);
    transaction.feePayer = wallet.publicKey;
    transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;

    console.log('⚡ Signing transaction...');
    const signed = await wallet.signTransaction(transaction);
    
    console.log('📤 Sending transaction...');
    const signature = await connection.sendRawTransaction(signed.serialize());
    
    console.log('⏳ Confirming transaction...');
    await connection.confirmTransaction(signature, 'confirmed');

    console.log(`✅ Swap successful!`);
    console.log(`   TX: https://explorer.solana.com/tx/${signature}?cluster=devnet`);

    return {
      success: true,
      signature,
      outputAmount: expectedOutput,
      minimumOutput: Number(minimumOutput),
      shard: shard.poolAddress,
      explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
    };

  } catch (error) {
    console.error('❌ Swap failed:', error);
    return {
      success: false,
      error: error.message,
    };
  }
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get optimal shard from router API
 */
async function getOptimalShard(tokenA, tokenB, amount) {
  try {
    const response = await fetch(`${SAMM_CONFIG.routerApiUrl}/api/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tokenA,
        tokenB,
        inputToken: tokenA,
        outputAmount: amount,
      }),
    });

    const data = await response.json();
    
    if (!data.success) {
      throw new Error(data.error || 'Router API error');
    }

    return data.decision.shard;
  } catch (error) {
    console.error('Router API error:', error);
    throw error;
  }
}

/**
 * Get user token balance
 */
export async function getUserBalance(wallet, tokenMint) {
  const connection = new Connection(SAMM_CONFIG.rpcUrl, 'confirmed');
  
  try {
    const tokenAccount = await getOrCreateAssociatedTokenAccount(
      connection,
      wallet,
      new PublicKey(tokenMint),
      wallet.publicKey
    );

    const accountInfo = await getAccount(connection, tokenAccount.address);
    return Number(accountInfo.amount);
  } catch (error) {
    console.error('Error getting balance:', error);
    return 0;
  }
}

// ============================================================================
// REACT COMPONENT EXAMPLE
// ============================================================================

/**
 * Example React Component
 */
export function SwapButton({ wallet }) {
  const [isSwapping, setIsSwapping] = React.useState(false);
  const [result, setResult] = React.useState(null);

  const handleSwap = async () => {
    setIsSwapping(true);
    setResult(null);

    const USDC = 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa';
    const SOL = '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r';
    const amount = 10_000_000; // 10 USDC
    const slippage = 50; // 0.5%

    try {
      const swapResult = await executeSwap(wallet, USDC, SOL, amount, slippage);
      setResult(swapResult);
    } catch (error) {
      setResult({ success: false, error: error.message });
    } finally {
      setIsSwapping(false);
    }
  };

  return (
    <div>
      <button onClick={handleSwap} disabled={isSwapping || !wallet.connected}>
        {isSwapping ? 'Swapping...' : 'Swap 10 USDC → SOL'}
      </button>

      {result && (
        <div>
          {result.success ? (
            <div>
              ✅ Success!
              <a href={result.explorerUrl} target="_blank" rel="noopener noreferrer">
                View Transaction
              </a>
            </div>
          ) : (
            <div>❌ Error: {result.error}</div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// TOKEN ADDRESSES (DEVNET)
// ============================================================================

export const TOKENS = {
  USDC: 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa',
  SOL: '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r',
  USDT: 'F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu',
  ETH: '7K7yLbVHtvcP6zUk6KCCyedDLFuLdNu1eawvsL13LPd',
};

// ============================================================================
// USAGE EXAMPLE
// ============================================================================

/*

// In your React component:

import { executeSwap, TOKENS } from './FRONTEND-SWAP-SCRIPT';
import { useWallet } from '@solana/wallet-adapter-react';

function MySwapComponent() {
  const wallet = useWallet();

  const handleSwap = async () => {
    const result = await executeSwap(
      wallet,
      TOKENS.USDC,
      TOKENS.SOL,
      10_000_000,  // 10 USDC
      50           // 0.5% slippage
    );

    if (result.success) {
      console.log('Swap successful!', result.signature);
      console.log('View on explorer:', result.explorerUrl);
    } else {
      console.error('Swap failed:', result.error);
    }
  };

  return <button onClick={handleSwap}>Swap</button>;
}

*/
