# 🎨 SAMM Frontend Integration Guide

## Complete Swap Integration for Your Frontend

---

## Quick Start

### 1. Install Dependencies

```bash
npm install @solana/web3.js @solana/spl-token @solana/wallet-adapter-react @solana/wallet-adapter-wallets
```

### 2. Copy the SDK

Copy `frontend-swap-sdk.js` to your project:
```bash
cp frontend-swap-sdk.js src/lib/samm-sdk.js
```

### 3. Use in Your Component

```javascript
import { SAMMSwapClient } from './lib/samm-sdk';
import { useWallet } from '@solana/wallet-adapter-react';
import { Connection } from '@solana/web3.js';

function SwapComponent() {
  const wallet = useWallet();
  const connection = new Connection('https://api.devnet.solana.com');
  const swapClient = new SAMMSwapClient(connection, wallet);

  const handleSwap = async () => {
    const USDC = 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa';
    const SOL = '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r';
    
    const result = await swapClient.swap(
      USDC,      // Input token
      SOL,       // Output token
      10000000,  // 10 USDC (6 decimals)
      50         // 0.5% slippage
    );
    
    console.log('Swap result:', result);
  };

  return (
    <button onClick={handleSwap}>
      Swap USDC → SOL
    </button>
  );
}
```

---

## Complete React Example

```javascript
import React, { useState } from 'react';
import { SAMMSwapClient, SAMM_CONFIG } from './lib/samm-sdk';
import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';

export function SAMMSwapInterface() {
  const wallet = useWallet();
  const { connection } = useConnection();
  const [swapClient] = useState(() => new SAMMSwapClient(connection, wallet));
  
  const [inputAmount, setInputAmount] = useState('');
  const [outputAmount, setOutputAmount] = useState('');
  const [isSwapping, setIsSwapping] = useState(false);
  const [txSignature, setTxSignature] = useState('');
  const [error, setError] = useState('');

  // Token mints
  const USDC = 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa';
  const SOL = '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r';

  const handleSwap = async () => {
    if (!wallet.connected) {
      setError('Please connect your wallet');
      return;
    }

    setIsSwapping(true);
    setError('');
    setTxSignature('');

    try {
      // Convert input amount to base units (USDC has 6 decimals)
      const amountInBaseUnits = parseFloat(inputAmount) * 1e6;

      // Execute swap with 0.5% slippage tolerance
      const result = await swapClient.swap(USDC, SOL, amountInBaseUnits, 50);

      if (result.success) {
        setTxSignature(result.signature);
        setOutputAmount((result.expectedOutput / 1e9).toFixed(6)); // SOL has 9 decimals
        console.log('✅ Swap successful!');
        console.log('Fee:', (result.estimatedFee * 100).toFixed(3) + '%');
      } else {
        setError(result.error);
      }
    } catch (err) {
      setError(err.message);
      console.error('Swap error:', err);
    } finally {
      setIsSwapping(false);
    }
  };

  return (
    <div className="swap-container">
      <h2>SAMM Swap</h2>
      
      {/* Wallet Connection */}
      <WalletMultiButton />

      {/* Swap Interface */}
      <div className="swap-form">
        <div className="input-group">
          <label>You Pay</label>
          <input
            type="number"
            value={inputAmount}
            onChange={(e) => setInputAmount(e.target.value)}
            placeholder="0.00"
            disabled={isSwapping}
          />
          <span>USDC</span>
        </div>

        <div className="swap-arrow">↓</div>

        <div className="input-group">
          <label>You Receive (estimated)</label>
          <input
            type="text"
            value={outputAmount}
            placeholder="0.00"
            disabled
          />
          <span>SOL</span>
        </div>

        <button
          onClick={handleSwap}
          disabled={!wallet.connected || isSwapping || !inputAmount}
          className="swap-button"
        >
          {isSwapping ? 'Swapping...' : 'Swap'}
        </button>

        {/* Results */}
        {error && (
          <div className="error">
            ❌ {error}
          </div>
        )}

        {txSignature && (
          <div className="success">
            ✅ Swap successful!
            <a
              href={`https://explorer.solana.com/tx/${txSignature}?cluster=devnet`}
              target="_blank"
              rel="noopener noreferrer"
            >
              View Transaction
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
```

---

## Vanilla JavaScript Example (No React)

```html
<!DOCTYPE html>
<html>
<head>
  <title>SAMM Swap</title>
  <script src="https://unpkg.com/@solana/web3.js@latest/lib/index.iife.min.js"></script>
  <script src="https://unpkg.com/@solana/spl-token@latest/lib/index.iife.min.js"></script>
