import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.resolve(moduleDir, "../data/usage.json");
const initialState = {};

function ensureDataFile() {
  fs.mkdirSync(path.dirname(dataPath), { recursive: true });
  if (!fs.existsSync(dataPath)) fs.writeFileSync(dataPath, `${JSON.stringify(initialState, null, 2)}\n`);
}

function readState() {
  ensureDataFile();
  try {
    const parsed = JSON.parse(fs.readFileSync(dataPath, "utf8"));
    return { ...initialState, ...parsed };
  } catch {
    return structuredClone(initialState);
  }
}

let state = readState();
let writeQueue = Promise.resolve();

function persist() {
  const serialized = `${JSON.stringify(state, null, 2)}\n`;
  writeQueue = writeQueue.then(async () => {
    const tempPath = `${dataPath}.tmp`;
    await fs.promises.writeFile(tempPath, serialized, "utf8");
    await fs.promises.rename(tempPath, dataPath);
  });
  return writeQueue;
}

function scoreFor(entry) {
  const total = entry.calls + entry.failures;
  const successRate = total === 0 ? 0 : entry.calls / total;
  const volumeBonus = Math.min(entry.calls / 100, 1);
  return Math.round((successRate * 0.7 + volumeBonus * 0.3) * 100);
}

export const usageTracker = {
  async record(tool, { success, revenueUSD }) {
    if (!state[tool]) state[tool] = { calls: 0, failures: 0, revenueUSD: 0 };
    if (success) state[tool].calls += 1;
    else state[tool].failures += 1;
    state[tool].revenueUSD = Number((state[tool].revenueUSD + revenueUSD).toFixed(6));
    await persist();
  },

  snapshot(prices = {}) {
    return Object.fromEntries(Object.entries(state).map(([tool, entry]) => {
      const total = entry.calls + entry.failures;
      return [tool, {
        calls: entry.calls,
        failures: entry.failures,
        totalSettled: total,
        revenueUSD: Number(entry.revenueUSD.toFixed(6)),
        priceUSD: Number(prices[tool] || 0),
        successRate: total === 0 ? 0 : Number((entry.calls / total).toFixed(4)),
        trustScore: scoreFor(entry)
      }];
    }));
  },

  dataPath
};