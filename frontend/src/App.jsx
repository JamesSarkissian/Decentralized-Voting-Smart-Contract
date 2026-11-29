import { useCallback, useEffect, useState } from "react";
import { BrowserProvider, Contract, isAddress } from "ethers";
import contractInfo from "./contract.json";

const NETWORK_NAMES = { 31337: "Hardhat (localhost)", 11155111: "Sepolia testnet" };

// Plain-English messages for the contract's custom errors.
const ERROR_TEXT = {
  NotEligible: "Your wallet is not registered to vote. Ask an admin to register it.",
  AlreadyVoted: "You have already voted on this proposal.",
  VotingClosed: "Voting on this proposal has closed.",
  ProposalNotFound: "That proposal does not exist.",
  AlreadyRegistered: "That wallet is already registered.",
  NotRegistered: "That wallet is not registered.",
  ZeroAddress: "That is not a valid wallet address.",
  EmptyDescription: "Please type a proposal description.",
  InvalidDuration: "Duration must be more than 0 and at most 365 days.",
  BatchTooLarge: "Register at most 200 wallets at a time.",
  AccessControlUnauthorizedAccount: "Only admins can do that.",
};

function friendlyError(err) {
  if (err?.code === "ACTION_REJECTED") return "You cancelled the transaction in your wallet.";
  const name = err?.revert?.name;
  if (name && ERROR_TEXT[name]) return ERROR_TEXT[name];
  return err?.shortMessage || err?.message || "Something went wrong.";
}

function short(addr) {
  return addr ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : "";
}

function timeLeft(deadline) {
  const secs = Number(deadline) - Math.floor(Date.now() / 1000);
  if (secs <= 0) return "Closed";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  return `${Math.max(m, 1)}m left`;
}

