import { AsyncLocalStorage } from "node:async_hooks";

// Data that belongs to "the current request", readable from any function it calls,
// without passing a `requestId` parameter through every layer.
export type RequestContext = { requestId: string; userId?: string };
export const requestContext = new AsyncLocalStorage<RequestContext>();
