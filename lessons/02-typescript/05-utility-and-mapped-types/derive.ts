type User = { id: string; email: string; name: string; passwordHash: string; createdAt: Date };

type NewUser = Omit<User, "id" | "createdAt">; // everything except these
type UserPatch = Partial<Pick<User, "email" | "name">>; // only these, all optional
type PublicUser = Omit<User, "passwordHash">;

function toPublic(user: User): PublicUser {
  const { passwordHash, ...rest } = user; // the type alone removes nothing at run time!
  return rest;
}
const patch: UserPatch = { name: "Ada" };
const user: User = { id: "1", email: "a@x.dev", name: "A", passwordHash: "secret", createdAt: new Date(0) };
console.log(toPublic({ ...user, ...patch }));
