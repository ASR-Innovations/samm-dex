/**
 * Shard Selector Service Tests
 * Tests for smallest-shard identification and selection logic
 */

import { ShardSelectorService } from '../services/ShardSelector';
import { Shard, TradeRequest, ShardStatus } from '../types/shard';
import { PublicKey } from '@solana/web3.js';

describe('ShardSelectorService', () => {
  let selectorService: ShardSelectorService;
  let mockShards: Shard[];
  let mockTradeRequest: TradeRequest;

  beforeEach(() => {
    selectorService = new ShardSelectorService(0.0104);

    // Create mock shards with different reserve amounts
    mockShards = [
      createMockShard('shard1', BigInt(100000), BigInt(100000)),
      createMockShard('shard2', BigInt(50000), BigInt(50000)),   // Smallest
      createMockShard('shard3', BigInt(200000), BigInt(200000)),
      createMockShard('shard4', BigInt(50000), BigInt(50000)),   // Also smallest
    ];

    mockTradeRequest = {
      tokenPair: {
        tokenA: new PublicKey('TokenAMint111111111111111111111111111111111'),
        tokenB: new PublicKey('TokenBMint111111111111111111111111111111111')
      },
      inputToken: new PublicKey('TokenAMint111111111111111111111111111111111'),
      inputAmount: BigInt(1000),
      minOutputAmount: BigInt(900),
      trader: new PublicKey('Trader11111111111111111111111111111111111111')
    };
  });

  describe('selectShard', () => {
    it('should select a shard from smallest shards', () => {
      const decision = selectorService.selectShard(mockShards, mockTradeRequest);

      expect(decision).not.toBeNull();
      expect(decision!.shard.id).toMatch(/shard[24]/); // Should be shard2 or shard4
      expect(decision!.shard.reserves.tokenA).toBe(BigInt(50000));
    });

    it('should return null for empty shard array', () => {
      const decision = selectorService.selectShard([], mockTradeRequest);
      expect(decision).toBeNull();
    });

    it('should filter out inactive shards', () => {
      mockShards[1].status = ShardStatus.INACTIVE;
      mockShards[3].status = ShardStatus.INACTIVE;

      const decision = selectorService.selectShard(mockShards, mockTradeRequest);

      expect(decision).not.toBeNull();
      expect(decision!.shard.id).toBe('shard1'); // Should select next smallest active shard
    });

    it('should validate c-threshold', () => {
      // Small trade that satisfies c-threshold
      const smallTrade = { ...mockTradeRequest, inputAmount: BigInt(500) };
      const decision = selectorService.selectShard(mockShards, smallTrade);

      expect(decision).not.toBeNull();
      expect(decision!.satisfiesCThreshold).toBe(true);
    });

    it('should detect c-threshold violation', () => {
      // Large trade that exceeds c-threshold
      const largeTrade = { ...mockTradeRequest, inputAmount: BigInt(10000) };
      const decision = selectorService.selectShard(mockShards, largeTrade);

      expect(decision).not.toBeNull();
      expect(decision!.satisfiesCThreshold).toBe(false);
    });

    it('should calculate expected output and fees', () => {
      const decision = selectorService.selectShard(mockShards, mockTradeRequest);

      expect(decision).not.toBeNull();
      expect(decision!.expectedOutput).toBeGreaterThan(BigInt(0));
      expect(decision!.estimatedFee).toBeGreaterThan(BigInt(0));
      expect(decision!.priceImpact).toBeGreaterThanOrEqual(0);
    });

    it('should provide alternatives when multiple smallest shards exist', () => {
      const decision = selectorService.selectShard(mockShards, mockTradeRequest);

      expect(decision).not.toBeNull();
      expect(decision!.alternatives).toBeDefined();
      expect(decision!.alternatives!.length).toBeGreaterThan(0);
    });
  });

  describe('getSortedShardsBySize', () => {
    it('should sort shards by reserve amount (smallest first)', () => {
      const sorted = selectorService.getSortedShardsBySize(
        mockShards,
        mockTradeRequest.inputToken
      );

      expect(sorted[0].reserves.tokenA).toBe(BigInt(50000));
      expect(sorted[1].reserves.tokenA).toBe(BigInt(50000));
      expect(sorted[2].reserves.tokenA).toBe(BigInt(100000));
      expect(sorted[3].reserves.tokenA).toBe(BigInt(200000));
    });
  });

  describe('validateShardCapacity', () => {
    it('should validate shard can handle trade', () => {
      const validation = selectorService.validateShardCapacity(
        mockShards[0],
        BigInt(1000),
        mockTradeRequest.inputToken
      );

      expect(validation.valid).toBe(true);
    });

    it('should reject trade that would drain pool', () => {
      const validation = selectorService.validateShardCapacity(
        mockShards[0],
        BigInt(1000000), // Very large trade
        mockTradeRequest.inputToken
      );

      expect(validation.valid).toBe(false);
      expect(validation.reason).toContain('drain');
    });

    it('should reject shard with no liquidity', () => {
      const emptyShard = createMockShard('empty', BigInt(0), BigInt(0));
      
      const validation = selectorService.validateShardCapacity(
        emptyShard,
        BigInt(1000),
        mockTradeRequest.inputToken
      );

      expect(validation.valid).toBe(false);
      expect(validation.reason).toContain('no output token liquidity');
    });
  });

  describe('c-threshold management', () => {
    it('should get current c-threshold', () => {
      expect(selectorService.getCThreshold()).toBe(0.0104);
    });

    it('should update c-threshold', () => {
      selectorService.setCThreshold(0.02);
      expect(selectorService.getCThreshold()).toBe(0.02);
    });

    it('should reject invalid c-threshold values', () => {
      expect(() => selectorService.setCThreshold(0)).toThrow();
      expect(() => selectorService.setCThreshold(-0.01)).toThrow();
      expect(() => selectorService.setCThreshold(1.5)).toThrow();
    });
  });
});

/**
 * Helper function to create mock shard
 */
function createMockShard(id: string, reserveA: bigint, reserveB: bigint): Shard {
  return {
    id,
    address: new PublicKey(`Shard${id}11111111111111111111111111111111111`),
    tokenPair: {
      tokenA: new PublicKey('TokenAMint111111111111111111111111111111111'),
      tokenB: new PublicKey('TokenBMint111111111111111111111111111111111')
    },
    reserves: {
      tokenA: reserveA,
      tokenB: reserveB,
      poolTokenSupply: reserveA + reserveB,
      timestamp: Date.now()
    },
    metrics: {
      totalTransactions: 0,
      tps: 0,
      volumeUSD: 0,
      feesCollected: BigInt(0),
      avgTradeSize: BigInt(0),
      utilizationRate: 0,
      price: Number(reserveB) / Number(reserveA)
    },
    fees: {
      feeNumerator: 25,
      feeDenominator: 10000,
      beta1: -1050000,
      rmin: 1000,
      rmax: 12000,
      cThreshold: 10400
    },
    lastUpdated: Date.now(),
    status: ShardStatus.ACTIVE
  };
}