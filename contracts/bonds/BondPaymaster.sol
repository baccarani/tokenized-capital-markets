// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {BasePaymaster} from "@account-abstraction/contracts/core/BasePaymaster.sol";
import {IEntryPoint} from "@account-abstraction/contracts/interfaces/IEntryPoint.sol";
import {PackedUserOperation} from "@account-abstraction/contracts/interfaces/PackedUserOperation.sol";
import {Bytes} from "@openzeppelin/contracts/utils/Bytes.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice Sponsors the existing two-bank bond workflow from an EntryPoint
/// deposit. Account signatures and nonces are still validated by EntryPoint.
contract BondPaymaster is BasePaymaster {
    address public immutable bankA;
    address public immutable bankB;
    address public immutable bond;
    address public immutable cash;
    address public immutable market;
    uint256 public maxCostPerOperation = 0.005 ether;
    bool public sponsorshipEnabled = true;
    bytes4 private constant EXECUTE = bytes4(keccak256("execute(bytes32,bytes)"));
    bytes32 private constant BATCH_MODE = bytes32(uint256(1) << 248);
    struct Call { address target; uint256 value; bytes data; }

    event SponsorshipChanged(bool enabled);
    event GasSponsored(address indexed account, PostOpMode mode, uint256 costBeforePostOp);

    constructor(address entryPoint_, address bankA_, address bankB_, address bond_, address cash_, address market_)
        BasePaymaster(IEntryPoint(entryPoint_))
    {
        require(bankA_.code.length > 0 && bankB_.code.length > 0 && bankA_ != bankB_, "Invalid banks");
        require(bond_.code.length > 0 && cash_.code.length > 0 && market_.code.length > 0, "Invalid protocols");
        bankA = bankA_; bankB = bankB_; bond = bond_; cash = cash_; market = market_;
    }

    function setSponsorshipEnabled(bool enabled) external onlyOwner {
        sponsorshipEnabled = enabled;
        emit SponsorshipChanged(enabled);
    }

    function _validatePaymasterUserOp(PackedUserOperation calldata op, bytes32, uint256 maxCost)
        internal view override returns (bytes memory context, uint256 validationData)
    {
        require(sponsorshipEnabled, "Sponsorship paused");
        require(op.sender == bankA || op.sender == bankB, "Bank not sponsored");
        require(maxCost <= maxCostPerOperation, "Sponsor cost limit exceeded");
        require(op.initCode.length == 0 && op.paymasterAndData.length == 52, "Unsupported operation");
        require(op.callData.length >= 4 && bytes4(op.callData[:4]) == EXECUTE, "Batch execution required");
        (bytes32 mode, bytes memory executionData) = abi.decode(op.callData[4:], (bytes32, bytes));
        require(mode == BATCH_MODE, "Unsupported batch mode");
        Call[] memory calls = abi.decode(executionData, (Call[]));
        require(calls.length > 0 && calls.length <= 8, "Batch limit exceeded");
        for (uint256 i; i < calls.length; i++) {
            Call memory call_ = calls[i];
            require(call_.value == 0 && call_.data.length >= 4, "Unsupported call");
            bytes4 selector = bytes4(call_.data);
            if (call_.target == bond || call_.target == cash) {
                require(selector == IERC20.approve.selector && call_.data.length == 68, "Only settlement approvals sponsored");
                (address spender, uint256 amount) = abi.decode(Bytes.slice(call_.data, 4), (address, uint256));
                require(spender == market, "Spender not sponsored");
                require(amount <= (call_.target == bond ? 10_000 : 1_211_500_000), "Approval limit exceeded");
            } else {
                require(call_.target == market, "Protocol call not sponsored");
                if (selector == bytes4(keccak256("issue()"))) {
                    require(op.sender == bankA && call_.data.length == 4, "Issuer required");
                } else {
                    require(_marketSelector(selector), "Protocol call not sponsored");
                }
            }
        }
        return (abi.encode(op.sender), 0);
    }

    function _marketSelector(bytes4 selector) private pure returns (bool) {
        return selector == bytes4(keccak256("openOrder(address,uint256,uint256,uint256)"))
            || selector == bytes4(keccak256("settleOrder(uint256)"))
            || selector == bytes4(keccak256("cancelOrder(uint256)"))
            || selector == bytes4(keccak256("openRepo(address,uint256,uint256,uint256,uint256)"))
            || selector == bytes4(keccak256("fundRepo(uint256)"))
            || selector == bytes4(keccak256("repayRepo(uint256)"))
            || selector == bytes4(keccak256("closeRepo(uint256)"))
            || selector == bytes4(keccak256("redeem(uint256)"));
    }

    function _postOp(PostOpMode mode, bytes calldata context, uint256 actualGasCost, uint256)
        internal override
    {
        emit GasSponsored(abi.decode(context, (address)), mode, actualGasCost);
    }
}
