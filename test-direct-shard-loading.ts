#!/usr/bin/env ts-node

/**
 * Direct test of ShardDiscovery loading
 * Bypasses HTTP API to test the core loading logic
 */

import { Connection, PublicKey } from '@solana/web3.js';
import { ShardDiscoveryService } from './services/router/src/services/ShardDiscovery';

async function testDirectLoading() {
  console.log('Testing direct shard loading...');
  console.log('');

  const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
  const programId = new PublicKey('SwapsVeCiPHMUAtzQWZw7RjsKjgCjhwU55QGu4U1Szw');

  const discovery = new ShardDiscoveryService(connection, programId, 10000);

  console.log('Created ShardDiscoveryService');
  console.log('');

  // Test adding a single pool
  const poolAddress = new PublicKey('8BB2bDCpxGgPspffLRMoxtj42GdwLo662d8VyUYMXxu1');
  
  console.log(`Attempting to add pool: ${poolAddress.toBase58()}`);
  console.log('');

  try {
    const shard = await discovery.addShardByAddress(poolAddress);
    
    if (shard) {
      console.log('✅ SUCCESS! Shard loaded:');
      console.log(`   ID: ${shard.id}`);
      console.log(`   Address: ${shard.address.toBase58()}`);
      console.log(`   Token Pair: ${shard.tokenPair.tokenASymbol}/${shard.tokenPair.tokenBSymbol}`);
      console.log(`   Reserves A: ${shard.reserves.tokenA.toString()}`);
      console.log(`   Reserves B: ${shard.reserves.tokenB.toString()}`);
    } else {
      console.log('❌ FAILED: addShardByAddress returned null');
    }
  } catch (error) {
    console.error('❌ ERROR:', error);
  }

  console.log('');
  console.log('Stats:', discovery.getStats());
}

testDirectLoading().catch(console.error);
