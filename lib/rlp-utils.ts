import { ethers } from "ethers";

/**
 * Encode an array of already-RLP-encoded proof nodes into a single RLP list.
 *
 * eth_getProof returns accountProof/storageProof as string[] where each string
 * is an RLP-encoded MPT node. We need to embed them directly as items in an
 * RLP list — NOT re-encode them as bytes (which ethers.encodeRlp would do).
 *
 * The contract does: proofRlp.toRlpItem().toList() which expects a flat RLP
 * list containing the raw RLP-encoded nodes back-to-back.
 */
export function encodeProofNodes(nodes: string[]): string {
  const nodeBytes = nodes.map((n) => ethers.getBytes(n));
  const totalLen = nodeBytes.reduce((s, b) => s + b.length, 0);

  let header: Uint8Array;
  if (totalLen < 56) {
    header = new Uint8Array([0xc0 + totalLen]);
  } else {
    const lenBytes: number[] = [];
    let len = totalLen;
    while (len > 0) {
      lenBytes.unshift(len & 0xff);
      len >>= 8;
    }
    header = new Uint8Array([0xf7 + lenBytes.length, ...lenBytes]);
  }

  const result = new Uint8Array(header.length + totalLen);
  result.set(header, 0);
  let offset = header.length;
  for (const nb of nodeBytes) {
    result.set(nb, offset);
    offset += nb.length;
  }

  return ethers.hexlify(result);
}
