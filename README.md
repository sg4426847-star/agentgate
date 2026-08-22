# AgentGate

AgentGate is a pay-per-call utility API for autonomous agents. It uses the official GoPlausible x402 packages to require exact payments on Algorand, delegates verification and settlement to the GoPlausible facilitator, and exposes a transparent usage-based trust score for each tool.

> **Important:** the repository uses the currently published package names `@x402/express`, `@x402/avm`, and `@x402/core`. The original PRD names (`@x402-avm/*`) refer to the earlier package naming scheme.

## Implemented surface

| Route | Access | Price | Purpose |
|---|---:|---:|---|
| `GET /` | Free | — | Service metadata and tool catalog |
| `GET /health` | Free | — | Health check |
| `GET /reputation` | Free | — | Live local usage and trust scores |
| `POST /summarize` | x402 | `$0.01` | Summarize text |
| `POST /convert` | x402 | `$0.005` | Convert between currencies |
| `POST /sentiment` | x402 | `$0.005` | Classify text sentiment |

The payment middleware is applied only to the three `POST` tool routes. An unpaid request receives HTTP 402. Once the facilitator verifies and settles the payment, the handler executes and the result is returned as JSON.

## Setup

```bash
cp .env.example .env
npm install
```

Set `RESOURCE_PAY_TO` in `.env` to the Algorand address that should receive settled payments. Keep `.env` private; it is excluded from version control. The default network is the full Algorand Testnet CAIP-2 identifier currently advertised by GoPlausible.

Start the service:

```bash
npm start
```

For local development without a payment address, the service starts in diagnostics-only mode. The public routes work and the paid tools are deliberately not exposed. Set `STRICT_PAYMENT_CONFIG=true` in deployment so a missing `RESOURCE_PAY_TO` is treated as a configuration error.

## Testing

Run syntax checks and public smoke checks:

```bash
npm run test:smoke
```

The smoke script checks `/health`, `/reputation`, and the unpaid behavior of `/summarize`. It never fabricates a payment.

For a real Algorand Testnet settlement, fund a testnet agent account, set `AGENT_PRIVATE_KEY` to its base64-encoded private key, and run:

```bash
npm run test:agent
```

The real agent uses `toClientAvmSigner`, `x402Client`, and `ExactAvmScheme` to sign the payment and retry each tool request. The resulting transaction IDs are returned by the x402 response flow and can be verified using an Algorand Testnet explorer such as [Lora](https://lora.algokit.io/testnet).

## Tool examples

The client sends ordinary JSON bodies; payment negotiation is handled by x402:

```bash
curl -i http://localhost:4021/summarize \
  -H 'content-type: application/json' \
  -d '{"text":"AgentGate enables machine-to-machine payments for utility APIs."}'
```

```bash
curl -i http://localhost:4021/convert \
  -H 'content-type: application/json' \
  -d '{"amount":100,"from":"USD","to":"EUR"}'
```

The currency tool first attempts a short-timeout request to a public exchange-rate endpoint and falls back to a small built-in rate table if that service is unavailable. Summarization and sentiment use deterministic local fallbacks unless `LLM_API_KEY` is configured for the optional Anthropic-compatible call path.

## Trust score

The local store at `data/usage.json` records successful settled-and-executed calls, handler failures after settlement, and revenue. A request that is rejected before settlement is not counted as usage. For each tool:

```text
successRate = calls / (calls + failures)
volumeBonus = min(calls / 100, 1)
trustScore = round((successRate * 0.7 + volumeBonus * 0.3) * 100)
```

Writes use an atomic temporary-file replacement and a serialized write queue. This is suitable for the MVP and local judging. A production deployment should replace the file store with a shared database or an on-chain reputation ledger.

## Security notes

No private key is needed by the resource server. The only private key consumed by the repository is `AGENT_PRIVATE_KEY` in the optional test-agent script. Secrets are not returned in API responses, and the environment file is ignored by Git. Before mainnet deployment, use a dedicated receiving address, set strict payment configuration, add request-rate limits, and replace the local JSON store with durable shared storage.

## Official references

[1]: https://github.com/GoPlausible/.github/blob/main/profile/algorand-x402-documentation/typescript/x402-avm-express-examples.md "GoPlausible x402 Express examples"
[2]: https://github.com/GoPlausible/.github/blob/main/profile/algorand-x402-documentation/typescript/x402-avm-avm-examples.md "GoPlausible x402 AVM examples"
[3]: https://facilitator.goplausible.xyz/guide "GoPlausible facilitator guide"
[4]: https://x402.goplausible.xyz/ "GoPlausible x402 on Algorand overview"
