/**
 * Store downloads are free while STORE_FREE is not "false" (the default since 2026-12-14).
 * Free files download without an account or checkout. Set STORE_FREE=false in Vercel to charge again;
 * the price stored on each product is kept, so nothing else needs to change.
 */
export const STORE_FREE = process.env.STORE_FREE !== "false";

