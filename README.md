# Decentralized Voting Smart Contract

**Team:** James Sarkissian, Andy Maniscalco, Ivan Ivanov · **Track:** Technical

A decentralized voting system on Ethereum. Admins register eligible wallets and create yes/no proposals with a deadline. Each registered wallet can vote once per proposal, every vote is recorded on-chain, and totals update automatically with each vote. Anyone can read the results.

The project has three parts, matching the team split:

| Part | Folder | What it does |
|---|---|---|
| Smart contract | `contracts/Voting.sol` | Voter whitelist, proposals, voting, automatic counting, events |
| Testing & deployment | `test/`, `scripts/` | 30 Hardhat tests (100% coverage), deploy + demo-seed scripts, Sepolia config |
| Frontend | `frontend/` | React + ethers.js page: connect MetaMask, see proposals and live tallies, vote, admin panel |

![Voter view](docs/screenshots/3-voter-after-vote.png)

---

## Quick start (local, about 5 minutes)

**Requirements:** Node.js 18+ and the [MetaMask](https://metamask.io/download/) browser extension.

```bash
# 1. Install
npm install
cd frontend && npm install && cd ..

# 2. Run the tests
npm test

# 3. Start a local blockchain (leave this terminal open)
npm run node

# 4. In a second terminal: deploy, then add demo voters and proposals
npm run deploy:local
npm run seed:local

# 5. Start the website
cd frontend && npm run dev
```

Open http://localhost:5173.

**Connect MetaMask to the local chain:**
1. In MetaMask, add a network: RPC URL `http://127.0.0.1:8545`, Chain ID `31337`, currency `ETH`.
2. Import a test account using a private key printed by `npm run node`. Account #0 is the admin. Accounts #0 to #4 are registered voters after `seed:local`.
3. These keys are public test keys. **Never send real funds to them.**

> If you restart `npm run node`, run `deploy:local` and `seed:local` again. In MetaMask, use *Settings → Advanced → Clear activity tab data* so it forgets the old chain's nonces.

---

## Usage

### In the website
- **Connect wallet**: your address shows with a badge: *Admin*, *Registered voter* or *Not registered*.
- **Proposals**: each card shows the question, time left, a yes/no bar and the totals. Registered voters see **Vote Yes** and **Vote No**. After voting, or once the deadline passes, the buttons are replaced by a short explanation. Closed proposals show *Passed*, *Rejected* or *Tie*.
- **Admin panel** (admins only): paste one or more wallet addresses to register voters, or type a question and a number of days to create a proposal.
- Errors from the contract are shown in plain English (for example "You have already voted on this proposal.").

### Contract functions

| Function | Who | Description |
|---|---|---|
| `registerVoter(address)` | Admin | Whitelist one wallet |
| `registerVoters(address[])` | Admin | Whitelist up to 200 wallets at once |
| `removeVoter(address)` | Admin | Remove a wallet (votes it already cast still count) |
| `createProposal(string, uint256 durationSeconds)` | Admin | New yes/no proposal, open from now for the given duration (max 365 days) |
| `vote(uint256 id, bool support)` | Registered voter | `true` = Yes, `false` = No. Once per proposal, before the deadline |
| `getResults(uint256 id)` | Anyone | `(yesVotes, noVotes, open)` |
| `getProposal(uint256 id)` | Anyone | Full proposal struct |
| `proposalCount()`, `isOpen(id)`, `isEligible(addr)`, `hasVoted(id, addr)`, `isAdmin(addr)`, `voterCount()` | Anyone | Read helpers |
| `grantRole(ADMIN_ROLE, addr)` / `revokeRole(...)` | Deployer | Add or remove admins (OpenZeppelin AccessControl) |

You can also call these directly from the Hardhat console: `npx hardhat console --network localhost`.

---

## Deploying to Sepolia (testnet)

1. Get a free RPC URL from [Alchemy](https://www.alchemy.com/) or [Infura](https://www.infura.io/), and Sepolia test ETH from a faucet.
2. Create a **new MetaMask account used only for testing** and export its private key.
3. Copy the env file and fill it in:
   ```bash
   cp .env.example .env
   # SEPOLIA_RPC_URL=...  PRIVATE_KEY=...  ETHERSCAN_API_KEY=... (optional)
   # EXTRA_ADMINS=0xTeammate1,0xTeammate2   (optional: makes teammates admins too)
   ```
4. Deploy:
   ```bash
   npm run deploy:sepolia
   ```
   This writes the address and ABI to `frontend/src/contract.json`, so the website now talks to Sepolia. Commit that file so teammates get the deployed address.
5. Verify on Etherscan using the command the script prints, so anyone can read the source code:
   ```bash
   npx hardhat verify --network sepolia <ADDRESS> --constructor-args scripts/verify-args.js
   ```
6. Register voters and create proposals from the website's admin panel.

`.env` is in `.gitignore`. **Never commit a private key.**

---

## Evidence of functionality

- **Tests:** `npm test` runs 30 tests. `npm run coverage` gives 100% statement, branch, function and line coverage of `Voting.sol`. Full output: [`docs/test-output.txt`](docs/test-output.txt).
- **Screenshots** (local Hardhat chain, driven end to end through the website):

| | |
|---|---|
| ![Connect](docs/screenshots/1-connect.png) Before connecting | ![Admin](docs/screenshots/2-admin-view.png) Admin view with the admin panel |
| ![Voter](docs/screenshots/3-voter-after-vote.png) A voter after voting: tally 2 Yes / 1 No | ![Unregistered](docs/screenshots/4-unregistered.png) Unregistered wallet: cannot vote |

What the tests cover:
- Roles: deployer and extra admins are admins, only the deployer can grant roles, non-admins cannot register voters or create proposals.
- Registration: single and batch registration, batch size limit, duplicates, zero address, removal.
- Proposals: deadline maths, ids, empty description, invalid durations, missing proposals.
- Voting: eligible votes counted correctly, unregistered wallets rejected (including admins who are not registered), double votes rejected, votes at or after the deadline rejected, a vote one second before the deadline accepted, results still readable after closing, removed voters' earlier votes kept.

---

## Architecture

```
 ┌─────────────────────────┐   ethers.js    ┌──────────────┐   JSON-RPC   ┌──────────────────────────┐
 │  React frontend (Vite)  │ ─────────────▶ │   MetaMask   │ ───────────▶ │  Ethereum (Sepolia or    │
 │  - proposal list/tally  │ ◀───────────── │ (signs txs)  │              │  local Hardhat node)     │
 │  - vote buttons         │  events/reads  └──────────────┘              │                          │
 │  - admin panel          │                                              │   Voting.sol             │
 └─────────────────────────┘                                              │   ├─ AccessControl roles │
           ▲                                                              │   ├─ isEligible whitelist│
           │ address + ABI (frontend/src/contract.json)                   │   ├─ Proposal[]          │
           │                                                              │   ├─ hasVoted[id][addr]  │
 ┌─────────┴───────────────┐       deploy                                 │   └─ events              │
 │  Hardhat                │ ────────────────────────────────────────────▶│                          │
 │  tests, deploy, seed    │                                              └──────────────────────────┘
 └─────────────────────────┘
```

### Contract design (`contracts/Voting.sol`)
- **Roles (OpenZeppelin `AccessControl`).** The deployer gets `DEFAULT_ADMIN_ROLE` (can add or remove admins) and `ADMIN_ROLE`. Extra admin wallets, such as the three team members, can be passed to the constructor. `ADMIN_ROLE` is required to register voters and create proposals.
- **Voter registry.** `mapping(address => bool) isEligible`. Being an admin does **not** make you a voter; admins must register themselves if they want to vote.
- **Proposals.** `Proposal { description, yesVotes, noVotes, deadline, creator }` stored in an array, so ids are 0, 1, 2, …
- **Duplicate prevention.** `mapping(uint256 => mapping(address => bool)) hasVoted`, checked and set in `vote()`.
- **Automatic counting.** `vote()` increments `yesVotes` or `noVotes` in the same transaction, so results are always current and need no separate counting step.
- **Lifecycle.** A proposal is open from creation until `deadline`. After that `vote()` reverts and the final totals stay readable forever.
- **Events.** `VoterRegistered`, `VoterRemoved`, `ProposalCreated` and `VoteCast` give a public audit log. The frontend listens to them to refresh live.
- **Custom errors** (`NotEligible`, `AlreadyVoted`, `VotingClosed`, …) are cheaper than revert strings, and the frontend turns them into readable messages.

### Frontend design (`frontend/src/App.jsx`)
One page and three components (`App`, `ProposalCard`, `AdminPanel`). It reads the contract address and ABI from `contract.json`, which the deploy script writes, so there is no manual copy-pasting. Buttons are only shown when they would work, and the page explains why when they are not (not registered, already voted, closed, wrong network).

---

## Security considerations

1. **Access control.** Only `ADMIN_ROLE` can register voters and create proposals; only `DEFAULT_ADMIN_ROLE` can change who is an admin. Both are enforced by OpenZeppelin's audited `AccessControl` and covered by tests.
2. **One vote per wallet per proposal.** `hasVoted` is set before the tally changes. A second vote reverts with `AlreadyVoted`.
3. **Sybil resistance (one person, many wallets).** A blockchain cannot tell that two wallets belong to the same person. This design solves it with a **whitelist**: admins only register a wallet after checking identity off-chain (for example a student ID), so creating extra wallets gives no extra votes. Alternatives for a production system: soulbound (non-transferable) membership NFTs, or proof-of-personhood services.
4. **Admin trust.** Admins decide who can vote, which makes them a point of centralization. Mitigations: several admins (supported), all actions are public events, and in production the admin role should be held by a **multisig** (e.g. Safe, 2-of-3) or DAO instead of a single key.
5. **No re-entrancy surface.** `vote()` makes no external calls and holds no ETH. It follows checks-effects ordering anyway.
6. **Overflow.** Solidity 0.8+ reverts on overflow automatically.
7. **Gas / denial of service.** No unbounded loops over storage. Batch registration is capped at 200 addresses, and the frontend reads proposals one by one with view calls (free).
8. **Timestamps.** Deadlines use `block.timestamp`. Validators can shift it by a few seconds, which is irrelevant for voting periods measured in days. Durations are limited to 1 second to 365 days.
9. **Privacy.** On-chain votes are public: anyone can see which wallet voted how. For secret ballots, future work could use a commit-reveal scheme or zero-knowledge proofs (e.g. Semaphore/MACI).
10. **Key management.** Private keys live only in `.env`, which is git-ignored. `.env.example` documents the variables. Use a test-only wallet for deployment.
11. **Static analysis.** Recommended before a real deployment: `pip install slither-analyzer && slither .`

### Known limitations / future work
- Votes are public (see Privacy).
- Yes/No only; multiple-choice or ranked voting could be added.
- No quorum rule: a proposal with one vote can "pass". A minimum turnout could be added to `getResults`.
- Proposals cannot be cancelled or edited once created (by design, for transparency).

---

## Project structure

```
contracts/Voting.sol        Smart contract
test/Voting.test.js         Hardhat tests (Mocha/Chai)
scripts/deploy.js           Deploys and writes frontend/src/contract.json
scripts/seed.js             Local demo data (5 voters, 2 proposals)
hardhat.config.js           Compiler, localhost and Sepolia networks
.env.example                Template for secrets (copy to .env)
frontend/                   React + Vite + ethers.js website
docs/                       Test output and screenshots
```

## Tech stack
Solidity 0.8.24 · OpenZeppelin Contracts 5 · Hardhat 2 (ethers v6, Chai, solidity-coverage) · React 18 · Vite 6 · ethers.js 6 · MetaMask
