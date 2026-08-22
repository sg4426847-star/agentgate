# 🛡️ AgentGate

**A pay-per-call safety toolkit for autonomous AI coding agents — powered by x402 on Algorand.**

Built for the **x402 Global Challenge PreHack — Bengaluru Edition**
Theme: *Agentic Solutions: Powered by x402*

---

## 📖 Table of Contents

- [The Problem](#-the-problem)
- [The Solution](#-the-solution)
- [Why It's Different (USP)](#-why-its-different-usp)
- [Architecture](#-architecture)
- [Verified Transaction](#-verified-x402-transaction-on-algorand-testnet)
- [Tech Stack](#-tech-stack)
- [API Reference](#-api-reference)
- [Getting Started](#-getting-started)
- [Testing](#-testing)
- [Trust Score Formula](#-trust-score-formula)
- [Roadmap](#-roadmap)

---

## 🧩 The Problem

AI coding agents — Cursor, Claude Code, GitHub Copilot Agents, and similar tools — now write and deploy code **autonomously, often without human review**. This creates three real, growing risks:

| Risk | What Can Go Wrong |
|---|---|
| 🔑 **Secret Leakage** | An agent hardcodes an API key, password, or token directly into shipped code |
| 🐛 **Vulnerable Dependencies** | An agent installs an npm package with a known, unpatched security vulnerability |
| ⚖️ **License Violations** | An agent copies GPL/AGPL-licensed code into a project that can't legally include it |

There is currently **no standard, pay-as-you-go way** for an autonomous agent to check for these risks itself — without a human signing up for yet another SaaS subscription.

---

## 💡 The Solution

**AgentGate** exposes three safety-check tools as x402-gated API endpoints. Any AI agent calls a tool, pays a few cents instantly — no signup, no API key management — and gets back a structured safety report.

| Tool | Endpoint | Checks For | Price |
|---|---|---|---|
| 🔍 **Secret Scanner** | `POST /secret-scan` | AWS keys, API keys, passwords, private key blocks, JWT tokens, Slack tokens, GitHub tokens | **$0.01** |
| 🛡️ **Vulnerability Checker** | `POST /vuln-check` | Known CVEs in npm packages, via the live [OSV.dev](https://osv.dev) database | **$0.015** |
| 📜 **License Checker** | `POST /license-check` | Risky copyleft licenses (GPL, AGPL, LGPL, SSPL) in dependencies | **$0.01** |

---

## 🏆 Why It's Different (USP)

Most agent-facing APIs stop at "pay to use a tool." AgentGate adds a layer most don't: **a live, verifiable trust score**, built entirely from real, settled on-chain payments — not self-reported ratings, not fake reviews.

> Any agent can call `GET /reputation` — for free — before spending a single cent, to check whether a tool is actually reliable.

This turns raw payment history into a transparent reputation system, solving *both* problems facing the emerging agent economy: **payment friction** and **trust discovery**.

---

## 🏗️ Architecture

```
                         ┌─────────────────────────┐
                         │     AI Coding Agent      │
                         │   (Client / Requester)   │
                         └────────────┬─────────────┘
                                      │
                     1. POST /secret-scan (no payment)
                                      │
                                      ▼
                         ┌─────────────────────────┐
                         │     AgentGate Server      │
                         │   (Node.js + Express)    │
                         │                          │
                         │  ┌────────────────────┐  │
                         │  │ x402 Payment Gate  │  │◄──── 2. HTTP 402
                         │  │ (@x402/express)    │  │      Payment Required
                         │  └─────────┬──────────┘  │      + price + address
                         └────────────┼─────────────┘
                                      │
                     3. Agent signs & attaches payment
                          (X-PAYMENT header)
                                      │
                                      ▼
                         ┌─────────────────────────┐
                         │   GoPlausible Facilitator │
                         │   (verify + settle)      │
                         └────────────┬─────────────┘
                                      │
                        4. Settles on-chain
                                      ▼
                         ┌─────────────────────────┐
                         │   Algorand Blockchain    │
                         │       (Testnet)          │
                         └────────────┬─────────────┘
                                      │
                        5. Payment confirmed
                                      ▼
                         ┌─────────────────────────┐
                         │   Tool Handler Executes   │
                         │  secret-scan / vuln-check │
                         │      / license-check      │
                         └────────────┬─────────────┘
                                      │
                    6. Result + Trust Score Update
                                      ▼
                         ┌─────────────────────────┐
                         │  usageTracker.js          │
                         │  (data/usage.json)        │
                         │  → GET /reputation        │
                         └─────────────────────────┘
                                      │
                    7. JSON response returned to agent
```

**In short:** every safety check is gated by a real Algorand payment, and every real payment feeds a transparent, agent-readable trust score.

---

## ✅ Verified x402 Transaction on Algorand Testnet

A real, settled transaction from this project — independently verifiable:

🔗 **[View on Lora Testnet Explorer](https://lora.algokit.io/testnet/transaction/KBWIMM762UQODT7E64HYDFKCMXLUYME6F4WARTLIWYWUPYKPBFWA)**

| Field | Value |
|---|---|
| Type | Asset Transfer |
| Asset | USDC (ID `10458941`, Algorand Testnet) |
| Amount | 0.01 USDC |
| Note | `x402-payment-v2-...` (x402 protocol signature) |
| Status | ✅ Confirmed on-chain |

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Payment Protocol | **x402** (HTTP-native "Payment Required" flow) |
| Blockchain | **Algorand** (Testnet) |
| Payment Settlement | **GoPlausible Facilitator** |
| Payment Asset | **USDC** (Algorand Standard Asset) |
| Backend Runtime | **Node.js** (ES Modules) |
| Web Framework | **Express** |
| x402 SDK | `@x402/express`, `@x402/core`, `@x402/avm`, `@x402/fetch` |
| Vulnerability Data | **OSV.dev** (Google's free, public CVE database) |
| Wallets | Pera Wallet (receiver) + programmatically generated Algorand account (agent) |

---

## 📡 API Reference

| Endpoint | Method | Payment | Description |
|---|---|---|---|
| `/` | GET | Free | Service metadata and tool catalog |
| `/health` | GET | Free | Health check |
| `/reputation` | GET | Free | Live trust scores for every tool |
| `/secret-scan` | POST | $0.01 | Scan code for leaked secrets |
| `/vuln-check` | POST | $0.015 | Check npm packages for known CVEs |
| `/license-check` | POST | $0.01 | Flag risky copyleft licenses |

### Example Request

```bash
curl -i -X POST http://localhost:4021/secret-scan \
  -H "Content-Type: application/json" \
  -d '{"code": "const apiKey = \"AKIAIOSFODNN7EXAMPLE\";"}'
```

**Unpaid response:**
```json
{
  "error": "Payment Required",
  "x402Version": 1,
  "accepts": [{ "network": "algorand:...", "amount": "0.01", "payTo": "..." }]
}
```

**After payment settles:**
```json
{
  "tool": "secretScan",
  "result": {
    "safe": false,
    "findingsCount": 1,
    "findings": [{ "type": "AWS Access Key", "count": 1 }]
  }
}
```

---

## 🚀 Getting Started

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
```
Fill in `.env`:
```dotenv
RESOURCE_PAY_TO=<your Algorand Testnet address>
FACILITATOR_URL=https://facilitator.goplausible.xyz
X402_NETWORK=algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=
PRICE_SECRET_SCAN=0.01
PRICE_VULN_CHECK=0.015
PRICE_LICENSE_CHECK=0.01
```

### 3. Fund your Testnet wallet
- Get test **ALGO** from the [Algorand Testnet Dispenser](https://lora.algokit.io/testnet/fund)
- Get test **USDC** from the [Circle Testnet Faucet](https://faucet.circle.com) (select **Algorand Testnet**)
- ⚠️ Your wallet must **opt in** to the USDC asset (`10458941`) before it can hold or send it — any Algorand wallet app (e.g. Pera) can do this from its "Add Asset" screen.

### 4. Start the server
```bash
npm start
```
Server runs at `http://localhost:4021`.

---

## 🧪 Testing

**Check the payment gate is live** (should return `HTTP 402`):
```bash
curl -X POST http://localhost:4021/secret-scan -H "Content-Type: application/json" -d "{\"code\":\"test\"}"
```

**Run a real, paid agent simulation** (requires a funded agent account's `AGENT_PRIVATE_KEY` in `.env`):
```bash
npm run test:agent
```

**Check live trust scores:**
```bash
curl http://localhost:4021/reputation
```

## 🌐 Live Demo

**API Base URL:** https://agentgate-zifv.onrender.com

Try it:
```bash
curl https://agentgate-zifv.onrender.com/reputation
```

---

## 📊 Trust Score Formula

```
successRate = calls / (calls + failures)
volumeBonus = min(calls / 100, 1)
trustScore  = round((successRate × 0.7 + volumeBonus × 0.3) × 100)
```

- **70% weight** → how often the tool has worked correctly
- **30% weight** → how much real, genuine usage it has (capped at 100 calls, so a tool can't fake trust by spamming itself)

---

## 🗺️ Roadmap

- [ ] Open the platform for third-party developers to list their own x402-powered safety tools
- [ ] Revenue-sharing for tool contributors based on verified usage
- [ ] Move the trust ledger fully on-chain for tamper-proof reputation records
- [ ] Expand tool catalog: malicious code pattern detection, infra misconfiguration checks
- [ ] Migrate from Algorand Testnet to Mainnet for production use

---

