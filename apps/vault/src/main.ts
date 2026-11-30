// Starts the vault against QoreChain Diana (senders' ML-DSA keys and recipients' ML-KEM keys read from chain).
import { resolve } from "node:path";
import { createVault } from "./server.js";
import { liveLookups } from "./live.js";

const rest = process.env.REST_API ?? "https://api-testnet.qore.host";
const port = Number(process.env.VAULT_PORT ?? 8787);
const storeDir = resolve(process.env.VAULT_STORE ?? resolve(import.meta.dirname, "../../../vault-store"));

const server = createVault({ storeDir, ...liveLookups(rest), corsOrigin: process.env.VAULT_CORS_ORIGIN ?? "*" });
server.listen(port, () => console.log(JSON.stringify({ service: "harbr-vault", port, storeDir, rest })));
