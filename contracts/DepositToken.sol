// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {EntityRegistry} from "./EntityRegistry.sol";

/// @title DepositToken
/// @notice XYZ-issued tokenized deposit (XYZD) for the Phase 1 internal-treasury PoC.
///         Each token represents one cent of an XYZ commercial-bank deposit. The
///         ledger is permissioned: only registered, active XYZ entities can hold it.
///         XYZ Treasury mints against off-chain deposits, redeems on burn, and can
///         rebalance liquidity between entities for intraday cash concentration.
contract DepositToken is ERC20 {
    /// @notice The permissioning source of truth.
    EntityRegistry public immutable registry;

    /// @notice Emitted when an off-chain deposit is tokenized. `ref` links the
    ///         on-chain entry to the core-banking record for reconciliation.
    event DepositMinted(address indexed to, uint256 amount, bytes32 indexed ref);

    /// @notice Emitted when tokens are redeemed back to an off-chain deposit.
    event DepositRedeemed(address indexed from, uint256 amount, bytes32 indexed ref);

    /// @notice Emitted when Treasury concentrates liquidity between entities.
    event LiquidityRebalanced(
        address indexed from, address indexed to, uint256 amount, bytes32 indexed ref
    );

    error NotTreasury(address caller);
    error EntityNotActive(address account);

    modifier onlyTreasury() {
        if (!registry.isTreasury(msg.sender)) revert NotTreasury(msg.sender);
        _;
    }

    constructor(EntityRegistry registry_) ERC20("XYZ Tokenized Deposit", "XYZD") {
        registry = registry_;
    }

    /// @notice Deposit tokens represent CAD cents, so two decimal places.
    function decimals() public pure override returns (uint8) {
        return 2;
    }

    /// @notice Tokenize an off-chain deposit by minting XYZD to an active entity.
    function mint(address to, uint256 amount, bytes32 ref) external onlyTreasury {
        _mint(to, amount);
        emit DepositMinted(to, amount, ref);
    }

    /// @notice Redeem XYZD back to an off-chain deposit by burning it.
    function burn(address from, uint256 amount, bytes32 ref) external onlyTreasury {
        _burn(from, amount);
        emit DepositRedeemed(from, amount, ref);
    }

    /// @notice Move liquidity between two internal entities. Treasury has authority
    ///         over internal entities, so no allowance from `from` is required.
    function rebalance(address from, address to, uint256 amount, bytes32 ref)
        external
        onlyTreasury
    {
        _transfer(from, to, amount);
        emit LiquidityRebalanced(from, to, amount, ref);
    }

    /// @dev Enforces the permissioned ledger on every mint, burn, transfer, and
    ///      rebalance. `from`/`to` are zero for mint/burn respectively and skipped.
    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && !registry.isActive(from)) revert EntityNotActive(from);
        if (to != address(0) && !registry.isActive(to)) revert EntityNotActive(to);
        super._update(from, to, value);
    }
}
