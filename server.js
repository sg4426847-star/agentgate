import "dotenv/config";
import express from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ALGORAND_TESTNET_CAIP2 } from "@x402/avm";
import { ExactAvmScheme } from "@x402/avm/exact/server";
import { usageTracker } from "./utils/usageTracker.js";

const app = express();
const port = Number.parseInt(process.env.PORT || "4021", 10);
const facilitatorUrl = process.env.FACILITATOR_URL || "https://facilitator.goplausible.xyz";
const payTo = process.env.RESOURCE_PAY_TO || "";
const network = process.env.X402_NETWORK || "algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=";
const prices = {
  secretScan: process.env.PRICE_SECRET_SCAN || "0.01",
  vulnCheck: process.env.PRICE_VULN_CHECK || "0.015",
  licenseCheck: process.env.PRICE_LICENSE_CHECK || "0.01"
};

const tools = {
  secretScan: { path: "/secret-scan", description: "Scan code for leaked API keys, passwords, and secrets before deployment.", price: prices.secretScan },
  vulnCheck: { path: "/vuln-check", description: "Check npm packages for known security vulnerabilities.", price: prices.vulnCheck },
  licenseCheck: { path: "/license-check", description: "Flag risky copyleft licenses (GPL/AGPL) in dependencies.", price: prices.licenseCheck }
};

const routeConfig = Object.fromEntries(
  Object.entries(tools).map(([tool, definition]) => [
    `POST ${definition.path}`,
    {
      accepts: {
        scheme: "exact",
        network,
        payTo,
        price: `$${definition.price}`
      },
      description: definition.description,
      mimeType: "application/json"
    }
  ])
);

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

function requirePaymentConfiguration() {
  if (!payTo) {
    throw new Error("RESOURCE_PAY_TO is not configured. Set it to a valid Algorand address before starting paid routes.");
  }
}

let paymentMiddlewareInstalled = false;
if (payTo) {
  const facilitatorClient = new HTTPFacilitatorClient({ url: facilitatorUrl });
  const resourceServer = new x402ResourceServer(facilitatorClient)
    .register(network, new ExactAvmScheme());
  app.use(paymentMiddleware(routeConfig, resourceServer));
  paymentMiddlewareInstalled = true;
}

app.get("/", (_req, res) => {
  res.json({
    name: "AgentGate",
    description: "A trust registry and pay-per-call safety toolkit for autonomous coding agents.",
    protocol: "x402",
    network,
    facilitator: facilitatorUrl,
    paymentMiddleware: paymentMiddlewareInstalled ? "enabled" : "disabled: set RESOURCE_PAY_TO",
    tools: Object.fromEntries(
      Object.entries(tools).map(([tool, definition]) => [tool, {
        method: "POST",
        path: definition.path,
        priceUSD: Number(definition.price),
        description: definition.description
      }])
    ),
    freeEndpoints: ["/", "/reputation", "/health"]
  });
});

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "agentgate",
    network,
    paymentMiddleware: paymentMiddlewareInstalled
  });
});

app.get("/reputation", (_req, res) => {
  res.json({
    service: "agentgate",
    network,
    formula: "round((successRate * 0.7 + min(calls / 100, 1) * 0.3) * 100)",
    tools: usageTracker.snapshot(prices)
  });
});

function withUsageLogging(tool, handler) {
  return async (req, res, next) => {
    const revenueUSD = Number(prices[tool]);
    try {
      const result = await handler(req);
      await usageTracker.record(tool, { success: true, revenueUSD });
      res.json({ tool, result });
    } catch (error) {
      await usageTracker.record(tool, { success: false, revenueUSD });
      next(error);
    }
  };
}

function assertNonEmptyText(value, field = "text") {
  if (typeof value !== "string" || value.trim().length === 0) {
    const error = new Error(`${field} must be a non-empty string.`);
    error.status = 400;
    throw error;
  }
  if (value.length > 100_000) {
    const error = new Error(`${field} must be no longer than 100,000 characters.`);
    error.status = 400;
    throw error;
  }
  return value.trim();
}

