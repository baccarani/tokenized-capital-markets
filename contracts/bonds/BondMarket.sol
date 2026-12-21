// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

// ABI boundary to the unmodified upstream ERC-3643 token (Solidity 0.8.17).
interface IRegulatedBond is IERC20 {
    function mint(address to, uint256 amount) external;
    function burn(address from, uint256 amount) external;
}

/// @notice Two-bank, single-chain delivery-versus-payment and servicing PoC.
/// CCIP transport is deliberately not simulated as cross-chain atomicity.
contract BondMarket is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;
    IRegulatedBond public immutable bond;
    IERC20 public immutable cash;
    address public immutable bankA;
    address public immutable bankB;
    uint256 public constant ISSUE_SIZE = 10_000;
    uint256 public constant FACE_VALUE = 100_000; // CAD cents per whole bond
    uint256 public constant COUPON_BPS = 423;
    uint256 public constant PERIOD = 365 days;
    uint256 public issuedAt;
    uint256 public maturity;
    uint256 public couponsPaid;
    uint256 public allocatedProceeds;

    enum State { Open, Settled, Cancelled }
    struct Order { address seller; address buyer; uint256 bonds; uint256 cashAmount; uint256 expiry; State state; }
    Order[] public orders;
    enum RepoState { Offered, Funded, Repaid, Defaulted, Cancelled }
    struct Repo { address borrower; address lender; uint256 collateral; uint256 principal; uint256 repayment; uint256 due; RepoState state; }
    Repo[] public repos;
    mapping(address => uint256) public escrowedBonds;

    event BondsIssued(address indexed bank, uint256 units, uint256 notional);
    event OrderOpened(uint256 indexed id, address indexed seller, address indexed buyer, uint256 units, uint256 cashAmount);
    event OrderSettled(uint256 indexed id, address indexed buyer, uint256 units, uint256 cashAmount);
    event OrderCancelled(uint256 indexed id);
    event RepoOpened(uint256 indexed id, address indexed borrower, address indexed lender, uint256 collateral, uint256 principal, uint256 repayment, uint256 due);
    event RepoFunded(uint256 indexed id);
    event RepoClosed(uint256 indexed id, RepoState state);
    event CouponPaid(uint256 indexed period, uint256 bankAEntitlement, uint256 bankBEntitlement);
    event Redeemed(address indexed holder, uint256 units, uint256 cashAmount);
    event ProceedsAllocated(bytes32 indexed ref, uint256 amount, uint256 cumulative);

    constructor(address bond_, address cash_, address bankA_, address bankB_, address owner_) Ownable(owner_) {
        require(bond_.code.length > 0 && cash_.code.length > 0, "Invalid assets");
        require(bankA_ != address(0) && bankB_ != address(0) && bankA_ != bankB_, "Invalid banks");
        bond = IRegulatedBond(bond_); cash = IERC20(cash_); bankA = bankA_; bankB = bankB_;
    }

    modifier onlyBank() { require(msg.sender == bankA || msg.sender == bankB, "Bank account required"); _; }
    function orderCount() external view returns (uint256) { return orders.length; }
    function repoCount() external view returns (uint256) { return repos.length; }
    function nextCouponAt() public view returns (uint256) { return issuedAt == 0 || couponsPaid == 5 ? 0 : issuedAt + (couponsPaid + 1) * PERIOD; }

    function issue() external nonReentrant {
        require(msg.sender == bankA || msg.sender == owner(), "Issuer required");
        require(issuedAt == 0 && bond.totalSupply() == 0, "Already issued");
        issuedAt = block.timestamp; maturity = block.timestamp + 5 * PERIOD;
        bond.mint(bankA, ISSUE_SIZE);
        emit BondsIssued(bankA, ISSUE_SIZE, ISSUE_SIZE * FACE_VALUE);
    }

    function openOrder(address buyer, uint256 units, uint256 unitPrice, uint256 expiry) external onlyBank nonReentrant {
        require(issuedAt != 0 && block.timestamp < maturity, "Issue not trading");
        require(buyer == (msg.sender == bankA ? bankB : bankA), "Wrong counterparty");
        require(units > 0 && unitPrice > 0 && expiry > block.timestamp && expiry <= maturity, "Invalid order");
        uint256 id = orders.length;
        orders.push(Order(msg.sender, buyer, units, units * unitPrice, expiry, State.Open));
        escrowedBonds[msg.sender] += units;
        IERC20(address(bond)).safeTransferFrom(msg.sender, address(this), units);
        emit OrderOpened(id, msg.sender, buyer, units, units * unitPrice);
    }

    function settleOrder(uint256 id) external nonReentrant {
        Order storage order = orders[id];
        require(order.state == State.Open && msg.sender == order.buyer, "Order not available");
        require(block.timestamp <= order.expiry, "Order expired");
        order.state = State.Settled; escrowedBonds[order.seller] -= order.bonds;
        cash.safeTransferFrom(order.buyer, order.seller, order.cashAmount);
        IERC20(address(bond)).safeTransfer(order.buyer, order.bonds);
        emit OrderSettled(id, order.buyer, order.bonds, order.cashAmount);
    }

    function cancelOrder(uint256 id) external nonReentrant {
        Order storage order = orders[id];
        require(order.state == State.Open, "Order closed");
        require(msg.sender == order.seller || block.timestamp > order.expiry, "Cannot cancel");
        order.state = State.Cancelled; escrowedBonds[order.seller] -= order.bonds;
        IERC20(address(bond)).safeTransfer(order.seller, order.bonds);
        emit OrderCancelled(id);
    }

    function openRepo(address lender, uint256 units, uint256 principal, uint256 repayment, uint256 due) external onlyBank nonReentrant {
        require(issuedAt != 0 && block.timestamp < maturity, "Issue not trading");
        require(lender == (msg.sender == bankA ? bankB : bankA), "Wrong counterparty");
        require(units > 0 && principal > 0 && repayment >= principal && due > block.timestamp && due < maturity, "Invalid repo");
        uint256 id = repos.length;
        repos.push(Repo(msg.sender, lender, units, principal, repayment, due, RepoState.Offered));
        escrowedBonds[msg.sender] += units;
        IERC20(address(bond)).safeTransferFrom(msg.sender, address(this), units);
        emit RepoOpened(id, msg.sender, lender, units, principal, repayment, due);
    }

    function fundRepo(uint256 id) external nonReentrant {
        Repo storage repo = repos[id];
        require(repo.state == RepoState.Offered && msg.sender == repo.lender && block.timestamp < repo.due, "Repo not available");
        repo.state = RepoState.Funded;
        cash.safeTransferFrom(repo.lender, repo.borrower, repo.principal);
        emit RepoFunded(id);
    }

    function repayRepo(uint256 id) external nonReentrant {
        Repo storage repo = repos[id];
        require(repo.state == RepoState.Funded && msg.sender == repo.borrower && block.timestamp <= repo.due, "Cannot repay");
        repo.state = RepoState.Repaid; escrowedBonds[repo.borrower] -= repo.collateral;
        cash.safeTransferFrom(repo.borrower, repo.lender, repo.repayment);
        IERC20(address(bond)).safeTransfer(repo.borrower, repo.collateral);
        emit RepoClosed(id, repo.state);
    }

    function closeRepo(uint256 id) external nonReentrant {
        Repo storage repo = repos[id];
        if (repo.state == RepoState.Offered) {
            require(msg.sender == repo.borrower || block.timestamp >= repo.due, "Cannot cancel repo");
            repo.state = RepoState.Cancelled;
        } else {
            require(repo.state == RepoState.Funded && msg.sender == repo.lender && block.timestamp > repo.due, "Cannot claim collateral");
            repo.state = RepoState.Defaulted;
        }
        escrowedBonds[repo.borrower] -= repo.collateral;
        IERC20(address(bond)).safeTransfer(repo.state == RepoState.Defaulted ? repo.lender : repo.borrower, repo.collateral);
        emit RepoClosed(id, repo.state);
    }

    // The payment transaction is the record-date snapshot. Escrowed positions
    // remain attributed to the seller/borrower until settlement/default.
    function payCoupon() external onlyOwner nonReentrant {
        uint256 due = nextCouponAt();
        require(due != 0 && block.timestamp >= due, "Coupon not due");
        uint256 a = bond.balanceOf(bankA) + escrowedBonds[bankA];
        uint256 b = bond.balanceOf(bankB) + escrowedBonds[bankB];
        require(a + b == bond.totalSupply(), "Untracked holder");
        couponsPaid++;
        uint256 amountA = a * FACE_VALUE * COUPON_BPS / 10_000;
        uint256 amountB = b * FACE_VALUE * COUPON_BPS / 10_000;
        if (amountB > 0) cash.safeTransferFrom(bankA, bankB, amountB);
        emit CouponPaid(couponsPaid, amountA, amountB);
    }

    function redeem(uint256 units) external onlyBank nonReentrant {
        require(issuedAt != 0 && block.timestamp >= maturity && couponsPaid == 5 && units > 0, "Not redeemable");
        bond.burn(msg.sender, units);
        if (msg.sender != bankA) cash.safeTransferFrom(bankA, msg.sender, units * FACE_VALUE);
        emit Redeemed(msg.sender, units, units * FACE_VALUE);
    }

    function allocateProceeds(bytes32 ref, uint256 amount) external onlyOwner {
        require(issuedAt != 0 && ref != bytes32(0) && amount > 0 && allocatedProceeds + amount <= ISSUE_SIZE * FACE_VALUE, "Invalid allocation");
        allocatedProceeds += amount;
        emit ProceedsAllocated(ref, amount, allocatedProceeds);
    }
}
