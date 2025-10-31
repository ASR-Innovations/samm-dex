#!/usr/bin/env node

/**
 * Send tokens to a specific address for testing
 */

const {
  Connection,
  PublicKey,
  Keypair,
} = require('@solana/web3.js');

const {
  getOrCreateAssociatedTokenAccount,
  mintTo,
} = require('@solana/spl-token');

const fs = require('fs');
const os = require('os');

// Load deployment data
const deploymentFile = 'deployment-data/12-pools-devnet-1761849195877.json';
const deploymentData = JSON.parse(fs.readFileSync(deploymentFile, 'utf8'));

const connection = new Connection(deploymentData.rpcUrl, 'confirmed');
const payer = Keypair.fromSecretKey(
  new Uint8Array(JSON.parse(fs.readFileSync(`${os.homedir()}/.config/solana/id.json`, 'utf8')))
);

// Target address
const targetAddress = new PublicKey(process.argv[2] || 'HzkaW8LY5uDaDpSvEscSEcrTnngSgwAvsQZzVzCk6TvX');

// Token amounts to send
const amounts = {
  'USDC': 500000 * 1e6,  // 500K USDC
  'SOL': 50000 * 1e9,    // 50K SOL
  'USDT': 500000 * 1e6,  // 500K USDT
  'ETH': 5000 * 1e8,     // 5K ETH
};

async function sendTokens() {
  console.log(`\n💰 Sending tokens to: ${targetAddress.toBase58()}`);
  console.log(`From: ${payer.publicKey.toBase58()}\n`);

  for (const token of deploymentData.tokens) {
    try {
      const mintPubkey = new PublicKey(token.mint);
      
      console.log(`Processing ${token.symbol}...`);
      
      // Get or create recipient's token account
      const recipientTokenAccount = await getOrCreateAssociatedTokenAccount(
        connection,
        payer,
        mintPubkey,
        targetAddress
      );

      // Mint tokens to recipient
      const amount = amounts[token.symbol];
      const signature = await mintTo(
        connection,
        payer,
        mintPubkey,
        recipientTokenAccount.address,
        payer,
        amount
      );

      const balance = await connection.getTokenAccountBalance(recipientTokenAccount.address);
      console.log(`  ✅ Sent ${balance.value.uiAmount} ${token.symbol}`);
      console.log(`     Signature: ${signature}\n`);
    } catch (error) {
      console.error(`  ❌ Error sending ${token.symbol}:`, error.message, '\n');
    }
  }

  console.log(`✅ Token transfer complete!\n`);
}

sendTokens().catch(console.error);
