// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "../src/InsureLedgerRegistry.sol";

interface Vm {
    function prank(address) external;
    function expectRevert(bytes4) external;
}

contract InsureLedgerRegistryTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    InsureLedgerRegistry registry;

    bytes32 constant INSURER_A = keccak256("INSURER_ALPHA");
    bytes32 constant INSURER_B = keccak256("INSURER_BETA");
    bytes32 constant VEHICLE_REF = keccak256("VEH-12345678");
    bytes32 constant ID_COMMIT = keccak256("ID_COMMIT");
    bytes32 constant CLAIM_1 = keccak256("CLAIM_1");
    bytes32 constant CLAIM_2 = keccak256("CLAIM_2");

    function setUp() public {
        registry = new InsureLedgerRegistry(address(this));
        registry.registerInsurer(INSURER_A, address(0x1111), true);
        registry.registerVehicleReference(VEHICLE_REF, INSURER_A, ID_COMMIT);
    }

    function testRegisterClaimAndRepeatedComponent() public {
        registry.registerClaim(CLAIM_1, INSURER_A, VEHICLE_REF, keccak256("INC1"), keccak256("EV1"));
        registry.recordDamageCommitment(CLAIM_1, keccak256("DMG1"), keccak256("FRONT_BUMPER"), keccak256("D1"));
        // Same component on a new claim should succeed
        registry.registerClaim(CLAIM_2, INSURER_A, VEHICLE_REF, keccak256("INC2"), keccak256("EV2"));
        registry.recordDamageCommitment(CLAIM_2, keccak256("DMG2"), keccak256("FRONT_BUMPER"), keccak256("D2"));
    }

    function testRevertUnauthorizedCaller() public {
        vm.prank(address(0xBEEF));
        vm.expectRevert(InsureLedgerRegistry.Unauthorized.selector);
        registry.registerInsurer(INSURER_B, address(0x2222), true);
    }

    function testRevertSuspendedInsurerClaim() public {
        registry.setInsurerStatus(INSURER_A, InsureLedgerRegistry.InsurerStatus.Suspended);
        vm.expectRevert(abi.encodeWithSelector(InsureLedgerRegistry.InsurerNotActive.selector, INSURER_A));
        registry.registerClaim(CLAIM_1, INSURER_A, VEHICLE_REF, keccak256("INC1"), keccak256("EV1"));
    }
}
