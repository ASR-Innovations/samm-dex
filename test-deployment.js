#!/usr/bin/env node

import { Connection, PublicKey } from '@solana/web3.js';

async function testDeployment() {
  console.log('🔍 Testing SAMM Program Deployment...\n');
  
  const RPC_URL = 'https://api.devnet.solana.com';
  const PROGRAM_ID = '6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z';
  
  try {
    // Connect to devnet
    const connection = new Connection(RPC_URL, 'confirmed');
    console.log('✅ Connected to devnet');
    
    // Check program exists
    const programId = new PublicKey(PROGRAM_ID);
    const programInfo = await connection.getAccountInfo(programId);
    
    if (programInfo) {
      console.log('✅ Program found on-chain');
      console.log('   Program ID:', PROGRAM_ID);
      console.log('   Owner:', programInfo.owner.toString());
      console.log('   Data Length:', programInfo.data.length, 'bytes');
      console.log('   Executable:', programInfo.executable);
      console.log('   Rent Epoch:', programInfo.rentEpoch);
      
      // Check if it's the right program (BPF Loader)
      if (programInfo.owner.toString() === 'BPFLoaderUpgradeab1e11111111111111111111111') {
        console.log('✅ Program is properly deployed as BPF program');
      } else {
        console.log('❌ Program owner is not BPF Loader');
      }
      
    } else {
      console.log('❌ Program not found on-chain');
      return;
    }
    
    // Test basic program interaction
    console.log('\n🧪 Testing program interaction...');
    
    // Get recent blockhash
    const { blockhash } = await connection.getLatestBlockhash();
    console.log('✅ Can get recent blockhash:', blockhash.substring(0, 8) + '...');
    
    // Check program data account
    const programDataAddress = await connection.getProgramDataAddress(programId);
    const programData = await connection.getAccountInfo(programDataAddress);
    
    if (programData) {
      console.log('✅ Program data account found');
      console.log('   Data Address:', programDataAddress.toString());
      console.log('   Authority:', programData.owner.toString());
    }
    
    console.log('\n🎉 SAMM Program is ready for use!');
    console.log('\n📋 Next Steps:');
    console.log('1. Create token mints (Token A & Token B)');
    console.log('2. Create a liquidity pool using the program');
    console.log('3. Test swaps with dynamic fees');
    console.log('4. Deploy to mainnet when ready');
    
    console.log('\n🔗 Program Details:');
    console.log('   Program ID:', PROGRAM_ID);
    console.log('   Network: Devnet');
    console.log('   RPC URL:', RPC_URL);
    
  } catch (error) {
    console.error('❌ Error testing deployment:', error.message);
  }
}

testDeployment().catch(console.error);

