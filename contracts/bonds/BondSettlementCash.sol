// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @notice Separate, explicitly simulated CAD settlement cash for the bond PoC.
/// Does not mint, move, or alter the existing deposit token or real bank money.
contract BondSettlementCash is ERC20, Ownable {
    constructor(address owner_) ERC20("Canadian Bank Demo CAD", "dCAD") Ownable(owner_) {}
    function decimals() public pure override returns (uint8) { return 2; }
    function mint(address to, uint256 amount) external onlyOwner { _mint(to, amount); }
}
