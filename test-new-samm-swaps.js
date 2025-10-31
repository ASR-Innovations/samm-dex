#!/usr/bin/env node

/**
 * Test SAMM Swaps with Fixed Fee Calculation
 * Tests the newly deployed pools with corrected SAMM fees
 */

const {
    Connection,
    PublicKey,
    Transaction,
    TransactionInstruction,
    sendAndConfirmTransaction,
    Keypair,
} = require('@solana/web3.js');

const {
    TOKEN_PROGRAM_ID,
    getOrCreateAssociatedTokenAccount,
    getAccount,
    mintTo,
} = require('@solana/spl-token');

const fs = require('fs');
const os = require('os');

const connection = new Connection('https://api.devnet.solana.com', 'confirmed');

// Load wallet
const walletPath = `${os.homedir()}/.config/solana/id.json`;
const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
const payer = Keypair.fromSecretKey(new Uint8Array(secretKey));

// Load deployment
const deploymentFile = process.argv[2] || 'deployment-data/12-pools-devnet-1761844647748.json';
const deploymentData = JSON.parse(
    fs.readFileSync(deploymentFile, 'utf8')
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);

console.log('🧪 Testing Fixed SAMM Fee Calculation');
console.log('='.repeat(70));
console.log(`Program: ${SAMM_PROGRAM_ID.toBase58()}`);
console.log(`Payer: ${payer.publicKey.toBase58()}\n`);

async function testSwap(poolData, swapAmount) {
    const pair = `${poolData.tokenASymbol}/${poolData.tokenBSymbol}`;
    console.log(`\n📊 Testing ${pair} Shard ${poolData.shardNumber}`);
    console.log(`   Pool: ${poolData.poolAddress}`);
    console.log(`   Reserves: ${poolData.liquidityA} ${poolData.tokenASymbol} / ${poolData.liquidityB} ${poolData.tokenBSymbol}`);

    try {
        // Get user token accounts
        const userSourceAccount = await getOrCreateAssociatedTokenAccount(
            connection,
            payer,
            new PublicKey(poolData.tokenA),
            payer.publicKey
        );

        const userDestAccount = await getOrCreateAssociatedTokenAccount(
            connection,
            payer,
            new PublicKey(poolData.tokenB),
            payer.publicKey
        );

        // Get pool reserves
        const poolTokenAAccount = await getAccount(connection, new PublicKey(poolData.tokenAccountA));
        const poolTokenBAccount = await getAccount(connection, new PublicKey(poolData.tokenAccountB));

        const reserveA = Number(poolTokenAAccount.amount) / 1e6;
        const reserveB = Number(poolTokenBAccount.amount) / 1e9;

        // Calculate expected output (standard AMM formula)
        const tradeAmountDecimal = swapAmount / 1e6;
        const standardOutput = (reserveB * tradeAmountDecimal) / (reserveA + tradeAmountDecimal);
        const minimumOutput = BigInt(Math.floor(standardOutput * 0.5 * 1e9)); // 50% slippage tolerance

        console.log(`   Expected output: ~${standardOutput.toFixed(6)} SOL (min: ${Number(minimumOutput) / 1e9} SOL)`);

        // Mint tokens if needed
        const sourceCheck = await getAccount(connection, userSourceAccount.address);
        if (Number(sourceCheck.amount) < swapAmount) {
            console.log(`   Minting ${swapAmount / 1e6} USDC...`);
            await mintTo(
                connection,
                payer,
                new PublicKey(poolData.tokenA),
                userSourceAccount.address,
                payer,
                swapAmount
            );
        }

        // Check balances before swap (AFTER minting)
        const sourceBefore = await getAccount(connection, userSourceAccount.address);
        const destBefore = await getAccount(connection, userDestAccount.address);

        console.log(`   Before swap: ${Number(sourceBefore.amount) / 1e6} USDC, ${Number(destBefore.amount) / 1e9} SOL`);

        // Build swap instruction (14 accounts required)
        const swapInstruction = new TransactionInstruction({
            programId: SAMM_PROGRAM_ID,
            keys: [
                { pubkey: new PublicKey(poolData.poolAddress), isSigner: false, isWritable: false },
                { pubkey: new PublicKey(poolData.authority), isSigner: false, isWritable: false },
                { pubkey: payer.publicKey, isSigner: true, isWritable: false },
                { pubkey: userSourceAccount.address, isSigner: false, isWritable: true },
                { pubkey: new PublicKey(poolData.tokenAccountA), isSigner: false, isWritable: true },
                { pubkey: new PublicKey(poolData.tokenAccountB), isSigner: false, isWritable: true },
                { pubkey: userDestAccount.address, isSigner: false, isWritable: true },
                { pubkey: new PublicKey(poolData.poolTokenMint), isSigner: false, isWritable: true },
                { pubkey: new PublicKey(poolData.feeAccount), isSigner: false, isWritable: true },
                { pubkey: new PublicKey(poolData.tokenA), isSigner: false, isWritable: false }, // source mint
                { pubkey: new PublicKey(poolData.tokenB), isSigner: false, isWritable: false }, // dest mint
                { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false }, // source token program
                { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false }, // dest token program
                { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false }, // pool token program
            ],
            data: Buffer.from([
                1, // Swap instruction
                ...new Uint8Array(new BigUint64Array([BigInt(swapAmount)]).buffer),
                ...new Uint8Array(new BigUint64Array([minimumOutput]).buffer), // min amount out
            ]),
        });

        const transaction = new Transaction().add(swapInstruction);
        const signature = await sendAndConfirmTransaction(connection, transaction, [payer]);

        // Check balances after
        const sourceAfter = await getAccount(connection, userSourceAccount.address);
        const destAfter = await getAccount(connection, userDestAccount.address);

        const usdcSpent = Number(sourceBefore.amount - sourceAfter.amount) / 1e6;
        const solReceived = Number(destAfter.amount - destBefore.amount) / 1e9;

        console.log(`   After: ${Number(sourceAfter.amount) / 1e6} USDC, ${Number(destAfter.amount) / 1e9} SOL`);
        console.log(`   ✅ Swap: ${usdcSpent} USDC → ${solReceived} SOL`);
        console.log(`   💰 Rate: ${(usdcSpent / solReceived).toFixed(4)} USDC/SOL`);
        console.log(`   📝 Tx: ${signature}`);

        return { success: true, usdcSpent, solReceived };
    } catch (error) {
        console.log(`   ❌ Error: ${error.message}`);
        return { success: false, error: error.message };
    }
}

