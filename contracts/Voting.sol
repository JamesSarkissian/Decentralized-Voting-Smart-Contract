// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title Decentralized Voting
/// @notice Admins whitelist eligible voters and create yes/no proposals with a deadline.
///         Each registered voter can vote once per proposal. Totals update automatically
///         with every vote and anyone can read the results on-chain.
contract Voting is AccessControl {
    /// @notice Role allowed to register voters and create proposals.
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");

    /// @notice Upper bound on a single batch registration, to avoid running out of gas.
    uint256 public constant MAX_BATCH = 200;

    struct Proposal {
        string description;
        uint256 yesVotes;
        uint256 noVotes;
        uint256 deadline; // unix timestamp (seconds); voting closes at this time
        address creator;
    }

    /// @dev Proposal ids start at 0 and increase by 1.
    Proposal[] private _proposals;

    /// @notice Whether an address is allowed to vote.
    mapping(address => bool) public isEligible;

    /// @notice hasVoted[proposalId][voter] is true once that voter has voted on that proposal.
    mapping(uint256 => mapping(address => bool)) public hasVoted;

    /// @notice Number of currently registered voters.
    uint256 public voterCount;

    event VoterRegistered(address indexed voter, address indexed by);
    event VoterRemoved(address indexed voter, address indexed by);
    event ProposalCreated(uint256 indexed proposalId, string description, uint256 deadline, address indexed creator);
    event VoteCast(uint256 indexed proposalId, address indexed voter, bool support);

    error ZeroAddress();
    error AlreadyRegistered(address voter);
    error NotRegistered(address voter);
    error NotEligible(address voter);
    error EmptyDescription();
    error InvalidDuration();
    error BatchTooLarge();
    error ProposalNotFound(uint256 proposalId);
    error VotingClosed(uint256 proposalId);
    error AlreadyVoted(uint256 proposalId, address voter);

    /// @param extraAdmins Additional admin wallets (e.g. teammates). The deployer is always an admin.
    constructor(address[] memory extraAdmins) {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        for (uint256 i = 0; i < extraAdmins.length; i++) {
            if (extraAdmins[i] == address(0)) revert ZeroAddress();
            _grantRole(ADMIN_ROLE, extraAdmins[i]);
        }
    }

    // ---------------------------------------------------------------------
    // Voter registry (admin only)
    // ---------------------------------------------------------------------

    /// @notice Whitelist one voter.
    function registerVoter(address voter) external onlyRole(ADMIN_ROLE) {
        _register(voter);
    }

    /// @notice Whitelist many voters in one transaction (max MAX_BATCH).
    function registerVoters(address[] calldata voters) external onlyRole(ADMIN_ROLE) {
        if (voters.length > MAX_BATCH) revert BatchTooLarge();
        for (uint256 i = 0; i < voters.length; i++) {
            _register(voters[i]);
        }
    }

    /// @notice Remove a voter from the whitelist. Votes they already cast still count.
    function removeVoter(address voter) external onlyRole(ADMIN_ROLE) {
        if (!isEligible[voter]) revert NotRegistered(voter);
        isEligible[voter] = false;
        voterCount -= 1;
        emit VoterRemoved(voter, msg.sender);
    }

    function _register(address voter) private {
        if (voter == address(0)) revert ZeroAddress();
        if (isEligible[voter]) revert AlreadyRegistered(voter);
        isEligible[voter] = true;
        voterCount += 1;
        emit VoterRegistered(voter, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Proposals
    // ---------------------------------------------------------------------

    /// @notice Create a yes/no proposal that is open for `durationSeconds` from now.
    /// @return proposalId The id of the new proposal.
    function createProposal(string calldata description, uint256 durationSeconds)
        external
        onlyRole(ADMIN_ROLE)
        returns (uint256 proposalId)
    {
        if (bytes(description).length == 0) revert EmptyDescription();
        if (durationSeconds == 0 || durationSeconds > 365 days) revert InvalidDuration();

        uint256 deadline = block.timestamp + durationSeconds;
        proposalId = _proposals.length;
        _proposals.push(
            Proposal({description: description, yesVotes: 0, noVotes: 0, deadline: deadline, creator: msg.sender})
        );
        emit ProposalCreated(proposalId, description, deadline, msg.sender);
    }

    /// @notice Cast a vote. `support = true` is Yes, `false` is No.
    function vote(uint256 proposalId, bool support) external {
        // Checks
        if (proposalId >= _proposals.length) revert ProposalNotFound(proposalId);
        if (!isEligible[msg.sender]) revert NotEligible(msg.sender);
        Proposal storage p = _proposals[proposalId];
        if (block.timestamp >= p.deadline) revert VotingClosed(proposalId);
        if (hasVoted[proposalId][msg.sender]) revert AlreadyVoted(proposalId, msg.sender);

        // Effects (no external calls are made, so there is nothing to re-enter)
        hasVoted[proposalId][msg.sender] = true;
        if (support) {
            p.yesVotes += 1;
        } else {
            p.noVotes += 1;
        }
        emit VoteCast(proposalId, msg.sender, support);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function proposalCount() external view returns (uint256) {
        return _proposals.length;
    }

    function getProposal(uint256 proposalId) external view returns (Proposal memory) {
        if (proposalId >= _proposals.length) revert ProposalNotFound(proposalId);
        return _proposals[proposalId];
    }

    /// @notice Current totals for a proposal (live while open, final once closed).
    function getResults(uint256 proposalId) external view returns (uint256 yesVotes, uint256 noVotes, bool open) {
        if (proposalId >= _proposals.length) revert ProposalNotFound(proposalId);
        Proposal storage p = _proposals[proposalId];
        return (p.yesVotes, p.noVotes, block.timestamp < p.deadline);
    }

    function isOpen(uint256 proposalId) external view returns (bool) {
        if (proposalId >= _proposals.length) revert ProposalNotFound(proposalId);
        return block.timestamp < _proposals[proposalId].deadline;
    }

    function isAdmin(address account) external view returns (bool) {
        return hasRole(ADMIN_ROLE, account);
    }
}
