// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title InsureLedgerRegistry
 * @notice Consortium verification registry for multi-insurer vehicle insurance claim attestations on Avalanche.
 * @dev Stores ONLY opaque pseudonymous references, domain-separated commitments, and minimal status enums.
 *      Never store VINs, owner names, policy numbers, narratives, or raw evidence on-chain.
 */
contract InsureLedgerRegistry {
    enum InsurerStatus {
        None,
        Pending,
        Active,
        Suspended,
        Revoked
    }

    enum ClaimStatus {
        None,
        Submitted,
        Screening,
        UnderReview,
        Approved,
        Rejected,
        Paid,
        Repaired,
        Closed
    }

    struct InsurerRecord {
        InsurerStatus status;
        address walletAddress;
        uint64 updatedAt;
    }

    struct VehicleRefRecord {
        bool exists;
        bytes32 identityCommitment;
        bytes32 registeredByInsurerId;
        uint64 registeredAt;
    }

    struct ClaimRecord {
        bool exists;
        bytes32 insurerId;
        bytes32 vehicleRef;
        bytes32 incidentCommitment;
        bytes32 evidenceCommitment;
        ClaimStatus status;
        uint64 updatedAt;
    }

    address public consortiumAdmin;
    bool public paused;

    mapping(address => bool) public authorizedWriters;
    mapping(bytes32 => InsurerRecord) public insurers;
    mapping(bytes32 => VehicleRefRecord) public vehicleReferences;
    mapping(bytes32 => ClaimRecord) public claims;
    mapping(bytes32 => bool) public damageCommitments;
    mapping(bytes32 => bytes32) public compensationCommitments;

    error Unauthorized();
    error ContractPaused();
    error InvalidZeroInput();
    error InsurerAlreadyExists(bytes32 insurerId);
    error InsurerNotActive(bytes32 insurerId);
    error VehicleRefAlreadyRegistered(bytes32 vehicleRef);
    error VehicleRefNotFound(bytes32 vehicleRef);
    error ClaimAlreadyRegistered(bytes32 claimId);
    error ClaimNotFound(bytes32 claimId);
    error DamageAlreadyRecorded(bytes32 damageId);

    event WriterUpdated(address indexed writer, bool authorized);
    event PausedStateChanged(bool paused);
    event InsurerRegistered(bytes32 indexed insurerId, address indexed walletAddress, InsurerStatus status);
    event InsurerStatusChanged(bytes32 indexed insurerId, InsurerStatus oldStatus, InsurerStatus newStatus);
    event VehicleReferenceRegistered(bytes32 indexed vehicleRef, bytes32 indexed insurerId, bytes32 identityCommitment);
    event ClaimRegistered(
        bytes32 indexed claimId,
        bytes32 indexed insurerId,
        bytes32 indexed vehicleRef,
        bytes32 incidentCommitment,
        bytes32 evidenceCommitment
    );
    event ClaimStatusUpdated(bytes32 indexed claimId, ClaimStatus oldStatus, ClaimStatus newStatus);
    event DamageCommitmentRecorded(
        bytes32 indexed claimId,
        bytes32 indexed damageId,
        bytes32 indexed componentCode,
        bytes32 damageCommitment
    );
    event CompensationCommitmentRecorded(bytes32 indexed claimId, bytes32 commitmentHash, bool isPaid);

    modifier onlyAdmin() {
        if (msg.sender != consortiumAdmin) revert Unauthorized();
        _;
    }

    modifier onlyWriterOrAdmin() {
        if (msg.sender != consortiumAdmin && !authorizedWriters[msg.sender]) revert Unauthorized();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert ContractPaused();
        _;
    }

    constructor(address initialWriter) {
        consortiumAdmin = msg.sender;
        if (initialWriter != address(0)) {
            authorizedWriters[initialWriter] = true;
            emit WriterUpdated(initialWriter, true);
        }
    }

    function setWriter(address writer, bool authorized) external onlyAdmin {
        if (writer == address(0)) revert InvalidZeroInput();
        authorizedWriters[writer] = authorized;
        emit WriterUpdated(writer, authorized);
    }

    function setPaused(bool _paused) external onlyAdmin {
        paused = _paused;
        emit PausedStateChanged(_paused);
    }

    function registerInsurer(bytes32 insurerId, address walletAddress, bool activateImmediately)
        external
        onlyWriterOrAdmin
        whenNotPaused
    {
        if (insurerId == bytes32(0)) revert InvalidZeroInput();
        if (insurers[insurerId].status != InsurerStatus.None) revert InsurerAlreadyExists(insurerId);
        InsurerStatus initialStatus = activateImmediately ? InsurerStatus.Active : InsurerStatus.Pending;
        insurers[insurerId] = InsurerRecord({
            status: initialStatus,
            walletAddress: walletAddress,
            updatedAt: uint64(block.timestamp)
        });
        emit InsurerRegistered(insurerId, walletAddress, initialStatus);
    }

    function setInsurerStatus(bytes32 insurerId, InsurerStatus newStatus)
        external
        onlyAdmin
        whenNotPaused
    {
        InsurerStatus oldStatus = insurers[insurerId].status;
        if (oldStatus == InsurerStatus.None || newStatus == InsurerStatus.None) revert InvalidZeroInput();
        insurers[insurerId].status = newStatus;
        insurers[insurerId].updatedAt = uint64(block.timestamp);
        emit InsurerStatusChanged(insurerId, oldStatus, newStatus);
    }

    function isInsurerActive(bytes32 insurerId) public view returns (bool) {
        return insurers[insurerId].status == InsurerStatus.Active;
    }

    function registerVehicleReference(
        bytes32 vehicleRef,
        bytes32 insurerId,
        bytes32 identityCommitment
    ) external onlyWriterOrAdmin whenNotPaused {
        if (vehicleRef == bytes32(0) || identityCommitment == bytes32(0)) revert InvalidZeroInput();
        if (!isInsurerActive(insurerId)) revert InsurerNotActive(insurerId);
        if (vehicleReferences[vehicleRef].exists) revert VehicleRefAlreadyRegistered(vehicleRef);

        vehicleReferences[vehicleRef] = VehicleRefRecord({
            exists: true,
            identityCommitment: identityCommitment,
            registeredByInsurerId: insurerId,
            registeredAt: uint64(block.timestamp)
        });

        emit VehicleReferenceRegistered(vehicleRef, insurerId, identityCommitment);
    }

    function registerClaim(
        bytes32 claimId,
        bytes32 insurerId,
        bytes32 vehicleRef,
        bytes32 incidentCommitment,
        bytes32 evidenceCommitment
    ) external onlyWriterOrAdmin whenNotPaused {
        if (claimId == bytes32(0) || incidentCommitment == bytes32(0)) revert InvalidZeroInput();
        if (!isInsurerActive(insurerId)) revert InsurerNotActive(insurerId);
        if (!vehicleReferences[vehicleRef].exists) revert VehicleRefNotFound(vehicleRef);
        if (claims[claimId].exists) revert ClaimAlreadyRegistered(claimId);

        claims[claimId] = ClaimRecord({
            exists: true,
            insurerId: insurerId,
            vehicleRef: vehicleRef,
            incidentCommitment: incidentCommitment,
            evidenceCommitment: evidenceCommitment,
            status: ClaimStatus.Submitted,
            updatedAt: uint64(block.timestamp)
        });

        emit ClaimRegistered(claimId, insurerId, vehicleRef, incidentCommitment, evidenceCommitment);
    }

    function updateClaimStatus(bytes32 claimId, ClaimStatus newStatus)
        external
        onlyWriterOrAdmin
        whenNotPaused
    {
        ClaimRecord storage rec = claims[claimId];
        if (!rec.exists) revert ClaimNotFound(claimId);
        if (!isInsurerActive(rec.insurerId)) revert InsurerNotActive(rec.insurerId);
        ClaimStatus oldStatus = rec.status;
        rec.status = newStatus;
        rec.updatedAt = uint64(block.timestamp);
        emit ClaimStatusUpdated(claimId, oldStatus, newStatus);
    }

    function recordDamageCommitment(
        bytes32 claimId,
        bytes32 damageId,
        bytes32 componentCode,
        bytes32 damageCommitment
    ) external onlyWriterOrAdmin whenNotPaused {
        ClaimRecord storage rec = claims[claimId];
        if (!rec.exists) revert ClaimNotFound(claimId);
        if (!isInsurerActive(rec.insurerId)) revert InsurerNotActive(rec.insurerId);
        if (damageCommitments[damageId]) revert DamageAlreadyRecorded(damageId);

        damageCommitments[damageId] = true;
        emit DamageCommitmentRecorded(claimId, damageId, componentCode, damageCommitment);
    }

    function recordCompensationCommitment(
        bytes32 claimId,
        bytes32 commitmentHash,
        bool isPaid
    ) external onlyWriterOrAdmin whenNotPaused {
        ClaimRecord storage rec = claims[claimId];
        if (!rec.exists) revert ClaimNotFound(claimId);
        if (!isInsurerActive(rec.insurerId)) revert InsurerNotActive(rec.insurerId);

        compensationCommitments[claimId] = commitmentHash;
        emit CompensationCommitmentRecorded(claimId, commitmentHash, isPaid);
    }
}
