import { createHash } from "node:crypto";
const hash = (s: string) => createHash("md5").update(s).digest().readUInt32BE(0);
const keys = Array.from({ length: 10_000 }, (_, i) => `user-${i}`);

const modulo = (nodes: number) => keys.map((k) => hash(k) % nodes);

// Put each server at many points of a ring. A key belongs to the next point clockwise
function ring(nodes: number) {
  const points = Array.from({ length: nodes }, (_, node) =>
    Array.from({ length: 200 }, (_, i) => ({ at: hash(`node-${node}-point-${i}`), node }))).flat().sort((a, b) => a.at - b.at);
  return keys.map((k) => (points.find((p) => p.at >= hash(k)) ?? points[0]!).node);
}
const moved = (a: number[], b: number[]) => `${Math.round(a.filter((n, i) => n !== b[i]).length / keys.length * 100)}% of keys move`;
console.log("4 -> 5 servers, hash % n:          ", moved(modulo(4), modulo(5)));
console.log("4 -> 5 servers, consistent hashing:", moved(ring(4), ring(5)));