</head>
<body>
  <div id="app">
    <h2>SAMM Swap Interface</h2>
    
    <button id="connectWallet">Connect Phantom</button>
    <div id="walletAddress"></div>
    
    <div id="swapForm" style="display:none;">
      <input type="number" id="inputAmount" placeholder="Amount in USDC" />
      <button id="swapButton">Swap USDC → SOL</button>
    </div>
    
    <div id="result"></div>
  </div>

  <script>
    const SAMM_PROGRAM_ID = '6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z';
    const ROUTER_API = 'http://209.38.123.139:3000';
    const USDC = 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa';
    const SOL = '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r';

    let wallet = null;
    let connection = new solanaWeb3.Connection('https://api.devnet.solana.com');

    // Connect Phantom Wallet
    document.getElementById('connectWallet').addEventListener('click', async () => {
      if (window.solana && window.solana.isPhantom) {
        try {
          const response = await window.solana.connect();
          wallet = window.solana;
          
          document.getElementById('walletAddress').textContent = 
            `Connected: ${response.publicKey.toString().slice(0, 8)}...`;
          document.getElementById('swapForm').style.display = 'block';
        } catch (err) {
          console.error('Connection failed:', err);
        }
      } else {
        alert('Please install Phantom wallet');
      }
    });

    // Execute Swap
    document.getElementById('swapButton').addEventListener('click', async () => {
      const amount = parseFloat(document.getElementById('inputAmount').value);
      if (!amount || amount <= 0) {
        alert('Please enter a valid amount');
        return;
      }

      const amountInBaseUnits = Math.floor(amount * 1e6); // USDC has 6 decimals
      
      try {
        document.getElementById('result').textContent = '⏳ Finding optimal shard...';

        // Step 1: Get optimal shard from router
        const routeResponse = await fetch(`${ROUTER_API}/api/route`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tokenA: USDC,
            tokenB: SOL,
            inputToken: USDC,
            outputAmount: amountInBaseUnits,
          }),
        });

        const routeData = await routeResponse.json();
        const shard = routeData.decision.shard;

        document.getElementById('result').textContent = 
          `✅ Routing to shard ${shard.id.slice(0, 8)}...\n⏳ Executing swap...`;

        // Step 2: Build and send transaction
        const signature = await executeSwapTransaction(shard, amountInBaseUnits);

        document.getElementById('result').innerHTML = 
          `✅ Swap successful!<br>` +
          `<a href="https://explorer.solana.com/tx/${signature}?cluster=devnet" target="_blank">` +
          `View Transaction</a>`;

      } catch (error) {
        document.getElementById('result').textContent = `❌ Error: ${error.message}`;
        console.error('Swap error:', error);
      }
    });

    async function executeSwapTransaction(shard, amount) {
      // Get user token accounts
      const userSourceAccount = await splToken.getOrCreateAssociatedTokenAccount(
        connection,
        wallet,
        new solanaWeb3.PublicKey(USDC),
        wallet.publicKey
      );

      const userDestAccount = await splToken.getOrCreateAssociatedTokenAccount(
        connection,
        wallet,
        new solanaWeb3.PublicKey(SOL),
        wallet.publicKey
      );

      // Calculate minimum output (0.5% slippage)
      const expectedOutput = 100000000; // Simplified - should calculate from reserves
      const minimumOutput = Math.floor(expectedOutput * 0.995);

      // Build swap instruction
      const swapInstruction = new solanaWeb3.TransactionInstruction({
        programId: new solanaWeb3.PublicKey(SAMM_PROGRAM_ID),
        keys: [
          { pubkey: new solanaWeb3.PublicKey(shard.poolAddress), isSigner: false, isWritable: false },
          { pubkey: new solanaWeb3.PublicKey(shard.authority), isSigner: false, isWritable: false },
          { pubkey: wallet.publicKey, isSigner: true, isWritable: false },
          { pubkey: userSourceAccount.address, isSigner: false, isWritable: true },
          { pubkey: new solanaWeb3.PublicKey(shard.tokenAccountA), isSigner: false, isWritable: true },
          { pubkey: new solanaWeb3.PublicKey(shard.tokenAccountB), isSigner: false, isWritable: true },
          { pubkey: userDestAccount.address, isSigner: false, isWritable: true },
          { pubkey: new solanaWeb3.PublicKey(shard.poolTokenMint), isSigner: false, isWritable: true },
          { pubkey: new solanaWeb3.PublicKey(shard.feeAccount), isSigner: false, isWritable: true },
          { pubkey: new solanaWeb3.PublicKey(USDC), isSigner: false, isWritable: false },
          { pubkey: new solanaWeb3.PublicKey(SOL), isSigner: false, isWritable: false },
          { pubkey: splToken.TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
          { pubkey: splToken.TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
          { pubkey: splToken.TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        ],
        data: Buffer.from([
          1, // Swap instruction
          ...new Uint8Array(new BigUint64Array([BigInt(amount)]).buffer),
          ...new Uint8Array(new BigUint64Array([BigInt(minimumOutput)]).buffer),
        ]),
      });

      // Create and send transaction
      const transaction = new solanaWeb3.Transaction().add(swapInstruction);
      transaction.feePayer = wallet.publicKey;
      transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;

      const signed = await wallet.signTransaction(transaction);
      const signature = await connection.sendRawTransaction(signed.serialize());
      await connection.confirmTransaction(signature);

      return signature;
    }
  </script>
</body>
</html>
```

---

## API Reference

### SAMMSwapClient

#### Constructor
```javascript
const client = new SAMMSwapClient(connection, wallet);
```

#### Methods

**swap(tokenA, tokenB, amount, slippage)**
- Complete swap with automatic routing
- Returns: `{ success, signature, shard, expectedOutput, estimatedFee }`

**executeSwap(pool, amount, minimumOutput)**
- Execute swap on specific shard
- Returns: Transaction signature

**getOptimalShard(tokenA, tokenB, inputToken, amount)**
- Get best shard from router API
- Returns: Shard object

**getPoolReserves(pool)**
- Get current pool reserves
- Returns: `{ reserveA, reserveB }`

**getUserBalance(tokenMint)**
- Get user's token balance
- Returns: Balance in base units

---

## Token Addresses (Devnet)

```javascript
const TOKENS = {
  USDC: 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa',
  SOL: '7YGTPNq1Xw1AWt4BfDqd82DAvmyNLEC1RdHzJX9PDB5r',
  USDT: 'F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu',
  ETH: '7K7yLbVHtvcP6zUk6KCCyedDLFuLdNu1eawvsL13LPd',
};
```

---

## Configuration

```javascript
const SAMM_CONFIG = {
  programId: '6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z',
  rpcUrl: 'https://api.devnet.solana.com',
  routerApiUrl: 'http://209.38.123.139:3000',
  network: 'devnet',
};
```

---

## Error Handling

```javascript
try {
  const result = await swapClient.swap(USDC, SOL, amount, 50);
  
  if (result.success) {
    console.log('Success!', result.signature);
  } else {
    console.error('Swap failed:', result.error);
  }
} catch (error) {
  if (error.message.includes('User rejected')) {
    console.log('User cancelled transaction');
  } else if (error.message.includes('insufficient funds')) {
    console.log('Insufficient balance');
  } else {
    console.error('Unexpected error:', error);
  }
}
```

---

## Testing

```bash
# Test with devnet tokens
node test-small-trade-comparison.js

# Test router API
curl http://209.38.123.139:3000/api/health
```

---

## Support

- **Router API**: http://209.38.123.139:3000
- **Liquidity API**: http://209.38.123.139:3001
- **Explorer**: https://explorer.solana.com/?cluster=devnet
- **Program ID**: `6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z`

---

**Ready to integrate!** 🚀
