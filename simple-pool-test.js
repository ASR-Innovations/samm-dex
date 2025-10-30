#!/usr/bin/env node

import { 
  Connection, 
  Keypair, 
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction
} from '@solana/web3.js';
import { 
  createMint,
  createAccount,
  mintTo,
  getAccount,
  getMint
} from '@solana/spl-token';

// Configuration
const RPC_URL = 'https://api.devnet.solana.com';
const PROGRAM_ID = new PublicKey('6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z');

async function createTestPool() {
  console.log('🚀 Creating test pool for SAMM...');
  console.log('Program ID:', PROGRAM_ID.toString());
  
  // Connect to devnet
  const connection = new Connection(RPC_URL, 'confirmed');
  
  // Load your keypair
  const payer = Keypair.fromSecretKey(
    new Uint8Array(JSON.parse(require('fs').readFileSync(process.env.HOME + '/.config/solana/id.json', 'utf8')))
  );
  
  console.log('Payer address:', payer.publicKey.toString());
  
  // Check balance
  const balance = await connection.getBalance(payer.publicKey);
  console.log('Balance:', balance / 1e9, 'SOL');
  
  if (balance < 0.1e9) {
    console.log('❌ Insufficient balance. Get SOL from: https://faucet.solana.com/');
    return;
  }
  
  try {
    // Create Token A
    console.log('\n📝 Creating Token A...');
    const tokenAMint = await createMint(
      connection,
      payer,
      payer.publicKey,
      null,
      6
    );
    console.log('Token A mint:', tokenAMint.toString());
    
    // Create Token B  
    console.log('\n📝 Creating Token B...');
    const tokenBMint = await createMint(
      connection,
      payer,
      payer.publicKey,
      null,
      6
    );
    console.log('Token B mint:', tokenBMint.toString());
    
    // Create token accounts
    console.log('\n💳 Creating token accounts...');
    const tokenAAccount = await createAccount(
      connection,
      payer,
      tokenAMint,
      payer.publicKey
    );
    
    const tokenBAccount = await createAccount(
      connection,
      payer,
      tokenBMint,
      payer.publicKey
    );
    
    // Mint initial tokens
    console.log('\n🪙 Minting initial tokens...');
    await mintTo(
      connection,
      payer,
      tokenAMint,
      tokenAAccount,
      payer,
      1000000 * 1e6 // 1M tokens
    );
    
    await mintTo(
      connection,
      payer,
      tokenBMint,
      tokenBAccount,
      payer,
      1000000 * 1e6 // 1M tokens
    );
    
    console.log('✅ Test tokens created successfully!');
    console.log('\n📊 Pool Summary:');
    console.log('Token A:', tokenAMint.toString());
    console.log('Token B:', tokenBMint.toString());
    console.log('Token A Account:', tokenAAccount.toString());
    console.log('Token B Account:', tokenBAccount.toString());
    console.log('\n🎯 Next: Create the actual pool using the token swap program');
    
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

createTestPool().catch(console.error);

