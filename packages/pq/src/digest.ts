// Intent digest (spike S10, verified byte-identical with Solidity in contracts/test):
//   structHash = keccak256(abi.encode(TYPEHASH, field1, ..., fieldN))
//   digest     = keccak256(abi.encode(keccak256("HARBR"), chainId, verifyingContract, TYPEHASH, structHash))
// Domain = ("HARBR", chainid, address(this), typehash) per prompt §4 PQAuth.
import { encodeAbiParameters, keccak256, stringToHex, getAddress, type Hex } from "viem";
import { intentFields, typehash, type IntentName } from "./intents.js";

export const HARBR_NAME_HASH: Hex = keccak256(stringToHex("HARBR"));
/** QoreChain Diana EVM chain id (prompt §5; eth_chainId 0x2648 checked 2026-11-30). */
export const DIANA_CHAIN_ID = 9800;

export interface Domain {
  chainId: number | bigint;
  verifyingContract: Hex;
}

export type IntentValues = Record<string, Hex | bigint | number | string>;

export function structHash(name: IntentName, values: IntentValues): Hex {
  const fields = intentFields(name);
  for (const f of fields) if (!(f.name in values)) throw new Error(`${name}: missing field ${f.name}`);
  for (const k of Object.keys(values)) if (!fields.some((f) => f.name === k)) throw new Error(`${name}: unknown field ${k}`);
  const types = [{ type: "bytes32" }, ...fields.map((f) => ({ type: f.type }))];
  const vals = [typehash(name), ...fields.map((f) => coerce(f.type, values[f.name]))];
  return keccak256(encodeAbiParameters(types, vals));
}

export function intentDigest(name: IntentName, values: IntentValues, domain: Domain): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "bytes32" }, { type: "bytes32" }],
      [HARBR_NAME_HASH, BigInt(domain.chainId), getAddress(domain.verifyingContract), typehash(name), structHash(name, values)],
    ),
  );
}

function coerce(type: string, v: unknown): unknown {
  if (type.startsWith("uint") || type.startsWith("int")) {
    if (typeof v === "string" && !/^\d+$/.test(v)) throw new Error(`not an integer: ${v}`);
    return BigInt(v as bigint | number | string);
  }
  if (type === "address") return getAddress(v as string);
  return v;
}
