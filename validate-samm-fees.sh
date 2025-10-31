#!/bin/bash
set -e

echo "======================================"
echo "SAMM Fee Structure Validation Script"
echo "======================================"
echo ""

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}Running SAMM fee structure validation tests...${NC}"
echo ""

# Test 1: Basic SAMM fee calculation
echo "Test 1: Basic SAMM fee calculation with research paper parameters"
cd token-swap/program
if cargo test test_samm_fee_calculation_basic --quiet; then
    echo -e "${GREEN}✓ Basic fee calculation test passed${NC}"
else
    echo -e "${RED}❌ Basic fee calculation test failed${NC}"
    exit 1
fi

# Test 2: Research paper parameters validation
echo "Test 2: Research paper parameters (β1=-1.05, rmax=0.012, rmin=0.001)"
if cargo test test_samm_fee_with_paper_parameters --quiet; then
    echo -e "${GREEN}✓ Research paper parameters test passed${NC}"
else
    echo -e "${RED}❌ Research paper parameters test failed${NC}"
    exit 1
fi

# Test 3: Minimum fee rate validation
echo "Test 3: Minimum fee rate (rmin) validation"
if cargo test test_samm_fee_minimum_rate --quiet; then
    echo -e "${GREEN}✓ Minimum fee rate test passed${NC}"
else
    echo -e "${RED}❌ Minimum fee rate test failed${NC}"
    exit 1
fi

# Test 4: c-non-splitting property
echo "Test 4: c-non-splitting property (c=0.0104)"
if cargo test test_c_non_splitting_property --quiet; then
    echo -e "${GREEN}✓ c-non-splitting property test passed${NC}"
else
    echo -e "${RED}❌ c-non-splitting property test failed${NC}"
    exit 1
fi

# Test 5: c-smaller-better property
echo "Test 5: c-smaller-better property"
if cargo test test_c_smaller_better_property --quiet; then
    echo -e "${GREEN}✓ c-smaller-better property test passed${NC}"
else
    echo -e "${RED}❌ c-smaller-better property test failed${NC}"
    exit 1
fi

# Test 6: Edge cases
echo "Test 6: Edge cases and overflow protection"
if cargo test test_edge_cases --quiet; then
    echo -e "${GREEN}✓ Edge cases test passed${NC}"
else
    echo -e "${RED}❌ Edge cases test failed${NC}"
    exit 1
fi

# Test 7: Fee monotonicity
echo "Test 7: Fee monotonicity (larger trades have higher fees)"
if cargo test test_fee_monotonicity --quiet; then
    echo -e "${GREEN}✓ Fee monotonicity test passed${NC}"
else
    echo -e "${RED}❌ Fee monotonicity test failed${NC}"
    exit 1
fi

cd ../..

echo ""
echo -e "${GREEN}======================================"
echo "All SAMM Fee Structure Tests Passed!"
echo "======================================${NC}"
echo ""

echo "Validated properties:"
echo "✓ SAMM formula: tf_SAMM(RA,RB,OA) = (RB/RA) × OA × max{rmin, β1×(OA/RA) + rmax}"
echo "✓ Parameters: β1=-1.05, rmax=0.012, rmin=0.001, c=0.0104"
echo "✓ c-non-splitting: Single shard trades cost less than split trades when OA/RA ≤ c"
echo "✓ c-smaller-better: Smaller shards provide better rates than larger shards when OA/RA ≤ c"
echo "✓ Minimum fee protection: Fee never goes below rmin"
echo "✓ Edge case handling: Zero amounts and overflow protection"
echo "✓ Fee monotonicity: Larger trades have proportionally higher fees"
echo ""

echo "Next steps:"
echo "1. Build the program: cd token-swap/program && cargo build-sbf"
echo "2. Deploy to devnet: ./deploy-samm.sh devnet"
echo "3. Test live operations: ./test-samm.sh devnet"
echo ""