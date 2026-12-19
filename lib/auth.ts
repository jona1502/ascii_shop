import type {User, Session} from "@prisma/client";
export async function getSession(): Promise<{user:User;session:Session}|null>{return null}
