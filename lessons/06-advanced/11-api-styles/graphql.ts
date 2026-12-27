import DataLoader from "dataloader";
import { buildSchema, graphql } from "graphql";

const venues = new Map([[1, { id: 1, city: "Bangkok" }], [2, { id: 2, city: "Yangon" }]]);
const events = [{ name: "Jazz", venueId: 1 }, { name: "Rock", venueId: 2 }, { name: "Opera", venueId: 1 }];
let queries = 0;

const schema = buildSchema(`
  type Venue { id: Int! city: String! }
  type Event { name: String! venue: Venue! }
  type Query { events: [Event!]! }`);

const run = async (label: string, loadVenue: (id: number) => unknown) => {
  queries = 0;
  const result = await graphql({
    schema,
    source: "{ events { name venue { city } } }", // the client chose these fields
    rootValue: { events: () => { queries++; return events.map((e) => ({ name: e.name, venue: () => loadVenue(e.venueId) })); } },
  });
  console.log(label, queries, "queries,", JSON.stringify((result.data as { events: unknown[] }).events[0]));
};
await run("naive:     ", (id) => { queries++; return venues.get(id); });

// DataLoader collects all ids of the same moment and asks once. One loader PER REQUEST
const loader = new DataLoader(async (ids: readonly number[]) => { queries++; return ids.map((id) => venues.get(id)); });
await run("DataLoader:", (id) => loader.load(id));
