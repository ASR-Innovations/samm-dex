"use strict";
/**
 * SAMM Shard Types and Interfaces
 * Defines data structures for shard discovery, monitoring, and routing
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.ShardStatus = void 0;
/**
 * Shard status enumeration
 */
var ShardStatus;
(function (ShardStatus) {
    ShardStatus["ACTIVE"] = "active";
    ShardStatus["INACTIVE"] = "inactive";
    ShardStatus["REBALANCING"] = "rebalancing";
    ShardStatus["CREATING"] = "creating";
    ShardStatus["REMOVING"] = "removing";
    ShardStatus["ERROR"] = "error";
})(ShardStatus || (exports.ShardStatus = ShardStatus = {}));
//# sourceMappingURL=shard.js.map