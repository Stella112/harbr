import { createRelayer } from "./server.js";
import { liveChain } from "./live.js";

const port = Number(process.env.RELAYER_PORT ?? 8788);
const chain = await liveChain();
createRelayer(chain, { corsOrigin: process.env.RELAYER_CORS_ORIGIN ?? "*" }).listen(port, () =>
  console.log(JSON.stringify({ service: "harbr-relayer", port, relayer: chain.address, targets: chain.allowedTargets })),
);
