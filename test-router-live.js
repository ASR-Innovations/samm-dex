const http = require('http');

const SERVER = '209.38.123.139';
const PORT = 3000;

function testRouter() {
  const data = JSON.stringify({
    tokenA: 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa', // USDC
    tokenB: 'F7CVt32PGjVCJo7N4PS4qUzXVMBQBj3iV4qCVFdHgseu', // USDT
    inputToken: 'BJYyjsX1xPbjL661mozEnU2vPf5gznbZAdGRXQh9Gufa',
    inputAmount: '121000000', // 121 USDC
    trader: 'HzkaW8LY5uDaDpSvEscSEcrTnngSgwAvsQZzVzCk6TvX'
  });

  const options = {
    hostname: SERVER,
    port: PORT,
    path: '/api/route',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': data.length
    }
  };

  const req = http.request(options, (res) => {
    let body = '';

    res.on('data', (chunk) => {
      body += chunk;
    });

    res.on('end', () => {
      console.log('Router API Test Results:\n');
      
      const response = JSON.parse(body);
      
      if (response.success) {
        const shard = response.data.shard;
        const expectedOutput = response.data.expectedOutput;
        const priceImpact = response.data.priceImpact;
        
        console.log('✅ Router API is working!');
        console.log('');
        console.log('Selected Shard:', shard.id.substring(0, 8));
        console.log('Pool Address:', shard.address);
        console.log('');
        console.log('Reserves:');
        console.log('  Token A (USDC):', Number(shard.reserves.tokenA) / 1e6);
        console.log('  Token B (USDT):', Number(shard.reserves.tokenB) / 1e6);
        console.log('');
        console.log('Trade Details:');
        console.log('  Input: 121 USDC');
        console.log('  Expected Output:', Number(expectedOutput) / 1e6, 'USDT');
        console.log('  Price Impact:', (priceImpact * 100).toFixed(2) + '%');
        console.log('');
        console.log('Reason:', response.data.reason);
        console.log('');
        
        // Calculate minimum output with 5% slippage
        const minOutput = Math.floor(Number(expectedOutput) * 0.95);
        console.log('For Frontend:');
        console.log('  Expected Output (raw):', expectedOutput);
        console.log('  Minimum Output (5% slippage):', minOutput);
        console.log('  Pool Address:', shard.address);
        console.log('');
        console.log('✅ All values ready for swap execution!');
      } else {
        console.log('❌ Error:', response.error);
      }
    });
  });

  req.on('error', (error) => {
    console.error('❌ Request failed:', error.message);
  });

  req.write(data);
  req.end();
}

console.log(`Testing Router API at ${SERVER}:${PORT}...\n`);
testRouter();