export default function App() {
  const [account, setAccount] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [contract, setContract] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isVoter, setIsVoter] = useState(false);
  const [proposals, setProposals] = useState([]);
  const [status, setStatus] = useState(null); // { type: "info" | "ok" | "error", text }
  const [busy, setBusy] = useState(false);

  const hasWallet = typeof window !== "undefined" && window.ethereum;
  const deployed = Boolean(contractInfo.address);
  const wrongNetwork = chainId !== null && chainId !== contractInfo.chainId;

  // Load proposals and the connected wallet's role from the contract.
  const refresh = useCallback(async () => {
    if (!contract || !account) return;
    try {
      const [admin, voter, count] = await Promise.all([
        contract.isAdmin(account),
        contract.isEligible(account),
        contract.proposalCount(),
      ]);
      setIsAdmin(admin);
      setIsVoter(voter);
      const list = await Promise.all(
        Array.from({ length: Number(count) }, async (_, id) => {
          const [p, voted] = await Promise.all([contract.getProposal(id), contract.hasVoted(id, account)]);
          return {
            id,
            description: p.description,
            yes: Number(p.yesVotes),
            no: Number(p.noVotes),
            deadline: Number(p.deadline),
            voted,
          };
        })
      );
      setProposals(list.reverse()); // newest first
    } catch (err) {
      setStatus({ type: "error", text: friendlyError(err) });
    }
  }, [contract, account]);

  async function connect() {
    try {
      const provider = new BrowserProvider(window.ethereum);
      const [addr] = await provider.send("eth_requestAccounts", []);
      const net = await provider.getNetwork();
      setAccount(addr);
      setChainId(Number(net.chainId));
      if (deployed && Number(net.chainId) === contractInfo.chainId) {
        const signer = await provider.getSigner();
        setContract(new Contract(contractInfo.address, contractInfo.abi, signer));
      } else {
        setContract(null);
      }
    } catch (err) {
      setStatus({ type: "error", text: friendlyError(err) });
    }
  }

  async function switchNetwork() {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x" + contractInfo.chainId.toString(16) }],
      });
    } catch (err) {
      setStatus({ type: "error", text: `Please switch to ${NETWORK_NAMES[contractInfo.chainId]} in your wallet.` });
    }
  }

  // Re-connect when the user switches account or network in their wallet.
  useEffect(() => {
    if (!hasWallet) return;
    const reconnect = () => connect();
    window.ethereum.on?.("accountsChanged", reconnect);
    window.ethereum.on?.("chainChanged", reconnect);
    return () => {
      window.ethereum.removeListener?.("accountsChanged", reconnect);
      window.ethereum.removeListener?.("chainChanged", reconnect);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh on connect, on every contract event, and every 15s (so countdowns update).
  useEffect(() => {
    if (!contract) return;
    refresh();
    const onEvent = () => refresh();
    contract.on("VoteCast", onEvent);
    contract.on("ProposalCreated", onEvent);
    contract.on("VoterRegistered", onEvent);
    contract.on("VoterRemoved", onEvent);
    const timer = setInterval(refresh, 15000);
    return () => {
      contract.removeAllListeners();
      clearInterval(timer);
    };
  }, [contract, refresh]);

  // Send a transaction, show progress, then refresh.
  async function send(label, fn) {
    setBusy(true);
    setStatus({ type: "info", text: `${label}: confirm in your wallet…` });
    try {
      const tx = await fn();
      setStatus({ type: "info", text: `${label}: waiting for the transaction to be mined…` });
      await tx.wait();
      setStatus({ type: "ok", text: `${label}: done!` });
      await refresh();
      return true;
    } catch (err) {
      setStatus({ type: "error", text: friendlyError(err) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header>
        <div>
          <h1>🗳️ Decentralized Voting</h1>
          <p className="muted">Every vote is recorded on the Ethereum blockchain and counted automatically.</p>
        </div>
        {account ? (
          <div className="wallet">
            <span className="addr">{short(account)}</span>
            {isAdmin && <span className="badge admin">Admin</span>}
            {contract && (
              <span className={`badge ${isVoter ? "ok" : "warn"}`}>{isVoter ? "Registered voter" : "Not registered"}</span>
            )}
          </div>
        ) : (
          hasWallet && <button onClick={connect}>Connect wallet</button>
        )}
      </header>

      {status && (
        <div className={`status ${status.type}`} onClick={() => setStatus(null)} title="Click to dismiss">
          {status.text}
        </div>
      )}

      {!hasWallet && (
        <Notice>
          No wallet found. Install <a href="https://metamask.io/download/">MetaMask</a>, then reload this page.
        </Notice>
      )}
      {hasWallet && !deployed && (
        <Notice>
          The contract is not deployed yet. Run <code>npm run deploy:local</code> (or <code>deploy:sepolia</code>) from
          the project folder, then reload.
        </Notice>
      )}
      {hasWallet && deployed && !account && <Notice>Connect your wallet to see proposals and vote.</Notice>}
      {account && deployed && wrongNetwork && (
        <Notice>
          Your wallet is on the wrong network. This app uses <b>{NETWORK_NAMES[contractInfo.chainId]}</b>.{" "}
          <button onClick={switchNetwork}>Switch network</button>
        </Notice>
      )}

      {contract && isAdmin && <AdminPanel contract={contract} busy={busy} send={send} />}

      {contract && (
        <section>
          <h2>Proposals</h2>
          {proposals.length === 0 && <p className="muted">No proposals yet.</p>}
          {proposals.map((p) => (
            <ProposalCard
              key={p.id}
              p={p}
              isVoter={isVoter}
              busy={busy}
              onVote={(support) =>
                send(`Voting ${support ? "Yes" : "No"}`, () => contract.vote(p.id, support))
              }
            />
          ))}
        </section>
      )}

      <footer className="muted">
        {deployed && (
          <>
            Contract {short(contractInfo.address)} on {NETWORK_NAMES[contractInfo.chainId] || `chain ${contractInfo.chainId}`}
          </>
        )}
      </footer>
    </div>
  );
}

function Notice({ children }) {
  return <div className="card notice">{children}</div>;
}

function ProposalCard({ p, isVoter, busy, onVote }) {
  const total = p.yes + p.no;
  const yesPct = total ? Math.round((p.yes / total) * 100) : 0;
  const open = p.deadline > Date.now() / 1000;

  let reason = null;
  if (!open) reason = "Voting has closed.";
  else if (p.voted) reason = "✓ You voted on this proposal.";
  else if (!isVoter) reason = "Only registered voters can vote.";

  return (
    <div className="card">
      <div className="row">
        <h3>
          #{p.id} {p.description}
        </h3>
        <span className={`badge ${open ? "ok" : "closed"}`}>{open ? timeLeft(p.deadline) : "Closed"}</span>
      </div>

      <div className="bar" aria-label={`${p.yes} yes, ${p.no} no`}>
        <div className="yes" style={{ width: `${total ? yesPct : 0}%` }} />
        <div className="no" style={{ width: `${total ? 100 - yesPct : 0}%` }} />
      </div>
      <div className="row muted">
        <span>
          👍 Yes: <b>{p.yes}</b>
        </span>
        <span>{total} vote{total === 1 ? "" : "s"}</span>
        <span>
          No: <b>{p.no}</b> 👎
        </span>
      </div>

      {!open && total > 0 && (
        <p className="result">
          Result: <b>{p.yes > p.no ? "Passed" : p.yes < p.no ? "Rejected" : "Tie"}</b>
        </p>
      )}

      {reason ? (
        <p className="muted">{reason}</p>
      ) : (
        <div className="row buttons">
          <button className="yes-btn" disabled={busy} onClick={() => onVote(true)}>
            Vote Yes
          </button>
          <button className="no-btn" disabled={busy} onClick={() => onVote(false)}>
            Vote No
          </button>
        </div>
      )}
    </div>
  );
}

function AdminPanel({ contract, busy, send }) {
  const [voters, setVoters] = useState("");
  const [description, setDescription] = useState("");
  const [days, setDays] = useState("3");
  const [error, setError] = useState(null);

  async function register(e) {
    e.preventDefault();
    const list = voters
      .split(/[\s,]+/)
      .map((a) => a.trim())
      .filter(Boolean);
    const bad = list.filter((a) => !isAddress(a));
    if (list.length === 0) return setError("Paste at least one wallet address.");
    if (bad.length) return setError(`Not a valid address: ${bad[0]}`);
    setError(null);
    const ok = await send(
      `Registering ${list.length} voter${list.length > 1 ? "s" : ""}`,
      () => (list.length === 1 ? contract.registerVoter(list[0]) : contract.registerVoters(list))
    );
    if (ok) setVoters("");
  }

  async function create(e) {
    e.preventDefault();
    const seconds = Math.round(Number(days) * 86400);
    if (!description.trim()) return setError("Type a proposal description.");
    if (!(seconds >= 60)) return setError("Duration must be at least 1 minute.");
    setError(null);
    const ok = await send("Creating proposal", () => contract.createProposal(description.trim(), seconds));
    if (ok) setDescription("");
  }

  return (
    <section className="card admin-panel">
      <h2>Admin panel</h2>
      {error && <p className="status error">{error}</p>}
      <form onSubmit={register}>
        <label>
          Register voters
          <textarea
            rows={2}
            placeholder="0xabc..., 0xdef... (one or more wallet addresses)"
            value={voters}
            onChange={(e) => setVoters(e.target.value)}
          />
        </label>
        <button disabled={busy}>Register</button>
      </form>
      <form onSubmit={create}>
        <label>
          New proposal
          <input
            placeholder="e.g. Should we extend library hours?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label className="small">
          Open for (days)
          <input type="number" min="0.001" step="any" value={days} onChange={(e) => setDays(e.target.value)} />
        </label>
        <button disabled={busy}>Create proposal</button>
      </form>
    </section>
  );
}
