import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const blocked = new BlockList();
for (const [net, bits] of [["10.0.0.0", 8], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["0.0.0.0", 8]] as const) {
  blocked.addSubnet(net, bits, "ipv4");
}
async function assertPublic(input: string): Promise<string> {
  const url = new URL(input);
  if (url.protocol !== "https:") throw new Error("only https");
  const { address, family } = isIP(url.hostname) ? { address: url.hostname, family: 4 } : await lookup(url.hostname);
  if (family !== 4 || blocked.check(address, "ipv4")) throw new Error("address not allowed");
  return address; // connect to exactly this address, or DNS may answer differently next time
}
for (const url of ["http://example.com/a.png", "https://169.254.169.254/latest", "https://localhost/", "https://93.184.215.14/a.png"]) {
  console.log(url, "->", await assertPublic(url).catch((e: Error) => `refused: ${e.message}`));
}
