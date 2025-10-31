#!/bin/bash

# SAMM Router Service Deployment Script

set -e

echo "🚀 Deploying SAMM Router Service"
echo "=================================="
echo ""

# Check if we're in the right directory
if [ ! -f "package.json" ]; then
    echo "❌ Error: Must run from services/router directory"
    exit 1
fi

# Install dependencies
echo "📦 Installing dependencies..."
npm install

# Build TypeScript
echo "🔨 Building TypeScript..."
npm run build

# Load environment variables
if [ -f ".env" ]; then
    echo "📝 Loading environment variables..."
    export $(cat .env | xargs)
else
    echo "⚠️  No .env file found, using defaults"
fi

# Set default values
export PORT=${PORT:-3000}
export RPC_URL=${RPC_URL:-"https://api.devnet.solana.com"}
export DEPLOYMENT_FILE=${DEPLOYMENT_FILE:-"../../deployment-data/12-pools-devnet-1761849195877.json"}

echo ""
echo "Configuration:"
echo "  Port: $PORT"
echo "  RPC: $RPC_URL"
echo "  Deployment: $DEPLOYMENT_FILE"
echo ""

# Start the service
echo "🎯 Starting router service..."
echo ""

npm start
