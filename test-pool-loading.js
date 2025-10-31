#!/usr/bin/env node

const { Connection, PublicKey } = require('@solana/web3.js');
const { getAccount } = require('@solana/spl-token');

async function testPoolLoading() {
  const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
  const poolAddress = new PublicKey('8BB2bDCpxGgPspffLRMoxtj42GdwLo662d8VyUYMXxu1');

  console.log('Testing pool loading...');
  console.log(`Pool address: ${poolAddress.toBase58()}`);
  console.log('');

  try {
    // Get pool account
    const accountInfo = await connection.getAccountInfo(poolAddress);
    if (!accountInfo) {
      console.error('❌ Pool account not found');
      return;
    }

    console.log('✅ Pool account found');
    console.log(`   Owner: ${accountInfo.owner.toBase58()}`);
    console.log(`   Data length: ${accountInfo.data.length} bytes`);
    console.log('');

    // Try to parse the account data
    const data = accountInfo.data;
    
    // Read first few bytes
    console.log('First 20 bytes:');
    console.log(data.slice(0, 20).toString('hex'));
    console.log('');

    // Try to read token accounts from the data
    // Token swap layout: version(1) + isInitialized(1) + bumpSeed(1) + poolTokenProgramId(32) + tokenAccountA(32) + tokenAccountB(32) + ...
    const tokenAccountAOffset = 1 + 1 + 1 + 32; // 35
    const tokenAccountBOffset = tokenAccountAOffset + 32; // 67

    const tokenAccountA = new PublicKey(data.slice(tokenAccountAOffset, tokenAccountAOffset + 32));
    const tokenAccountB = new PublicKey(data.slice(tokenAccountBOffset, tokenAccountBOffset + 32));

    console.log(`Token Account A: ${tokenAccountA.toBase58()}`);
    console.log(`Token Account B: ${tokenAccountB.toBase58()}`);
    console.log('');

    // Try to get token account balances
    try {
      const tokenAAccount = await getAccount(connection, tokenAccountA);
      console.log(`✅ Token A balance: ${tokenAAccount.amount.toString()}`);
      console.log(`   Mint: ${tokenAAccount.mint.toBase58()}`);
    } catch (error) {
      console.error(`❌ Failed to get Token A account: ${error.message}`);
    }

    try {
      const tokenBAccount = await getAccount(connection, tokenAccountB);
      console.log(`✅ Token B balance: ${tokenBAccount.amount.toString()}`);
      console.log(`   Mint: ${tokenBAccount.mint.toBase58()}`);
    } catch (error) {
      console.error(`❌ Failed to get Token B account: ${error.message}`);
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
  }
}

testPoolLoading().catch(console.error);
