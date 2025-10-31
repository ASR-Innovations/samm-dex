#!/usr/bin/env node

const { Connection, PublicKey } = require('@solana/web3.js');
const { getAccount } = require('@solana/spl-token');
const { struct, u8, u64, blob } = require('@solana/buffer-layout');
const { publicKey } = require('@solana/buffer-layout-utils');

async function testRouterParsing() {
  const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
  const poolAddress = new PublicKey('8BB2bDCpxGgPspffLRMoxtj42GdwLo662d8VyUYMXxu1');

  console.log('Testing router parsing logic...');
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
    console.log('');

    // Parse using the same layout as the router
    const TokenSwapLayout = struct([
      u8('version'),
      u8('isInitialized'),
      u8('bumpSeed'),
      publicKey('poolTokenProgramId'),
      publicKey('tokenAccountA'),
      publicKey('tokenAccountB'),
      publicKey('tokenPool'),
      publicKey('mintA'),
      publicKey('mintB'),
      publicKey('feeAccount'),
      u64('tradeFeeNumerator'),
      u64('tradeFeeDenominator'),
      u64('ownerTradeFeeNumerator'),
      u64('ownerTradeFeeDenominator'),
      u64('ownerWithdrawFeeNumerator'),
      u64('ownerWithdrawFeeDenominator'),
      u64('hostFeeNumerator'),
      u64('hostFeeDenominator'),
      u8('curveType'),
      blob(32, 'curveParameters'),
    ]);

    const swapData = TokenSwapLayout.decode(accountInfo.data);

    console.log('Parsed swap data:');
    console.log(`  Version: ${swapData.version}`);
    console.log(`  Initialized: ${swapData.isInitialized}`);
    console.log(`  Token Account A: ${swapData.tokenAccountA.toBase58()}`);
    console.log(`  Token Account B: ${swapData.tokenAccountB.toBase58()}`);
    console.log(`  Pool Token: ${swapData.tokenPool.toBase58()}`);
    console.log(`  Mint A: ${swapData.mintA.toBase58()}`);
    console.log(`  Mint B: ${swapData.mintB.toBase58()}`);
    console.log('');

    if (!swapData.isInitialized) {
      console.error('❌ Pool not initialized');
      return;
    }

    // Try to get token accounts
    console.log('Getting token account balances...');
    
    try {
      const tokenAAccount = await getAccount(connection, swapData.tokenAccountA);
      console.log(`✅ Token A balance: ${tokenAAccount.amount.toString()}`);
      console.log(`   Mint: ${tokenAAccount.mint.toBase58()}`);
      console.log(`   Owner: ${tokenAAccount.owner.toBase58()}`);
    } catch (error) {
      console.error(`❌ Failed to get Token A account:`, error.message);
      console.error(`   Error name: ${error.name}`);
    }

    console.log('');

    try {
      const tokenBAccount = await getAccount(connection, swapData.tokenAccountB);
      console.log(`✅ Token B balance: ${tokenBAccount.amount.toString()}`);
      console.log(`   Mint: ${tokenBAccount.mint.toBase58()}`);
      console.log(`   Owner: ${tokenBAccount.owner.toBase58()}`);
    } catch (error) {
      console.error(`❌ Failed to get Token B account:`, error.message);
      console.error(`   Error name: ${error.name}`);
    }

    console.log('');

    try {
      const poolAccount = await getAccount(connection, swapData.tokenPool);
      console.log(`✅ Pool token supply: ${poolAccount.amount.toString()}`);
      console.log(`   Mint: ${poolAccount.mint.toBase58()}`);
      console.log(`   Owner: ${poolAccount.owner.toBase58()}`);
    } catch (error) {
      console.error(`❌ Failed to get Pool token account:`, error.message);
      console.error(`   Error name: ${error.name}`);
    }

    console.log('');
    console.log('✅ All parsing successful - router should be able to load this pool');

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
  }
}

testRouterParsing().catch(console.error);
