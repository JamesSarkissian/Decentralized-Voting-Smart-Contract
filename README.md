# Decentralized Voting Smart Contract

James Sarkissian, Andy Maniscalco, Ivan Ivanov (Technical Track)

Live site: https://decentralized-voting-smart-contract.vercel.app
Contract (Sepolia): [0x66330dB1a0D37Da97ccaf2b7712fA53f5CDbFeCe](https://sepolia.etherscan.io/address/0x66330dB1a0D37Da97ccaf2b7712fA53f5CDbFeCe)

## What it is

A voting app on Ethereum. Admins register which wallets are allowed to vote and create yes/no proposals with a deadline. Each registered wallet gets one vote per proposal, the votes are stored on-chain, and the totals update automatically with every vote, so anyone can check the results.

## Setup

You need Node.js and MetaMask.

```bash
npm install
cd frontend && npm install && cd ..
npm test
```

**Run locally:**

```bash
npm run node            # terminal 1, local blockchain
npm run deploy:local    # terminal 2
npm run seed:local      # adds 5 test voters and 2 proposals
cd frontend && npm run dev
```

Then add a network in MetaMask (RPC `http://127.0.0.1:8545`, chain ID `31337`) and import Account #0 from terminal 1. That account is the admin.

**Deploy to Sepolia:** copy `.env.example` to `.env`, fill in your Alchemy URL, a test wallet private key (with some Sepolia ETH), and optionally an Etherscan key. Then:

```bash
npm run deploy:sepolia
npx hardhat verify --network sepolia <address> --constructor-args scripts/verify-args.js
```

The deploy script saves the address to `frontend/src/contract.json`, so the frontend picks it up automatically.

## Usage

Open the site, connect MetaMask on Sepolia, and you'll see whether you're an admin or a registered voter.

- Admins get a panel to register voter addresses and create proposals.
- Registered voters can click Vote Yes or Vote No on any open proposal.
- Everyone can see the live tallies, and closed proposals show whether they passed.

Voting costs a small amount of Sepolia ETH for gas, which you can get free from a faucet.

## Architecture

- `contracts/Voting.sol`: the Solidity contract. It uses OpenZeppelin `AccessControl` for admin roles, a mapping of eligible voters, an array of proposals (description, yes/no counts, deadline), and a `hasVoted` mapping to block repeat votes. It emits events for each registration, proposal, and vote.
- `test/`: 30 Hardhat tests with 100% coverage (output in `docs/test-output.txt`).
- `scripts/`: deploy and seed scripts.
- `frontend/`: React + ethers.js. It talks to the contract through MetaMask and is hosted on Vercel.

The flow is: frontend → MetaMask signs the transaction → contract on Sepolia → events/reads back to the frontend.

## Security considerations

- **Access control:** only admins can register voters or create proposals. Only the deployer can add or remove admins.
- **Double voting:** `hasVoted` is checked and set before the tally changes, so a second vote from the same wallet reverts.
- **One person, many wallets:** the contract can't tell two wallets apart, so we use a whitelist. Admins only register a wallet after confirming who it belongs to.
- **Admin trust:** the admins have a lot of power. In a real deployment the admin role should be a multisig wallet instead of one person's key.
- **Privacy:** votes are public on-chain. A commit-reveal or zero-knowledge scheme would be needed for secret ballots.
- **Other:** Solidity 0.8 prevents overflow, `vote()` makes no external calls (so no reentrancy), batch registration is capped at 200 addresses to avoid gas issues, and private keys stay in `.env`, which is git-ignored.
