#!/usr/bin/env node

/**
 * Test Small Trade Comparison (10 USDC)
 * Validates c-smaller-better with actual on-chain swaps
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

const walletPath = `${os.homedir()}/.config/solana/id.json`;
const secretKey = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
const payer = Keypair.fromSecretKey(new Uint8Array(secretKey));

const deploymentFile = process.argv[2] || 'deployment-data/12-pools-devnet-1761849195877.json';
const deploymentData = JSON.parse(
    fs.readFileSync(deploymentFile, 'utf8')
);

const SAMM_PROGRAM_ID = new PublicKey(deploymentData.programId);

async function testSwapOnShard(pool, swapAmount) {
    // Get user accounts
    const userSourceAccount = await getOrCreateAssociatedTokenAccount(
        connection,
        payer,
        new PublicKey(pool.tokenA),
        payer.publicKey
    );

    const userDestAccount = await getOrCreateAssociatedTokenAccount(
        connection,
        payer,
        new PublicKey(pool.tokenB),
        payer.publicKey
    );

    // Get pool reserves
    const poolTokenAAccount = await getAccount(connection, new PublicKey(pool.tokenAccountA));
    const poolTokenBAccount = await getAccount(connection, new PublicKey(pool.tokenAccountB));

    const reserveA = Number(poolTokenAAccount.amount);
    const reserveB = Number(poolTokenBAccount.amount);

    // Calculate expected output
    const expectedOutput = (reserveB * swapAmount) / (reserveA + swapAmount);
    const minimumOutput = BigInt(Math.floor(expectedOutput * 0.5));

    // Mint tokens if needed
    const sourceCheck = await getAccount(connection, userSourceAccount.address);
    if (Number(sourceCheck.amount) < swapAmount) {
        await mintTo(
            connection,
            payer,
            new PublicKey(pool.tokenA),
            userSourceAccount.address,
            payer,
            swapAmount
        );
    }

    // Get balances before
    const sourceBefore = await getAccount(connection, userSourceAccount.address);
    const destBefore = await getAccount(connection, userDestAccount.address);

    // Build swap instruction
    const swapInstruction = new TransactionInstruction({
        programId: SAMM_PROGRAM_ID,
        keys: [
            { pubkey: new PublicKey(pool.poolAddress), isSigner: false, isWritable: false },
            { pubkey: new PublicKey(pool.authority), isSigner: false, isWritable: false },
            { pubkey: payer.publicKey, isSigner: true, isWritable: false },
            { pubkey: userSourceAccount.address, isSigner: false, isWritable: true },
            { pubkey: new PublicKey(pool.tokenAccountA), isSigner: false, isWritable: true },
            { pubkey: new PublicKey(pool.tokenAccountB), isSigner: false, isWritable: true },
            { pubkey: userDestAccount.address, isSigner: false, isWritable: true },
            { pubkey: new PublicKey(pool.poolTokenMint), isSigner: false, isWritable: true },
            { pubkey: new PublicKey(pool.feeAccount), isSigner: false, isWritable: true },
            { pubkey: new PublicKey(pool.tokenA), isSigner: false, isWritable: false },
            { pubkey: new PublicKey(pool.tokenB), isSigner: false, isWritable: false },
            { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
            { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
            { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        ],
        data: Buffer.from([
            1,
            ...new Uint8Array(new BigUint64Array([BigInt(swapAmount)]).buffer),
            ...new Uint8Array(new BigUint64Array([minimumOutput]).buffer),
        ]),
    });

    const transaction = new Transaction().add(swapInstruction);
    const signature = await sendAndConfirmTransaction(connection, transaction, [payer]);

    // Get balances after
    const sourceAfter = await getAccount(connection, userSourceAccount.address);
    const destAfter = await getAccount(connection, userDestAccount.address);

    const usdcSpent = Number(sourceBefore.amount - sourceAfter.amount);
    const solReceived = Number(destAfter.amount - destBefore.amount);

    // Calculate fee
    const expectedNoFee = (reserveB * usdcSpent) / (reserveA + usdcSpent);
    const impliedFee = expectedNoFee - solReceived;
    const feePercent = (impliedFee / expectedNoFee) * 100;

    return {
        shardSize: pool.liquidityA,
        shardNumber: pool.shardNumber,
        reserveA: reserveA / 1e6,
        reserveB: reserveB / 1e9,
        usdcSpent: usdcSpent / 1e6,
        solReceived: solReceived / 1e9,
        rate: (usdcSpent / 1e6) / (solReceived / 1e9),
        feePercent,
        signature,
    };
}

async function main() {
    console.log('🧪 Testing Trade (50 USDC) Across High-Liquidity Shards');
    console.log('='.repeat(70));
    console.log('');

    // Get USDC/SOL pools
    const usdcSolPools = deploymentData.pools.filter(p =>
        p.tokenASymbol === 'USDC' && p.tokenBSymbol === 'SOL'
    ).sort((a, b) => parseInt(a.liquidityA) - parseInt(b.liquidityA));

    console.log(`Testing ${usdcSolPools.length} USDC/SOL shards with 50 USDC swaps`);
    console.log(`Pool sizes: ${usdcSolPools.map(p => p.liquidityA).join(', ')} USDC`);
    console.log('');

    const swapAmount = 50_000_000; // 50 USDC
    const results = [];

    for (const pool of usdcSolPools) {
        console.log(`Testing Shard ${pool.shardNumber} (${pool.liquidityA} USDC)...`);
        const result = await testSwapOnShard(pool, swapAmount);
        results.push(result);
        console.log(`  ✅ ${result.usdcSpent.toFixed(4)} USDC → ${result.solReceived.toFixed(6)} SOL`);
        console.log(`     Rate: ${result.rate.toFixed(4)} USDC/SOL`);
        console.log(`     Fee: ${result.feePercent.toFixed(3)}%`);
        console.log(`     TX: https://explorer.solana.com/tx/${result.signature}?cluster=devnet`);
        console.log('');

        // Wait between swaps
        await new Promise(resolve => setTimeout(resolve, 2000));
    }

    console.log('='.repeat(70));
    console.log('📊 RESULTS - Sorted by Shard Size');
    console.log('='.repeat(70));
    console.log('');

    console.log('Shard Size → Rate → Fee % (lower rate = better)');
    console.log('-'.repeat(70));
    results.forEach((r, i) => {
        const marker = i === 0 ? '🏆' : '  ';
        console.log(`${marker} ${r.reserveA.toLocaleString().padStart(10)} USDC → ${r.rate.toFixed(4)} USDC/SOL → ${r.feePercent.toFixed(3)}%`);
    });
    console.log('');

    // Analysis
    const smallestRate = results[0].rate;
    const largestRate = results[results.length - 1].rate;
    const improvement = ((largestRate - smallestRate) / largestRate * 100);

    console.log('c-smaller-better Analysis:');
    console.log(`  Smallest shard (${results[0].reserveA.toLocaleString()} USDC):`);
    console.log(`    Rate: ${smallestRate.toFixed(4)} USDC/SOL`);
    console.log(`    Fee: ${results[0].feePercent.toFixed(3)}%`);
    console.log('');
    console.log(`  Largest shard (${results[results.length - 1].reserveA.toLocaleString()} USDC):`);
    console.log(`    Rate: ${largestRate.toFixed(4)} USDC/SOL`);
    console.log(`    Fee: ${results[results.length - 1].feePercent.toFixed(3)}%`);
    console.log('');

    if (improvement > 0) {
        console.log(`  ✅ Smallest shard is ${improvement.toFixed(2)}% BETTER!`);
        console.log(`     c-smaller-better property VALIDATED`);
    } else {
        console.log(`  ❌ Largest shard is ${Math.abs(improvement).toFixed(2)}% better`);
        console.log(`     c-smaller-better property NOT holding`);
    }
    console.log('');

    // Verify monotonic improvement
    let isMonotonic = true;
    for (let i = 1; i < results.length; i++) {
        if (results[i].rate < results[i - 1].rate) {
            isMonotonic = false;
            break;
        }
    }

    if (isMonotonic) {
        console.log('  ✅ Monotonic property holds: Each larger shard has worse rate');
    } else {
        console.log('  ⚠️  Rates are not strictly monotonic');
    }
    console.log('');

    // Router recommendation
    console.log('Router Recommendation:');
    console.log(`  🎯 For 10 USDC trades, use smallest shard (${results[0].reserveA.toLocaleString()} USDC)`);
    if (improvement > 0) {
        console.log(`     Saves ${improvement.toFixed(2)}% compared to largest shard`);
    }
}

main().catch(console.error);
