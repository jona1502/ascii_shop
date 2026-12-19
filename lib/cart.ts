import type {CartEntry} from "./types";
export async function getCart():Promise<CartEntry[]>{return []}
export async function getCartCount(){return (await getCart()).length}
export async function addToCart(entry:CartEntry){void entry}
export async function mergeGuestCart(){ }
