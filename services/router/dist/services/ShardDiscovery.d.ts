/**
 * Shard Discovery Service
 * Discovers and monitors all available SAMM shards on the Solana blockchain
 */
import { Connection, PublicKey } from '@solana/web3.js';
import { Shard, ShardFilter, TokenPair } from '../types/shard';
import { EventEmitter } from 'events';
export declare class ShardDiscoveryService extends EventEmitter {
    private connection;
    private programId;
    private shards;
    private tokenPairShards;
    private refreshInterval;
    private intervalId?;
    private isRunning;
    constructor(connection: Connection, programId: PublicKey, refreshInterval?: number);
    /**
     * Start the shard discovery service
     */
    start(skipInitialDiscovery?: boolean): Promise<void>;
    /**
     * Stop the shard discovery service
     */
    stop(): void;
    /**
     * Discover all SAMM shards on the blockchain
     */
    private discoverShards;
    /**
     * Refresh shard data
     */
    private refreshShards;
    /**
     * Parse shard account data
     */
    private parseShardAccount;
    /**
     * Add a new shard to tracking
     */
    private addShard;
    /**
     * Update an existing shard
     */
    private updateShard;
    /**
     * Remove a shard from tracking
     */
    private removeShard;
    /**
     * Get all shards
     */
    getAllShards(): Shard[];
    /**
     * Get shard by ID
     */
    getShard(shardId: string): Shard | undefined;
    /**
     * Get shards for a token pair
     */
    getShardsForTokenPair(tokenPair: TokenPair): Shard[];
    /**
     * Find shards matching filter criteria
     */
    findShards(filter: ShardFilter): Shard[];
    /**
     * Sort shards by specified criteria
     */
    private sortShards;
    /**
     * Get token pair key for indexing
     */
    private getTokenPairKey;
    /**
     * Manually add a shard by address (useful for testing)
     */
    addShardByAddress(address: PublicKey): Promise<Shard | null>;
    /**
     * Load shards from a deployment file
     */
    loadShardsFromDeployment(deploymentData: any): Promise<number>;
    /**
     * Get service statistics
     */
    getStats(): {
        totalShards: number;
        totalTokenPairs: number;
        isRunning: boolean;
        refreshInterval: number;
    };
}
//# sourceMappingURL=ShardDiscovery.d.ts.map