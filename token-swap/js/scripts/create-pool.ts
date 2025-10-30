/**
 * SAMM Pool Creation Script
 * 
 * This script creates a new SAMM liquidity pool with two tokens
 */

import {
  Keypair,
  Connection,
  PublicKey,
  clusterApiUrl,
} from '@solana/web3.js';
import {
  createMint,
  createAccount,
  mintTo,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import { TokenSwap, CurveType, TOKEN_SWAP_PROGRAM_ID } from '../src/index.js';
import { newAccountWithLamports } from '../src/util/new-account-with-lamports.js';
import * as fs from 'fs';
import * as path from 'path';

// Configuration
const NETWORK = process.env.NETWORK || 'devnet'; // devnet, mainnet-beta, or localhost
const INITIAL_TOKEN_A_AMOUNT = 1000000n; // 1M tokens (adjust decimals as needed)
const INITIAL_TOKEN_B_AMOUNT = 1000000n; // 1M tokens

// SAMM uses constant product curve
const CURVE_TYPE = CurveType.ConstantProduct;

// Fee configuration (basis points)
const TRADING_FEE_NUMERATOR = 25n;        // 0.25% trading fee
const TRADING_FEE_DENOMINATOR = 10000n;
const OWNER_TRADING_FEE_NUMERATOR = 5n;   // 0.05% owner fee
const OWNER_TRADING_FEE_DENOMINATOR = 10000n;
const OWNER_WITHDRAW_FEE_NUMERATOR = 1n;  // Withdraw fee
const OWNER_WITHDRAW_FEE_DENOMINATOR = 6n;
const HOST_FEE_NUMERATOR = 20n;           // 20% of trading fee goes to host
const HOST_FEE_DENOMINATOR = 100n;

async function main() {
  console.log('🚀 SAMM Pool Creation Script');
  console.log('================================\n');

  // Setup connection
  let connection: Connection;
  if (NETWORK === 'localhost') {
    connection = new Connection('http://127.0.0.1:8899', 'confirmed');
  } else {
    connection = new Connection(clusterApiUrl(NETWORK as any), 'confirmed');
  }

  console.log(`Network: ${NETWORK}`);
  console.log(`RPC: ${connection.rpcEndpoint}\n`);

  // Load or create payer
  let payer: Keypair;
  const payerPath = path.join(process.env.HOME!, '.config/solana/id.json');
  
  if (fs.existsSync(payerPath)) {
    const payerSecret = JSON.parse(fs.readFileSync(payerPath, 'utf-8'));
    payer = Keypair.fromSecretKey(Uint8Array.from(payerSecret));
    console.log(`✓ Loaded payer: ${payer.publicKey.toBase58()}`);
  } else {
    console.log('Creating new payer account...');
    payer = await newAccountWithLamports(connection, 10_000_000_000); // 10 SOL
    console.log(`✓ Created payer: ${payer.publicKey.toBase58()}`);
  }

  const balance = await connection.getBalance(payer.publicKey);
  console.log(`Balance: ${balance / 1e9} SOL\n`);

  if (balance === 0) {
    console.error('❌ Error: Payer has no balance');
    console.log('For devnet: https://faucet.solana.com/');
    process.exit(1);
  }

  // Use existing payer as owner
  console.log('Step 1: Using existing wallet as owner...');
  const owner = payer;
  console.log(`✓ Owner: ${owner.publicKey.toBase58()}\n`);

  // Create token swap account
  console.log('Step 2: Creating token swap account...');
  const tokenSwapAccount = Keypair.generate();
  console.log(`✓ Token Swap Account: ${tokenSwapAccount.publicKey.toBase58()}`);

  // Derive authority
  const [authority, bumpSeed] = await PublicKey.findProgramAddress(
    [tokenSwapAccount.publicKey.toBuffer()],
    TOKEN_SWAP_PROGRAM_ID,
  );
  console.log(`✓ Authority: ${authority.toBase58()}`);
  console.log(`✓ Bump Seed: ${bumpSeed}\n`);

  // Create pool token mint
  console.log('Step 3: Creating pool token mint...');
  const poolTokenMint = await createMint(
    connection,
    payer,
    authority,
    null,
    9, // 9 decimals for pool token
    Keypair.generate(),
    undefined,
    TOKEN_PROGRAM_ID,
  );
  console.log(`✓ Pool Token Mint: ${poolTokenMint.toBase58()}\n`);

  // Create pool token account for owner
  console.log('Step 4: Creating pool token account...');
  const ownerPoolTokenAccount = await createAccount(
    connection,
    payer,
    poolTokenMint,
    owner.publicKey,
    Keypair.generate(),
  );
  console.log(`✓ Owner Pool Token Account: ${ownerPoolTokenAccount.toBase58()}`);

  // Create fee account
  const feeAccount = await createAccount(
    connection,
    payer,
    poolTokenMint,
    owner.publicKey,
    Keypair.generate(),
  );
  console.log(`✓ Fee Account: ${feeAccount.toBase58()}\n`);

  // Create Token A
  console.log('Step 5: Creating Token A...');
  const mintA = await createMint(
    connection,
    payer,
    owner.publicKey,
    null,
    9, // 9 decimals
    Keypair.generate(),
    undefined,
    TOKEN_PROGRAM_ID,
  );
  console.log(`✓ Token A Mint: ${mintA.toBase58()}`);

  const tokenAccountA = await createAccount(
    connection,
    payer,
    mintA,
    authority,
    Keypair.generate(),
  );
  console.log(`✓ Token A Account: ${tokenAccountA.toBase58()}`);

  await mintTo(
    connection,
    payer,
    mintA,
    tokenAccountA,
    owner,
    INITIAL_TOKEN_A_AMOUNT,
  );
  console.log(`✓ Minted ${INITIAL_TOKEN_A_AMOUNT} Token A\n`);

  // Create Token B
  console.log('Step 6: Creating Token B...');
  const mintB = await createMint(
    connection,
    payer,
    owner.publicKey,
    null,
    9, // 9 decimals
    Keypair.generate(),
    undefined,
    TOKEN_PROGRAM_ID,
  );
  console.log(`✓ Token B Mint: ${mintB.toBase58()}`);

  const tokenAccountB = await createAccount(
    connection,
    payer,
    mintB,
    authority,
    Keypair.generate(),
  );
  console.log(`✓ Token B Account: ${tokenAccountB.toBase58()}`);

  await mintTo(
    connection,
    payer,
    mintB,
    tokenAccountB,
    owner,
    INITIAL_TOKEN_B_AMOUNT,
  );
  console.log(`✓ Minted ${INITIAL_TOKEN_B_AMOUNT} Token B\n`);

  // Create the token swap
  console.log('Step 7: Initializing SAMM pool...');
  const tokenSwap = await TokenSwap.createTokenSwap(
    connection,
    payer,
    tokenSwapAccount,
    authority,
    tokenAccountA,
    tokenAccountB,
    poolTokenMint,
    mintA,
    mintB,
    feeAccount,
    ownerPoolTokenAccount,
    TOKEN_SWAP_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
    TRADING_FEE_NUMERATOR,
    TRADING_FEE_DENOMINATOR,
    OWNER_TRADING_FEE_NUMERATOR,
    OWNER_TRADING_FEE_DENOMINATOR,
    OWNER_WITHDRAW_FEE_NUMERATOR,
    OWNER_WITHDRAW_FEE_DENOMINATOR,
    HOST_FEE_NUMERATOR,
    HOST_FEE_DENOMINATOR,
    CURVE_TYPE,
  );

  console.log('✓ SAMM Pool created successfully!\n');

  // Save pool info
  const poolInfo = {
    network: NETWORK,
    programId: TOKEN_SWAP_PROGRAM_ID.toBase58(),
    poolAddress: tokenSwapAccount.publicKey.toBase58(),
    authority: authority.toBase58(),
    poolTokenMint: poolTokenMint.toBase58(),
    feeAccount: feeAccount.toBase58(),
    tokenA: {
      mint: mintA.toBase58(),
      account: tokenAccountA.toBase58(),
      initialAmount: INITIAL_TOKEN_A_AMOUNT.toString(),
    },
    tokenB: {
      mint: mintB.toBase58(),
      account: tokenAccountB.toBase58(),
      initialAmount: INITIAL_TOKEN_B_AMOUNT.toString(),
    },
    fees: {
      tradeFee: `${TRADING_FEE_NUMERATOR}/${TRADING_FEE_DENOMINATOR}`,
      ownerTradeFee: `${OWNER_TRADING_FEE_NUMERATOR}/${OWNER_TRADING_FEE_DENOMINATOR}`,
      ownerWithdrawFee: `${OWNER_WITHDRAW_FEE_NUMERATOR}/${OWNER_WITHDRAW_FEE_DENOMINATOR}`,
      hostFee: `${HOST_FEE_NUMERATOR}/${HOST_FEE_DENOMINATOR}`,
    },
    curveType: 'ConstantProduct (SAMM)',
  };

  const outputPath = `pool-${NETWORK}-${Date.now()}.json`;
  fs.writeFileSync(outputPath, JSON.stringify(poolInfo, null, 2));

  console.log('================================');
  console.log('🎉 Pool Creation Complete!');
  console.log('================================\n');
  console.log('Pool Details:');
  console.log(`  Program ID: ${TOKEN_SWAP_PROGRAM_ID.toBase58()}`);
  console.log(`  Pool Address: ${tokenSwapAccount.publicKey.toBase58()}`);
  console.log(`  Token A: ${mintA.toBase58()}`);
  console.log(`  Token B: ${mintB.toBase58()}`);
  console.log(`  Pool Token: ${poolTokenMint.toBase58()}`);
  console.log(`\n✓ Pool info saved to: ${outputPath}`);
  console.log('\nNext steps:');
  console.log('  1. Test swaps with the test-swap.ts script');
  console.log('  2. Add liquidity');
  console.log('  3. Integrate with your frontend\n');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Error:', err);
    process.exit(1);
  });

