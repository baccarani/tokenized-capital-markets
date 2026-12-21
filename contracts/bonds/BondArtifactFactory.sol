// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Address} from "@openzeppelin/contracts/utils/Address.sol";

interface IArtifactOwnable { function transferOwnership(address owner) external; }

/// @notice Deploys the published T-REX creation bytecode without recompiling or
/// modifying its pinned Solidity 0.8.17 source. Initialization is atomic.
contract BondArtifactFactory {
    event ArtifactDeployed(address indexed deployed, address indexed owner, bytes32 codeHash);

    function deploy(bytes memory creationCode, bytes calldata initialization) external returns (address deployed) {
        assembly ("memory-safe") { deployed := create(0, add(creationCode, 32), mload(creationCode)) }
        require(deployed != address(0), "Artifact deployment failed");
        Address.functionCall(deployed, initialization);
        IArtifactOwnable(deployed).transferOwnership(msg.sender);
        emit ArtifactDeployed(deployed, msg.sender, keccak256(creationCode));
    }
}
