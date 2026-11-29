// Local demo data: registers the first 5 Hardhat accounts as voters and creates two proposals.
// Run after `npm run deploy:local`:  npm run seed:local
const hre = require("hardhat");
const { address } = require("../frontend/src/contract.json");

async function main() {
  const signers = await hre.ethers.getSigners();
  const voting = await hre.ethers.getContractAt("Voting", address);

  const voters = signers.slice(0, 5).map((s) => s.address);
  await (await voting.registerVoters(voters)).wait();
  console.log("Registered voters:\n  " + voters.join("\n  "));

  await (await voting.createProposal("Should the club meet weekly instead of biweekly?", 3 * 24 * 3600)).wait();
  await (await voting.createProposal("Use the budget surplus for a hackathon?", 7 * 24 * 3600)).wait();
  console.log("Created 2 proposals.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
