const settings = { discount: 0, name: "" };

console.log(settings.discount || 10); // 10: wrong, 0 is falsy
console.log(settings.discount ?? 10); // 0: right, ?? only replaces null and undefined

const user = { profile: null };
console.log(user.profile?.city); // undefined instead of a crash
console.log(user.profile?.city ?? "unknown");
