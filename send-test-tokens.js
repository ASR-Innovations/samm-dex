#!/usr/bin/env node

/**
 * Send test tokens to a recipient address
 */

const { Connection, PublicKey, Keypair } = require('@solana/web3.js');
const { mintTo, getOrCreateAssociatedTokenAccount } = require('@solana/spl-token');
const fs = require('fs');

const RECIPIENT = 'HzkaW8LY5uDaDpSvEscSEcrTnngSgwAvsQZzVzCk6TvX';
const DEPLOYMENT_FILE = 'deployment-data/12-pools-devnet-1761808547140.json';

async function sendTokens() {
  console.log('='.repeat(80));
  console.log('Sending Test Tokens');
  console.log('='.repeat(80));
  console.log('');
  
  // Load deployment data
  const deploymentData = JSON.parse(fs.readFileSync(DEPLOYMENT_FILE, 'utf-8'));
  
  console.log(`Recipient: ${RECIPIENT}`);
  console.log(`Network: ${deploymentData.network}`);
  console.log('');
  
  // Connect
  const connection = new Connection(deploymentData.rpcUrl, 'confirmed');
  
  // Load payer wallet
  const os = require('os');
  const walletPath = `${os.homedir()}/.config/solana/id.json`;
  const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
  const payer = Keypair.fromSecretKey(new Uint8Array(secretKey));
  
  console.log(`Payer: ${payer.publicKey.toBase58()}`);
  console.log('');
  
  const recipientPubkey = new PublicKey(RECIPIENT);
  
  // Send each token
  console.log('Sending tokens...');
  console.log('');
  
  for (const token of deploymentData.tokens) {
    try {
      console.log(`${token.symbol} (${token.mint})...`);
      
      const mint = new PublicKey(token.mint);
      
      // Get or create recipient's token account
      const recipientTokenAccount = await getOrCreateAssociatedTokenAccount(
        connection,
        payer,
        mint,
        recipientPubkey
      );
      
      console.log(`  Recipient token account: ${recipientTokenAccount.address.toBase58()}`);
      
      // Mint tokens to recipient (1000 tokens)
      const amount = 1000 * Math.pow(10, token.decimals);
      
      await mintTo(
        connection,
        payer,
        mint,
        recipientTokenAccount.address,
        payer,
        amount
      );
      
      console.log(`  ✅ Sent 1000 ${token.symbol}`);
      console.log('');
    } catch (error) {
      console.error(`  ❌ Failed to send ${token.symbol}: ${error.message}`);
      console.log('');
    }
  }
  
  console.log('='.repeat(80));
  console.log('Token Transfer Complete!');
  console.log('='.repeat(80));
  console.log('');
  console.log('Tokens sent:');
  for (const token of deploymentData.tokens) {
    console.log(`  ${token.symbol}: 1000 tokens`);
  }
  console.log('');
}

sendTokens().catch(console.error);
