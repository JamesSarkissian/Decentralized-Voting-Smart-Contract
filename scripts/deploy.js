// Deploys Voting and writes the address + ABI to frontend/src/contract.json
// Usage: npm run deploy:local   or   npm run deploy:sepolia
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const extraAdmins = (process.env.EXTRA_ADMINS || "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);

  console.log(`Network:     ${hre.network.name}`);
  console.log(`Deployer:    ${deployer.address}`);
  if (extraAdmins.length) console.log(`Extra admins: ${extraAdmins.join(", ")}`);

  const Voting = await hre.ethers.getContractFactory("Voting");
  const voting = await Voting.deploy(extraAdmins);
  await voting.waitForDeployment();
  const address = await voting.getAddress();
  console.log(`Voting deployed to: ${address}`);

  const { chainId } = await hre.ethers.provider.getNetwork();
  const artifact = await hre.artifacts.readArtifact("Voting");
  const out = path.join(__dirname, "..", "frontend", "src", "contract.json");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ address, chainId: Number(chainId), abi: artifact.abi }, null, 2));
  console.log(`Wrote ${path.relative(process.cwd(), out)}`);

  if (hre.network.name === "sepolia") {
    console.log("\nTo verify on Etherscan (wait ~1 minute first):");
    console.log(`npx hardhat verify --network sepolia ${address} '[${extraAdmins.map((a) => `"${a}"`).join(",")}]'`);
    console.log("If the array argument gives trouble, use: --constructor-args scripts/verify-args.js");
    fs.writeFileSync(
      path.join(__dirname, "verify-args.js"),
      `module.exports = [${JSON.stringify(extraAdmins)}];\n`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
