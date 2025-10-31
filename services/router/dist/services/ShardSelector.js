"use strict";
/**
 * Shard Selector Service
 * Implements smallest-shard identification and selection logic from research paper
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.ShardSelectorService = void 0;
class ShardSelectorService {
    constructor(cThreshold = 0.0104) {
        this.cThreshold = cThreshold;
    }
    /**
     * Select optimal shard for a trade using smallest-shard strategy
     * @param shards Available shards for the token pair
     * @param tradeRequest Trade parameters
     * @returns Routing decision with selected shard
     */
    selectShard(shards, tradeRequest) {
        if (shards.length === 0) {
            return null;
        }
        // Filter active shards only
        const activeShards = shards.filter(s => s.status === 'active');
        if (activeShards.length === 0) {
            return null;
        }
        // Identify smallest shards by deposited amounts (RA values)
        const smallestShards = this.findSmallestShards(activeShards, tradeRequest.inputToken);
        // If multiple shards have equal smallest amounts, select randomly
        const selectedShard = this.selectRandomShard(smallestShards);
        // Validate c-threshold
        const satisfiesCThreshold = this.validateCThreshold(selectedShard, tradeRequest.inputAmount, tradeRequest.inputToken);
        // Calculate expected output and fees
        const { expectedOutput, estimatedFee, priceImpact } = this.calculateTradeMetrics(selectedShard, tradeRequest.inputAmount, tradeRequest.inputToken);
        // Build routing decision
        const decision = {
            shard: selectedShard,
            reason: this.buildSelectionReason(smallestShards.length, satisfiesCThreshold),
            expectedOutput,
            estimatedFee,
            priceImpact,
            satisfiesCThreshold,
            alternatives: smallestShards.filter(s => s.id !== selectedShard.id)
        };
        return decision;
    }
    /**
     * Find shards with smallest deposited amounts (RA values)
     * @param shards Available shards
     * @param inputToken Input token mint address
     * @returns Array of smallest shards
     */
    findSmallestShards(shards, inputToken) {
        if (shards.length === 0) {
            return [];
        }
        // Determine which reserve to compare based on input token
        const getReserveAmount = (shard) => {
            if (shard.tokenPair.tokenA.equals(inputToken)) {
                return shard.reserves.tokenA;
            }
            else {
                return shard.reserves.tokenB;
            }
        };
        // Find minimum reserve amount
        let minReserve = getReserveAmount(shards[0]);
        for (const shard of shards) {
            const reserve = getReserveAmount(shard);
            if (reserve < minReserve) {
                minReserve = reserve;
            }
        }
        // Return all shards with minimum reserve amount
        return shards.filter(shard => getReserveAmount(shard) === minReserve);
    }
    /**
     * Select random shard from array (for equal-sized smallest shards)
     * @param shards Array of shards to choose from
     * @returns Randomly selected shard
     */
    selectRandomShard(shards) {
        if (shards.length === 1) {
            return shards[0];
        }
        const randomIndex = Math.floor(Math.random() * shards.length);
        return shards[randomIndex];
    }
    /**
     * Validate if trade satisfies c-threshold (OA/RA ≤ c)
     * @param shard Selected shard
     * @param inputAmount Trade input amount
     * @param inputToken Input token mint address
     * @returns True if trade satisfies c-threshold
     */
    validateCThreshold(shard, inputAmount, inputToken) {
        // Get input reserve amount (RA)
        const inputReserve = shard.tokenPair.tokenA.equals(inputToken)
            ? shard.reserves.tokenA
            : shard.reserves.tokenB;
        if (inputReserve === BigInt(0)) {
            return false;
        }
        // Calculate OA/RA ratio
        const ratio = Number(inputAmount) / Number(inputReserve);
        // Check if ratio is within c-threshold
        return ratio <= this.cThreshold;
    }
    /**
     * Calculate trade metrics (output, fees, price impact)
     * @param shard Selected shard
     * @param inputAmount Input amount
     * @param inputToken Input token mint address
     * @returns Trade metrics
     */
    calculateTradeMetrics(shard, inputAmount, inputToken) {
        // Determine input and output reserves
        const isTokenA = shard.tokenPair.tokenA.equals(inputToken);
        const inputReserve = isTokenA ? shard.reserves.tokenA : shard.reserves.tokenB;
        const outputReserve = isTokenA ? shard.reserves.tokenB : shard.reserves.tokenA;
        // Calculate output using constant product formula: (x + dx) * (y - dy) = x * y
        // dy = y * dx / (x + dx)
        const inputAmountWithFee = this.applyInputFee(inputAmount, shard);
        const numerator = outputReserve * inputAmountWithFee;
        const denominator = inputReserve + inputAmountWithFee;
        const expectedOutput = numerator / denominator;
        // Calculate fee
        const estimatedFee = inputAmount - inputAmountWithFee;
        // Calculate price impact
        const priceImpact = this.calculatePriceImpact(inputAmount, expectedOutput, inputReserve, outputReserve);
        return {
            expectedOutput,
            estimatedFee,
            priceImpact
        };
    }
    /**
     * Apply SAMM fee to input amount
     * @param inputAmount Input amount
     * @param shard Shard with fee configuration
     * @returns Input amount after fee
     */
    applyInputFee(inputAmount, shard) {
        const { feeNumerator, feeDenominator } = shard.fees;
        // Calculate fee: fee = inputAmount * feeNumerator / feeDenominator
        const fee = (inputAmount * BigInt(feeNumerator)) / BigInt(feeDenominator);
        return inputAmount - fee;
    }
    /**
     * Calculate price impact percentage
     * @param inputAmount Input amount
     * @param outputAmount Output amount
     * @param inputReserve Input reserve
     * @param outputReserve Output reserve
     * @returns Price impact as percentage
     */
    calculatePriceImpact(inputAmount, outputAmount, inputReserve, outputReserve) {
        if (inputReserve === BigInt(0) || outputReserve === BigInt(0)) {
            return 0;
        }
        // Current price: p = outputReserve / inputReserve
        const currentPrice = Number(outputReserve) / Number(inputReserve);
        // Execution price: p_exec = outputAmount / inputAmount
        const executionPrice = Number(outputAmount) / Number(inputAmount);
        // Price impact: (p_exec - p) / p * 100
        const priceImpact = ((executionPrice - currentPrice) / currentPrice) * 100;
        return Math.abs(priceImpact);
    }
    /**
     * Build human-readable selection reason
     * @param numSmallestShards Number of smallest shards found
     * @param satisfiesCThreshold Whether trade satisfies c-threshold
     * @returns Selection reason string
     */
    buildSelectionReason(numSmallestShards, satisfiesCThreshold) {
        let reason = 'Selected using smallest-shard strategy';
        if (numSmallestShards > 1) {
            reason += ` (randomly selected from ${numSmallestShards} equal-sized smallest shards)`;
        }
        if (satisfiesCThreshold) {
            reason += '. Trade satisfies c-non-splitting property';
        }
        else {
            reason += '. Warning: Trade exceeds c-threshold';
        }
        return reason;
    }
    /**
     * Get all shards sorted by size (smallest first)
     * @param shards Available shards
     * @param inputToken Input token mint address
     * @returns Sorted array of shards
     */
    getSortedShardsBySize(shards, inputToken) {
        return [...shards].sort((a, b) => {
            const aReserve = a.tokenPair.tokenA.equals(inputToken)
                ? a.reserves.tokenA
                : a.reserves.tokenB;
            const bReserve = b.tokenPair.tokenA.equals(inputToken)
                ? b.reserves.tokenA
                : b.reserves.tokenB;
            return Number(aReserve - bReserve);
        });
    }
    /**
     * Validate if shard can handle trade amount
     * @param shard Shard to validate
     * @param inputAmount Trade input amount
     * @param inputToken Input token mint address
     * @returns Validation result with reason
     */
    validateShardCapacity(shard, inputAmount, inputToken) {
        const inputReserve = shard.tokenPair.tokenA.equals(inputToken)
            ? shard.reserves.tokenA
            : shard.reserves.tokenB;
        const outputReserve = shard.tokenPair.tokenA.equals(inputToken)
            ? shard.reserves.tokenB
            : shard.reserves.tokenA;
        // Check if shard has sufficient liquidity
        if (outputReserve === BigInt(0)) {
            return {
                valid: false,
                reason: 'Shard has no output token liquidity'
            };
        }
        // Check if trade would drain the pool
        const maxOutput = (outputReserve * BigInt(99)) / BigInt(100); // Max 99% of reserve
        const { expectedOutput } = this.calculateTradeMetrics(shard, inputAmount, inputToken);
        if (expectedOutput > maxOutput) {
            return {
                valid: false,
                reason: 'Trade would drain too much liquidity from shard'
            };
        }
        // Check c-threshold
        const satisfiesCThreshold = this.validateCThreshold(shard, inputAmount, inputToken);
        if (!satisfiesCThreshold) {
            return {
                valid: true,
                reason: 'Trade exceeds c-threshold but is executable'
            };
        }
        return {
            valid: true,
            reason: 'Shard can handle trade'
        };
    }
    /**
     * Update c-threshold value
     * @param newThreshold New c-threshold value
     */
    setCThreshold(newThreshold) {
        if (newThreshold <= 0 || newThreshold > 1) {
            throw new Error('c-threshold must be between 0 and 1');
        }
        this.cThreshold = newThreshold;
    }
    /**
     * Get current c-threshold value
     * @returns Current c-threshold
     */
    getCThreshold() {
        return this.cThreshold;
    }
}
exports.ShardSelectorService = ShardSelectorService;
//# sourceMappingURL=ShardSelector.js.map