// ---------------------------------------------------------------------
// Tool 1: Secret Scanner
// ---------------------------------------------------------------------
const SECRET_PATTERNS = [
  { name: "AWS Access Key", regex: /AKIA[0-9A-Z]{16}/g },
  { name: "AWS Secret Key", regex: /(?:aws_secret_access_key|secret_key)\s*[:=]\s*['"][A-Za-z0-9\/+=]{40}['"]/gi },
  { name: "Generic API Key", regex: /(?:api[_-]?key|apikey)\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}['"]/gi },
  { name: "Private Key Block", regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { name: "JWT Token", regex: /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g },
  { name: "Slack Token", regex: /xox[baprs]-[0-9A-Za-z-]{10,}/g },
  { name: "Generic Password Assignment", regex: /(?:password|passwd|pwd)\s*[:=]\s*['"][^'"]{6,}['"]/gi },
  { name: "GitHub Token", regex: /gh[pousr]_[A-Za-z0-9]{36,}/g }
];

async function secretScanHandler(req) {
  const code = assertNonEmptyText(req.body?.code, "code");
  const findings = [];
  for (const { name, regex } of SECRET_PATTERNS) {
    const matches = code.match(regex);
    if (matches) {
      findings.push({ type: name, count: matches.length });
    }
  }
  return {
    safe: findings.length === 0,
    findingsCount: findings.length,
    findings
  };
}

// ---------------------------------------------------------------------
// Tool 2: Vulnerability Checker (uses free OSV.dev database)
// ---------------------------------------------------------------------
async function vulnCheckHandler(req) {
  const packages = req.body?.packages;
  if (!Array.isArray(packages) || packages.length === 0) {
    const error = new Error("packages must be a non-empty array of { name, version } objects.");
    error.status = 400;
    throw error;
  }
  if (packages.length > 25) {
    const error = new Error("Maximum 25 packages per request.");
    error.status = 400;
    throw error;
  }

  const results = await Promise.all(
    packages.map(async (pkg) => {
      const name = String(pkg?.name || "").trim();
      const version = String(pkg?.version || "").trim();
      if (!name || !version) {
        return { name: name || "unknown", version: version || "unknown", error: "name and version required" };
      }
      try {
        const response = await fetch("https://api.osv.dev/v1/query", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ package: { name, ecosystem: "npm" }, version }),
          signal: AbortSignal.timeout(5_000)
        });
        if (!response.ok) return { name, version, error: `OSV lookup failed (${response.status})` };
        const body = await response.json();
        const vulns = body.vulns || [];
        return {
          name,
          version,
          vulnerabilityCount: vulns.length,
          vulnerabilities: vulns.map((v) => ({ id: v.id, summary: v.summary || "No summary available" }))
        };
      } catch (err) {
        return { name, version, error: "Lookup timed out or failed" };
      }
    })
  );

  const totalVulns = results.reduce((sum, r) => sum + (r.vulnerabilityCount || 0), 0);
  return { totalVulnerabilities: totalVulns, packages: results };
}

// ---------------------------------------------------------------------
// Tool 3: License Checker
// ---------------------------------------------------------------------
const RISKY_LICENSES = ["GPL", "AGPL", "LGPL", "SSPL", "CC-BY-SA"];

async function licenseCheckHandler(req) {
  const dependencies = req.body?.dependencies;
  if (!Array.isArray(dependencies) || dependencies.length === 0) {
    const error = new Error("dependencies must be a non-empty array of { name, license } objects.");
    error.status = 400;
    throw error;
  }
  if (dependencies.length > 100) {
    const error = new Error("Maximum 100 dependencies per request.");
    error.status = 400;
    throw error;
  }

  const flagged = [];
  const safe = [];

  for (const dep of dependencies) {
    const name = String(dep?.name || "unknown");
    const license = String(dep?.license || "UNKNOWN").toUpperCase();
    const isRisky = RISKY_LICENSES.some((riskyTag) => license.includes(riskyTag));
    if (isRisky) {
      flagged.push({ name, license: dep?.license || "UNKNOWN", reason: "Copyleft license may require source disclosure." });
    } else {
      safe.push({ name, license: dep?.license || "UNKNOWN" });
    }
  }

  return {
    totalChecked: dependencies.length,
    flaggedCount: flagged.length,
    flagged,
    safeCount: safe.length
  };
}

app.post("/secret-scan", withUsageLogging("secretScan", secretScanHandler));
app.post("/vuln-check", withUsageLogging("vulnCheck", vulnCheckHandler));
app.post("/license-check", withUsageLogging("licenseCheck", licenseCheckHandler));

app.use((error, _req, res, _next) => {
  const status = Number.isInteger(error.status) ? error.status : 500;
  res.status(status).json({ error: status === 500 ? "Tool execution failed." : error.message });
});

try {
  if (!payTo) {
    console.warn("AgentGate started without RESOURCE_PAY_TO; paid routes are disabled and public diagnostics remain available.");
  }
  requirePaymentConfiguration();
} catch (error) {
  if (process.env.STRICT_PAYMENT_CONFIG === "true") {
    console.error(error.message);
    process.exitCode = 1;
  }
}

app.listen(port, () => {
  console.log(`AgentGate listening on http://localhost:${port}`);
  console.log(`Network: ${network}`);
  console.log(`Facilitator: ${facilitatorUrl}`);
  console.log(`Payment middleware: ${paymentMiddlewareInstalled ? "enabled" : "disabled"}`);
});