const users = new Map([["1", { name: "Ada" }]]);
const user = users.get("2"); // { name: string } | undefined

// @ts-expect-error: 'user' is possibly 'undefined'. Without strict, this crashes in production
const crash = () => user.name;

console.log(user?.name ?? "no such user");
