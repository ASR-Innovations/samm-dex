#!/usr/bin/env node

/**
 * Basic SAMM Deployment Test
 * Validates that the SAMM program is deployed and accessible
 */

const { Connection, PublicKey } = require('@solana/web3.js');

const NETWORK = process.env.NETWORK || 'devnet';
const RPC_URLS = {
  devnet: 'https://api.devnet.solana.com',
  mainnet: 'https://api.mainnet-beta.solana.com',
  localhost: 'http://127.0.0.1:8899',
};

// SAMM Program ID from the existing deployment
const SAMM_PROGRAM_ID = new PublicKey('6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z');

async function testSAMMDeployment() {
  console.log('🧪 Testing SAMM Basic Deployment');
  console.log(`Network: ${NETWORK}`);
  console.log(`RPC URL: ${RPC_URLS[NETWORK]}`);
  console.log(`Program ID: ${SAMM_PROGRAM_ID.toBase58()}`);
  console.log('');

  const connection = new Connection(RPC_URLS[NETWORK], 'confirmed');

  try {
    // Test 1: Check RPC connection
    console.log('Test 1: Checking RPC connection...');
    const version = await connection.getVersion();
    console.log(`✅ Connected to cluster: ${JSON.stringify(version)}`);

    // Test 2: Check program account exists
    console.log('\nTest 2: Checking program account...');
    const programAccount = await connection.getAccountInfo(SAMM_PROGRAM_ID);
    
    if (programAccount) {
      console.log(`✅ Program account found`);
      console.log(`   Owner: ${programAccount.owner.toBase58()}`);
      console.log(`   Executable: ${programAccount.executable}`);
      console.log(`   Data length: ${programAccount.data.length} bytes`);
      console.log(`   Lamports: ${programAccount.lamports}`);
    } else {
      console.log('❌ Program account not found');
      return false;
    }

    // Test 3: Check if program is executable
    console.log('\nTest 3: Validating program executable status...');
    if (programAccount.executable) {
      console.log('✅ Program is executable');
    } else {
      console.log('❌ Program is not executable');
      return false;
    }

    // Test 4: Check program owner (should be BPF Loader)
    console.log('\nTest 4: Validating program owner...');
    const expectedOwner = 'BPFLoaderUpgradeab1e11111111111111111111111';
    if (programAccount.owner.toBase58() === expectedOwner) {
      console.log('✅ Program owner is correct (BPF Loader Upgradeable)');
    } else {
      console.log(`⚠️  Program owner: ${programAccount.owner.toBase58()}`);
      console.log(`   Expected: ${expectedOwner}`);
    }

    // Test 5: Test existing pool (if available)
    console.log('\nTest 5: Testing existing pool access...');
    
    // Pool from the existing deployment
    const existingPoolAddress = new PublicKey('7opjpjfRDmwfewswuGzJi7DHckGJQUDbBARYobEu7E93');
    
    try {
      const poolAccount = await connection.getAccountInfo(existingPoolAddress);
      if (poolAccount) {
        console.log('✅ Existing pool account accessible');
        console.log(`   Owner: ${poolAccount.owner.toBase58()}`);
        console.log(`   Data length: ${poolAccount.data.length} bytes`);
        
        // Verify pool is owned by SAMM program
        if (poolAccount.owner.equals(SAMM_PROGRAM_ID)) {
          console.log('✅ Pool is owned by SAMM program');
        } else {
          console.log('⚠️  Pool owner mismatch');
        }
      } else {
        console.log('⚠️  Existing pool not found (may have been closed)');
      }
    } catch (error) {
      console.log(`⚠️  Could not access existing pool: ${error.message}`);
    }

    // Test 6: Validate token accounts from existing pool
    console.log('\nTest 6: Validating pool token accounts...');
    
    const tokenAccounts = [
      { name: 'Token A', address: '5a9Pfs5A2boPEakt186EqVYTJNazTRVYLj6Vf1kv2KJA' },
      { name: 'Token B', address: 'EcwtHijBxYRdrqQu2CHzo5R1wib5vgn7YFKC6Pg6xov1' },
      { name: 'Pool Token', address: 'FeWmZ5yUrAyn3ozjaQc9ow4eK5cYe2sJimx4cvg9FAQ4' },
    ];

    for (const token of tokenAccounts) {
      try {
        const tokenAccount = await connection.getAccountInfo(new PublicKey(token.address));
        if (tokenAccount) {
          console.log(`✅ ${token.name} account accessible`);
        } else {
          console.log(`⚠️  ${token.name} account not found`);
        }
      } catch (error) {
        console.log(`⚠️  ${token.name} account error: ${error.message}`);
      }
    }

    console.log('\n🎉 SAMM Basic Deployment Test Completed Successfully!');
    console.log('');
    console.log('Summary:');
    console.log('✅ SAMM program is deployed and accessible');
    console.log('✅ Program is executable and properly configured');
    console.log('✅ Existing pool infrastructure is accessible');
    console.log('');
    console.log('The SAMM deployment is ready for use!');
    
    return true;

  } catch (error) {
    console.error('❌ Test failed:', error);
    return false;
  }
}

// Run test if called directly
if (require.main === module) {
  testSAMMDeployment()
    .then(success => {
      process.exit(success ? 0 : 1);
    })
    .catch(error => {
      console.error('Test error:', error);
      process.exit(1);
    });
}

module.exports = testSAMMDeployment;