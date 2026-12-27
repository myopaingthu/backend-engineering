const b = Buffer.from("Hé");
console.log(b, b.length, "bytes for", "Hé".length, "characters"); // é needs two bytes in UTF-8
console.log(b.toString("hex"), b.toString("base64"), b.toString("utf8"));

// A chunk can end in the middle of a character. Never convert chunks one by one:
console.log(b.subarray(0, 2).toString() + b.subarray(2).toString(), "<- broken");
console.log(Buffer.concat([b.subarray(0, 2), b.subarray(2)]).toString(), "<- join first");
