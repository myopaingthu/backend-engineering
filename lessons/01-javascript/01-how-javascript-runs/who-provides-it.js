// From the language itself: works in every engine
console.log("Array.map  ", typeof [].map);
console.log("Promise    ", typeof Promise);

// From the runtime: may or may not exist
console.log("setTimeout ", typeof setTimeout);
console.log("fetch      ", typeof fetch);
console.log("process    ", typeof process, " <- Node only");
console.log("document   ", typeof document, " <- browser only");
