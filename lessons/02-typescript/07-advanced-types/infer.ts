type ItemOf<T> = T extends (infer U)[] ? U : never;
type MyAwaited<T> = T extends Promise<infer U> ? MyAwaited<U> : T;
type MyReturn<F> = F extends (...args: any[]) => infer R ? R : never;

const item: ItemOf<string[]> = "a string";
const value: MyAwaited<Promise<Promise<number>>> = 42;
const result: MyReturn<() => { ok: boolean }> = { ok: true };
console.log(item, value, result);