async function main() {
    // Test USDC/SOL pools (all 4 shards)
    const usdcSolPools = deploymentData.pools.filter(p =>
        p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL'
    );

    console.log(`\n🎯 Testing ${usdcSolPools.length} USDC/SOL shards with 100 USDC swaps\n`);

    const results = [];

    for (const pool of usdcSolPools) {
        const result = await testSwap(pool, 100_000_000); // 100 USDC
        results.push({ pool: pool.pair, shard: pool.shardNumber, ...result });

        // Wait between swaps
        await new Promise(resolve => setTimeout(resolve, 3000));
    }

    // Summary
    console.log('\n' + '='.repeat(70));
    console.log('📊 SUMMARY');
    console.log('='.repeat(70));

    const successful = results.filter(r => r.success);
    console.log(`\n✅ Successful swaps: ${successful.length}/${results.length}`);

    if (successful.length > 0) {
        console.log('\nSwap Results:');
        successful.forEach(r => {
            const feePercent = ((r.usdcSpent - (r.usdcSpent / (r.usdcSpent / r.solReceived))) / r.usdcSpent * 100);
            console.log(`  Shard ${r.shard}: ${r.usdcSpent.toFixed(2)} USDC → ${r.solReceived.toFixed(6)} SOL (${(r.usdcSpent / r.solReceived).toFixed(2)} USDC/SOL)`);
        });

        // Check if fees are reasonable (should be ~1% not ~90%)
        const avgRate = successful.reduce((sum, r) => sum + (r.usdcSpent / r.solReceived), 0) / successful.length;
        console.log(`\nAverage rate: ${avgRate.toFixed(2)} USDC/SOL`);

        // Expected: ~100 USDC should give ~0.99 SOL (with 1% fee)
        // If we get ~0.1 SOL, fees are still too high
        const avgSolReceived = successful.reduce((sum, r) => sum + r.solReceived, 0) / successful.length;
        if (avgSolReceived > 0.9) {
            console.log('✅ SAMM fees look correct! (~1% fee)');
        } else if (avgSolReceived > 0.5) {
            console.log('⚠️  SAMM fees are moderate (~5-10% fee)');
        } else {
            console.log('❌ SAMM fees still too high (>50% fee)');
        }
    }

    const failed = results.filter(r => !r.success);
    if (failed.length > 0) {
        console.log(`\n❌ Failed swaps: ${failed.length}`);
        failed.forEach(r => {
            console.log(`  Shard ${r.shard}: ${r.error}`);
        });
    }
}

main().catch(console.error);
