🧪 Testing Tiny Trade (1 USDC) Across Shards
======================================================================

Testing 4 USDC/SOL shards with 1 USDC swaps

Testing Shard 1 (50000 USDC)...
(node:72446) [DEP0040] DeprecationWarning: The `punycode` module is deprecated. Please use a userland alternative instead.
(Use `node --trace-deprecation ...` to show where the warning was created)
SendTransactionError: Simulation failed. 
Message: Transaction simulation failed: Error processing Instruction 0: custom program error: 0x1. 
Logs: 
[
  "Program 6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z invoke [1]",
  "Program log: Instruction: Swap",
  "Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [2]",
  "Program log: Instruction: TransferChecked",
  "Program log: Error: insufficient funds",
  "Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA consumed 4485 of 182796 compute units",
  "Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA failed: custom program error: 0x1",
  "Program 6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z consumed 21689 of 200000 compute units",
  "Program 6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z failed: custom program error: 0x1"
]. 
Catch the `SendTransactionError` and call `getLogs()` on it for full details.
    at Connection.sendEncodedTransaction (/Users/rohitprasad/Desktop/SAMM/spl-samm/node_modules/@solana/web3.js/lib/index.cjs.js:8208:13)
    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)
    at async Connection.sendRawTransaction (/Users/rohitprasad/Desktop/SAMM/spl-samm/node_modules/@solana/web3.js/lib/index.cjs.js:8173:20)
    at async Connection.sendTransaction (/Users/rohitprasad/Desktop/SAMM/spl-samm/node_modules/@solana/web3.js/lib/index.cjs.js:8164:12)
    at async sendAndConfirmTransaction (/Users/rohitprasad/Desktop/SAMM/spl-samm/node_modules/@solana/web3.js/lib/index.cjs.js:2273:21)
    at async testSwapOnShard (/Users/rohitprasad/Desktop/SAMM/spl-samm/test-small-trade-comparison.js:111:21)
    at async main (/Users/rohitprasad/Desktop/SAMM/spl-samm/test-small-trade-comparison.js:156:20) {
  signature: '',
  transactionMessage: 'Transaction simulation failed: Error processing Instruction 0: custom program error: 0x1',
  transactionLogs: [
    'Program 6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z invoke [1]',
    'Program log: Instruction: Swap',
    'Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [2]',
    'Program log: Instruction: TransferChecked',
    'Program log: Error: insufficient funds',
    'Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA consumed 4485 of 182796 compute units',
    'Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA failed: custom program error: 0x1',
    'Program 6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z consumed 21689 of 200000 compute units',
    'Program 6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z failed: custom program error: 0x1'
  ]
}
