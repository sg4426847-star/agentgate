import "dotenv/config";
import { wrapFetchWithPayment } from "@x402/fetch";
import { x402Client } from "@x402/core/client";
import { toClientAvmSigner } from "@x402/avm";
import { ExactAvmScheme } from "@x402/avm/exact/client";

const baseUrl = process.env.AGENTGATE_BASE_URL || `http://localhost:${process.env.PORT || 4021}`;
const smokeOnly = process.argv.includes("--smoke") || !process.env.AGENT_PRIVATE_KEY;

async function assertJson(response, label) {
  const body = await response.json().catch(() => ({}));
  console.log(`${label}: HTTP ${response.status}`);
  const paymentHeader = response.headers.get("payment-response");
  if (paymentHeader) {
    const decoded = JSON.parse(Buffer.from(paymentHeader, "base64").toString());
    console.log("Transaction ID:", decoded.transaction);
  }
  console.log(JSON.stringify(body, null, 2));
  return { response, body };
}

async function runSmoke() {
  await assertJson(await fetch(`${baseUrl}/health`), "health");
  await assertJson(await fetch(`${baseUrl}/reputation`), "reputation");
  const paidProbe = await fetch(`${baseUrl}/secret-scan`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: "const apiKey = 'test';" })
  });
  const { body } = await assertJson(paidProbe, "unpaid secret-scan probe");
  if (paidProbe.status !== 402 && process.env.RESOURCE_PAY_TO) {
    throw new Error(`Expected HTTP 402 before payment, received ${paidProbe.status}: ${JSON.stringify(body)}`);
  }
}

async function runPaidAgent() {
  const signer = toClientAvmSigner(process.env.AGENT_PRIVATE_KEY);

  const client = new x402Client();
  client.register(process.env.X402_NETWORK || "algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=", new ExactAvmScheme(signer));

  const fetchWithPayment = wrapFetchWithPayment(fetch, client);

  const requests = [
    ["secret-scan", { code: "const apiKey = 'AKIAIOSFODNN7EXAMPLE'; const password = 'super_secret_123';" }],
    ["vuln-check", { packages: [{ name: "lodash", version: "4.17.15" }] }],
    ["license-check", { dependencies: [{ name: "react", license: "MIT" }, { name: "some-gpl-lib", license: "GPL-3.0" }] }]
  ];

  for (const [tool, payload] of requests) {
    const response = await fetchWithPayment(`${baseUrl}/${tool}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    await assertJson(response, `paid ${tool}`);
    if (!response.ok) throw new Error(`Paid ${tool} request failed with HTTP ${response.status}.`);
  }

  await assertJson(await fetch(`${baseUrl}/reputation`), "reputation after paid calls");
}

try {
  if (smokeOnly) {
    console.log(`Running AgentGate smoke checks against ${baseUrl}`);
    await runSmoke();
    if (!process.env.AGENT_PRIVATE_KEY) console.log("No AGENT_PRIVATE_KEY supplied; skipped real settlement.");
  } else {
    console.log(`Running real x402 Algorand calls against ${baseUrl}`);
    await runPaidAgent();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}