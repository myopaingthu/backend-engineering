const original = { name: "Concert", venue: { city: "Bangkok" }, date: new Date(0) };

const shallow = { ...original };
shallow.name = "Copy"; // safe: top level is separate
shallow.venue.city = "Yangon"; // not safe: venue is shared
console.log(original.name, original.venue.city);

const deep = structuredClone(original);
deep.venue.city = "Tokyo";
console.log(original.venue.city, deep.date instanceof Date);

// The old trick loses information
const viaJson = JSON.parse(JSON.stringify({ when: new Date(0), missing: undefined, n: NaN }));
console.log(viaJson);
