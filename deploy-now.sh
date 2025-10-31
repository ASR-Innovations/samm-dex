#!/bin/bash

# Quick Deploy Script for Digital Ocean
# Run this to deploy both APIs

echo "🚀 SAMM Deployment to Digital Ocean"
echo "===================================="
echo ""

# Get server details
read -p "Enter your Digital Ocean IP address: " SERVER_IP
read -p "Enter SSH username (usually 'root'): " SERVER_USER
read -p "Enter path to SSH key (press Enter for ~/.ssh/id_rsa): " SSH_KEY
SSH_KEY=${SSH_KEY:-~/.ssh/id_rsa}

echo ""
echo "Testing SSH connection..."
ssh -i "$SSH_KEY" -o ConnectTimeout=10 "$SERVER_USER@$SERVER_IP" "echo '✅ SSH connection successful'" || {
    echo "❌ SSH connection failed"
    echo "Make sure:"
    echo "1. Your IP address is correct"
    echo "2. Your SSH key is added to Digital Ocean"
    echo "3. Your firewall allows SSH (port 22)"
    exit 1
}

echo ""
echo "📦 Building Router API..."
cd services/router
npm install
npm run build
cd ../..

echo ""
echo "📤 Deploying to server..."

# Create directories on server
ssh -i "$SSH_KEY" "$SERVER_USER@$SERVER_IP" "mkdir -p /opt/samm/router /opt/samm/liquidity"

# Deploy Router API
echo "Deploying Router API..."
rsync -avz -e "ssh -i $SSH_KEY" --delete \
  services/router/dist/ \
  services/router/node_modules/ \
  services/router/package.json \
  deployment-data/12-pools-devnet-1761849195877.json \
  "$SERVER_USER@$SERVER_IP:/opt/samm/router/"

# Create .env file
ssh -i "$SSH_KEY" "$SERVER_USER@$SERVER_IP" << 'EOF'
cat > /opt/samm/router/.env << ENVEOF
PORT=3000
RPC_ENDPOINT=https://api.devnet.solana.com
PROGRAM_ID=6QcjKRkeDfA1vQUMGc4eQUFoDTX7snoZZSA1N1SUdb4Z
REFRESH_INTERVAL=10000
C_THRESHOLD=0.1
ENABLE_CACHE=true
CACHE_TTL=30000
MAX_SHARDS_PER_PAIR=100
SKIP_INITIAL_DISCOVERY=false
ENVEOF
EOF

# Create PM2 config
ssh -i "$SSH_KEY" "$SERVER_USER@$SERVER_IP" << 'EOF'
cat > /opt/samm/router/ecosystem.config.js << PMEOF
module.exports = {
  apps: [{
    name: 'samm-router',
    script: 'dist/index.js',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    }
  }]
};
PMEOF
EOF

# Install PM2 and start service
echo ""
echo "🔧 Starting services..."
ssh -i "$SSH_KEY" "$SERVER_USER@$SERVER_IP" << 'EOF'
# Install PM2 if not installed
if ! command -v pm2 &> /dev/null; then
    echo "Installing PM2..."
    npm install -g pm2
fi

# Start Router API
cd /opt/samm/router
pm2 delete samm-router 2>/dev/null || true
pm2 start ecosystem.config.js
pm2 save
pm2 startup systemd -u root --hp /root

echo ""
echo "Waiting for service to start..."
sleep 5

# Check health
echo ""
echo "Checking Router API..."
curl -f http://localhost:3000/api/health || echo "⚠️  Router API not responding yet"

echo ""
echo "PM2 Status:"
pm2 list
EOF

echo ""
echo "✅ Deployment complete!"
echo ""
echo "Your APIs:"
echo "  Router API: http://$SERVER_IP:3000"
echo ""
echo "Test it:"
echo "  curl http://$SERVER_IP:3000/api/health"
echo ""
echo "View logs:"
echo "  ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP 'pm2 logs samm-router'"
echo ""
