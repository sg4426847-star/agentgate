import algosdk from "algosdk";
import "dotenv/config";

const sk = Buffer.from(process.env.AGENT_PRIVATE_KEY, "base64");
const addr = algosdk.encodeAddress(sk.slice(32));
const algodClient = new algosdk.Algodv2("", "https://testnet-api.algonode.cloud", "");
const USDC_ASSET_ID = 10458941; // Algorand Testnet USDC

async function optIn() {
  console.log("Opting in address:", addr, "to asset:", USDC_ASSET_ID);

  const suggestedParams = await algodClient.getTransactionParams().do();

  const txn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
    sender: addr,
    receiver: addr,
    amount: 0,
    assetIndex: USDC_ASSET_ID,
    suggestedParams,
  });

  const signedTxn = txn.signTxn(sk);
  const { txid } = await algodClient.sendRawTransaction(signedTxn).do();
  console.log("Opt-in transaction sent:", txid);

  await algosdk.waitForConfirmation(algodClient, txid, 4);
  console.log("✅ Opt-in confirmed! Agent account can now hold/send USDC.");
}

optIn().catch((err) => {
  console.error("Opt-in failed:", err.message);
});