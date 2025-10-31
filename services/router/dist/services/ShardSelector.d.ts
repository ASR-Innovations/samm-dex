/**
 * Shard Selector Service
 * Implements smallest-shard identification and selection logic from research paper
 */
import { Shard, TradeRequest, RoutingDecision } from '../types/shard';
import { PublicKey } from '@solana/web3.js';
export declare class ShardSelectorService {
    private cThreshold;
    constructor(cThreshold?: number);
    /**
     * Select optimal shard for a trade using smallest-shard strategy
     * @param shards Available shards for the token pair
     * @param tradeRequest Trade parameters
     * @returns Routing decision with selected shard
     */
    selectShard(shards: Shard[], tradeRequest: TradeRequest): RoutingDecision | null;
    /**
     * Find shards with smallest deposited amounts (RA values)
     * @param shards Available shards
     * @param inputToken Input token mint address
     * @returns Array of smallest shards
     */
    private findSmallestShards;
    /**
     * Select random shard from array (for equal-sized smallest shards)
     * @param shards Array of shards to choose from
     * @returns Randomly selected shard
     */
    private selectRandomShard;
    /**
     * Validate if trade satisfies c-threshold (OA/RA ≤ c)
     * @param shard Selected shard
     * @param inputAmount Trade input amount
     * @param inputToken Input token mint address
     * @returns True if trade satisfies c-threshold
     */
    private validateCThreshold;
    /**
     * Calculate trade metrics (output, fees, price impact)
     * @param shard Selected shard
     * @param inputAmount Input amount
     * @param inputToken Input token mint address
     * @returns Trade metrics
     */
    private calculateTradeMetrics;
    /**
     * Apply SAMM fee to input amount
     * @param inputAmount Input amount
     * @param shard Shard with fee configuration
     * @returns Input amount after fee
     */
    private applyInputFee;
    /**
     * Calculate price impact percentage
     * @param inputAmount Input amount
     * @param outputAmount Output amount
     * @param inputReserve Input reserve
     * @param outputReserve Output reserve
     * @returns Price impact as percentage
     */
    private calculatePriceImpact;
    /**
     * Build human-readable selection reason
     * @param numSmallestShards Number of smallest shards found
     * @param satisfiesCThreshold Whether trade satisfies c-threshold
     * @returns Selection reason string
     */
    private buildSelectionReason;
    /**
     * Get all shards sorted by size (smallest first)
     * @param shards Available shards
     * @param inputToken Input token mint address
     * @returns Sorted array of shards
     */
    getSortedShardsBySize(shards: Shard[], inputToken: PublicKey): Shard[];
    /**
     * Validate if shard can handle trade amount
     * @param shard Shard to validate
     * @param inputAmount Trade input amount
     * @param inputToken Input token mint address
     * @returns Validation result with reason
     */
    validateShardCapacity(shard: Shard, inputAmount: bigint, inputToken: PublicKey): {
        valid: boolean;
        reason: string;
    };
    /**
     * Update c-threshold value
     * @param newThreshold New c-threshold value
     */
    setCThreshold(newThreshold: number): void;
    /**
     * Get current c-threshold value
     * @returns Current c-threshold
     */
    getCThreshold(): number;
}
//# sourceMappingURL=ShardSelector.d.ts.map