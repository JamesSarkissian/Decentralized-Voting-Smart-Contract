const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const ONE_DAY = 24 * 60 * 60;

describe("Voting", function () {
  async function deployFixture() {
    const [deployer, admin2, alice, bob, carol, outsider] = await ethers.getSigners();
    const Voting = await ethers.getContractFactory("Voting");
    const voting = await Voting.deploy([admin2.address]);
    await voting.waitForDeployment();
    const ADMIN_ROLE = await voting.ADMIN_ROLE();
    return { voting, ADMIN_ROLE, deployer, admin2, alice, bob, carol, outsider };
  }

  async function withProposalFixture() {
    const ctx = await deployFixture();
    const { voting, alice, bob, carol } = ctx;
    await voting.registerVoters([alice.address, bob.address, carol.address]);
    await voting.createProposal("Extend library hours", ONE_DAY);
    return ctx;
  }

  describe("Deployment and roles", function () {
    it("makes the deployer and the extra admins admins", async function () {
      const { voting, deployer, admin2, alice } = await loadFixture(deployFixture);
      expect(await voting.isAdmin(deployer.address)).to.equal(true);
      expect(await voting.isAdmin(admin2.address)).to.equal(true);
      expect(await voting.isAdmin(alice.address)).to.equal(false);
    });

    it("rejects the zero address as an extra admin", async function () {
      const Voting = await ethers.getContractFactory("Voting");
      await expect(Voting.deploy([ethers.ZeroAddress])).to.be.revertedWithCustomError(Voting, "ZeroAddress");
    });

    it("lets the default admin grant ADMIN_ROLE to another wallet", async function () {
      const { voting, ADMIN_ROLE, alice } = await loadFixture(deployFixture);
      await voting.grantRole(ADMIN_ROLE, alice.address);
      expect(await voting.isAdmin(alice.address)).to.equal(true);
    });

    it("does not let a non-admin grant roles", async function () {
      const { voting, ADMIN_ROLE, outsider, alice } = await loadFixture(deployFixture);
      await expect(voting.connect(outsider).grantRole(ADMIN_ROLE, alice.address)).to.be.revertedWithCustomError(
        voting,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  describe("Voter registration", function () {
    it("registers a voter and emits VoterRegistered", async function () {
      const { voting, deployer, alice } = await loadFixture(deployFixture);
      await expect(voting.registerVoter(alice.address))
        .to.emit(voting, "VoterRegistered")
        .withArgs(alice.address, deployer.address);
      expect(await voting.isEligible(alice.address)).to.equal(true);
      expect(await voting.voterCount()).to.equal(1n);
    });

    it("lets a second admin register voters", async function () {
      const { voting, admin2, alice } = await loadFixture(deployFixture);
      await voting.connect(admin2).registerVoter(alice.address);
      expect(await voting.isEligible(alice.address)).to.equal(true);
    });

    it("registers voters in a batch", async function () {
      const { voting, alice, bob, carol } = await loadFixture(deployFixture);
      await voting.registerVoters([alice.address, bob.address, carol.address]);
      expect(await voting.voterCount()).to.equal(3n);
    });

    it("rejects batches larger than MAX_BATCH", async function () {
      const { voting } = await loadFixture(deployFixture);
      const many = Array.from({ length: 201 }, () => ethers.Wallet.createRandom().address);
      await expect(voting.registerVoters(many)).to.be.revertedWithCustomError(voting, "BatchTooLarge");
    });

    it("rejects non-admins registering voters", async function () {
      const { voting, outsider, alice } = await loadFixture(deployFixture);
      await expect(voting.connect(outsider).registerVoter(alice.address)).to.be.revertedWithCustomError(
        voting,
        "AccessControlUnauthorizedAccount"
      );
      await expect(voting.connect(outsider).registerVoters([alice.address])).to.be.revertedWithCustomError(
        voting,
        "AccessControlUnauthorizedAccount"
      );
    });

    it("rejects registering the same voter twice", async function () {
      const { voting, alice } = await loadFixture(deployFixture);
      await voting.registerVoter(alice.address);
      await expect(voting.registerVoter(alice.address))
        .to.be.revertedWithCustomError(voting, "AlreadyRegistered")
        .withArgs(alice.address);
    });

    it("rejects the zero address", async function () {
      const { voting } = await loadFixture(deployFixture);
      await expect(voting.registerVoter(ethers.ZeroAddress)).to.be.revertedWithCustomError(voting, "ZeroAddress");
    });

    it("removes a voter, who then cannot vote", async function () {
      const { voting, deployer, alice } = await loadFixture(withProposalFixture);
      await expect(voting.removeVoter(alice.address))
        .to.emit(voting, "VoterRemoved")
        .withArgs(alice.address, deployer.address);
      expect(await voting.voterCount()).to.equal(2n);
      await expect(voting.connect(alice).vote(0, true)).to.be.revertedWithCustomError(voting, "NotEligible");
    });

    it("rejects removing someone who is not registered", async function () {
      const { voting, outsider } = await loadFixture(deployFixture);
      await expect(voting.removeVoter(outsider.address)).to.be.revertedWithCustomError(voting, "NotRegistered");
    });

    it("rejects non-admins removing voters", async function () {
      const { voting, alice, bob } = await loadFixture(withProposalFixture);
      await expect(voting.connect(alice).removeVoter(bob.address)).to.be.revertedWithCustomError(
        voting,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  describe("Proposals", function () {
    it("creates a proposal with the right deadline and emits ProposalCreated", async function () {
      const { voting, deployer } = await loadFixture(deployFixture);
      const tx = await voting.createProposal("Adopt a new logo", ONE_DAY);
      const block = await ethers.provider.getBlock(tx.blockNumber);
      const expectedDeadline = BigInt(block.timestamp + ONE_DAY);

      await expect(tx)
        .to.emit(voting, "ProposalCreated")
        .withArgs(0, "Adopt a new logo", expectedDeadline, deployer.address);

      const p = await voting.getProposal(0);
      expect(p.description).to.equal("Adopt a new logo");
      expect(p.deadline).to.equal(expectedDeadline);
      expect(p.yesVotes).to.equal(0n);
      expect(p.noVotes).to.equal(0n);
      expect(await voting.proposalCount()).to.equal(1n);
      expect(await voting.isOpen(0)).to.equal(true);
    });

    it("gives proposals increasing ids", async function () {
      const { voting } = await loadFixture(deployFixture);
      await voting.createProposal("A", ONE_DAY);
      await voting.createProposal("B", ONE_DAY);
      expect((await voting.getProposal(1)).description).to.equal("B");
      expect(await voting.proposalCount()).to.equal(2n);
    });

    it("rejects non-admins creating proposals", async function () {
      const { voting, alice } = await loadFixture(withProposalFixture);
      await expect(voting.connect(alice).createProposal("Hack", ONE_DAY)).to.be.revertedWithCustomError(
        voting,
        "AccessControlUnauthorizedAccount"
      );
    });

    it("rejects an empty description", async function () {
      const { voting } = await loadFixture(deployFixture);
      await expect(voting.createProposal("", ONE_DAY)).to.be.revertedWithCustomError(voting, "EmptyDescription");
    });

    it("rejects a zero or too-long duration", async function () {
      const { voting } = await loadFixture(deployFixture);
      await expect(voting.createProposal("X", 0)).to.be.revertedWithCustomError(voting, "InvalidDuration");
      await expect(voting.createProposal("X", 366 * ONE_DAY)).to.be.revertedWithCustomError(
        voting,
        "InvalidDuration"
      );
    });

    it("reverts reads of a proposal that does not exist", async function () {
      const { voting } = await loadFixture(deployFixture);
      await expect(voting.getProposal(5)).to.be.revertedWithCustomError(voting, "ProposalNotFound").withArgs(5);
      await expect(voting.getResults(5)).to.be.revertedWithCustomError(voting, "ProposalNotFound");
      await expect(voting.isOpen(5)).to.be.revertedWithCustomError(voting, "ProposalNotFound");
    });
  });

  describe("Voting", function () {
    it("lets a registered voter vote and emits VoteCast", async function () {
      const { voting, alice } = await loadFixture(withProposalFixture);
      await expect(voting.connect(alice).vote(0, true)).to.emit(voting, "VoteCast").withArgs(0, alice.address, true);
      expect(await voting.hasVoted(0, alice.address)).to.equal(true);
    });

    it("counts yes and no votes automatically", async function () {
      const { voting, alice, bob, carol } = await loadFixture(withProposalFixture);
      await voting.connect(alice).vote(0, true);
      await voting.connect(bob).vote(0, true);
      await voting.connect(carol).vote(0, false);
      const [yes, no, open] = await voting.getResults(0);
      expect(yes).to.equal(2n);
      expect(no).to.equal(1n);
      expect(open).to.equal(true);
    });

    it("rejects unregistered voters", async function () {
      const { voting, outsider } = await loadFixture(withProposalFixture);
      await expect(voting.connect(outsider).vote(0, true))
        .to.be.revertedWithCustomError(voting, "NotEligible")
        .withArgs(outsider.address);
    });

    it("rejects admins who are not registered voters", async function () {
      const { voting } = await loadFixture(withProposalFixture);
      await expect(voting.vote(0, true)).to.be.revertedWithCustomError(voting, "NotEligible");
    });

    it("rejects a second vote from the same wallet", async function () {
      const { voting, alice } = await loadFixture(withProposalFixture);
      await voting.connect(alice).vote(0, true);
      await expect(voting.connect(alice).vote(0, false))
        .to.be.revertedWithCustomError(voting, "AlreadyVoted")
        .withArgs(0, alice.address);
      const [yes, no] = await voting.getResults(0);
      expect(yes).to.equal(1n);
      expect(no).to.equal(0n);
    });

    it("lets the same wallet vote on different proposals", async function () {
      const { voting, alice } = await loadFixture(withProposalFixture);
      await voting.createProposal("Second", ONE_DAY);
      await voting.connect(alice).vote(0, true);
      await voting.connect(alice).vote(1, false);
      expect(await voting.hasVoted(1, alice.address)).to.equal(true);
    });

    it("rejects votes on a proposal that does not exist", async function () {
      const { voting, alice } = await loadFixture(withProposalFixture);
      await expect(voting.connect(alice).vote(99, true)).to.be.revertedWithCustomError(voting, "ProposalNotFound");
    });

    it("rejects votes at or after the deadline, and keeps the final result readable", async function () {
      const { voting, alice, bob } = await loadFixture(withProposalFixture);
      await voting.connect(alice).vote(0, false);
      const { deadline } = await voting.getProposal(0);
      await time.increaseTo(deadline);

      await expect(voting.connect(bob).vote(0, true)).to.be.revertedWithCustomError(voting, "VotingClosed").withArgs(0);
      expect(await voting.isOpen(0)).to.equal(false);
      const [yes, no, open] = await voting.getResults(0);
      expect([yes, no, open]).to.deep.equal([0n, 1n, false]);
    });

    it("still accepts a vote one second before the deadline", async function () {
      const { voting, alice } = await loadFixture(withProposalFixture);
      const { deadline } = await voting.getProposal(0);
      await time.setNextBlockTimestamp(deadline - 1n);
      await expect(voting.connect(alice).vote(0, true)).to.emit(voting, "VoteCast");
    });

    it("keeps a removed voter's earlier vote in the tally", async function () {
      const { voting, alice } = await loadFixture(withProposalFixture);
      await voting.connect(alice).vote(0, true);
      await voting.removeVoter(alice.address);
      const [yes] = await voting.getResults(0);
      expect(yes).to.equal(1n);
    });
  });
});
