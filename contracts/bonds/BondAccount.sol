// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Account} from "@openzeppelin/contracts/account/Account.sol";
import {ERC7821} from "@openzeppelin/contracts/account/extensions/draft-ERC7821.sol";

/// @notice Abstract ERC-4337 account foundation for the bonds use case.
/// @dev BankBondAccount supplies the signer, protocol allowlist, and explicit
/// EntryPoint version. This shared base authorizes the EntryPoint executor.
abstract contract BondAccount is Account, ERC7821 {
    function _erc7821AuthorizedExecutor(
        address caller,
        bytes32 mode,
        bytes calldata executionData
    ) internal view virtual override returns (bool) {
        return caller == address(entryPoint()) ||
            super._erc7821AuthorizedExecutor(caller, mode, executionData);
    }
}
