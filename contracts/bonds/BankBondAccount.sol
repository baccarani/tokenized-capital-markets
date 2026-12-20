// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {BondAccount} from "./BondAccount.sol";
import {SignerECDSA} from "@openzeppelin/contracts/utils/cryptography/signers/SignerECDSA.sol";
import {IEntryPoint} from "@openzeppelin/contracts/interfaces/draft-IERC4337.sol";

/// @notice A bank's ERC-4337 account, using OpenZeppelin signing and execution.
contract BankBondAccount is BondAccount, SignerECDSA {
    IEntryPoint private immutable _entryPoint;
    string public bankName;
    mapping(address => bool) public allowedTargets;
    struct Call { address target; uint256 value; bytes data; }

    constructor(string memory name_, address owner_, address entryPoint_) SignerECDSA(owner_) {
        require(owner_ != address(0) && entryPoint_.code.length > 0, "Invalid account configuration");
        bankName = name_;
        _entryPoint = IEntryPoint(entryPoint_);
    }

    function entryPoint() public view override returns (IEntryPoint) { return _entryPoint; }

    function setTargetAllowed(address target, bool allowed) external {
        require(msg.sender == signer(), "Account owner required");
        require(target.code.length > 0, "Target must be a contract");
        allowedTargets[target] = allowed;
    }

    function execute(bytes32 mode, bytes calldata data) public payable override {
        require(msg.value == 0 && supportsExecutionMode(mode), "Unsupported execution");
        Call[] memory calls = abi.decode(data, (Call[]));
        require(calls.length > 0 && calls.length <= 8, "Batch limit exceeded");
        for (uint256 i; i < calls.length; i++) {
            require(calls[i].value == 0 && allowedTargets[calls[i].target], "Target not permitted");
        }
        super.execute(mode, data);
    }

    // Direct owner execution is also available, explicitly distinguished from
    // ERC-4337 operations in the UI. No public relayer has execution authority.
    function _erc7821AuthorizedExecutor(address caller, bytes32 mode, bytes calldata data)
        internal view override returns (bool)
    {
        return caller == signer() || super._erc7821AuthorizedExecutor(caller, mode, data);
    }
}
