// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title EntityRegistry
/// @notice Identity and permissioning layer for the Phase 1 tokenized-deposit PoC.
///         Tracks which addresses are XYZ entities permitted to hold the deposit
///         token, and who holds the treasury role. The DepositToken contract reads
///         this registry on every state change.
contract EntityRegistry is AccessControl {
    /// @notice Role held by XYZ Treasury: onboards entities and operates the token.
    bytes32 public constant TREASURY_ROLE = keccak256("TREASURY_ROLE");

    /// @notice Internal entities transact in Phase 1; Institutional is reserved for
    ///         a later phase when large institutional clients are onboarded.
    enum EntityType {
        Internal,
        Institutional
    }

    struct Entity {
        string name;
        EntityType entityType;
        bool active;
        bool registered;
    }

    mapping(address account => Entity entity) private _entities;

    event EntityRegistered(address indexed account, string name, EntityType entityType);
    event EntityStatusChanged(address indexed account, bool active);
    event EntityNameChanged(address indexed account, string name);
    event EntityDeregistered(address indexed account);

    error AlreadyRegistered(address account);
    error NotRegistered(address account);

    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /// @notice Onboard a new XYZ entity. Newly registered entities are active.
    function registerEntity(address account, string calldata name, EntityType entityType_)
        external
        onlyRole(TREASURY_ROLE)
    {
        if (_entities[account].registered) revert AlreadyRegistered(account);
        _entities[account] =
            Entity({name: name, entityType: entityType_, active: true, registered: true});
        emit EntityRegistered(account, name, entityType_);
    }

    /// @notice Suspend or reactivate an entity. A suspended entity cannot send or
    ///         receive the deposit token until reactivated.
    function setEntityActive(address account, bool active) external onlyRole(TREASURY_ROLE) {
        if (!_entities[account].registered) revert NotRegistered(account);
        _entities[account].active = active;
        emit EntityStatusChanged(account, active);
    }

    /// @notice Update a registered entity's display name.
    function setEntityName(address account, string calldata name)
        external
        onlyRole(TREASURY_ROLE)
    {
        if (!_entities[account].registered) revert NotRegistered(account);
        _entities[account].name = name;
        emit EntityNameChanged(account, name);
    }

    /// @notice Permanently remove an entity from the registry. The address can be
    ///         re-registered afterwards. Treasury must ensure the entity holds no
    ///         deposit-token balance first — a deregistered entity's tokens freeze,
    ///         since transfers require an active registry entry.
    function deregisterEntity(address account) external onlyRole(TREASURY_ROLE) {
        if (!_entities[account].registered) revert NotRegistered(account);
        delete _entities[account];
        emit EntityDeregistered(account);
    }

    function isRegistered(address account) external view returns (bool) {
        return _entities[account].registered;
    }

    function isActive(address account) external view returns (bool) {
        Entity storage entity = _entities[account];
        return entity.registered && entity.active;
    }

    function isTreasury(address account) external view returns (bool) {
        return hasRole(TREASURY_ROLE, account);
    }

    function entityType(address account) external view returns (EntityType) {
        if (!_entities[account].registered) revert NotRegistered(account);
        return _entities[account].entityType;
    }

    function getEntity(address account) external view returns (Entity memory) {
        return _entities[account];
    }
}
