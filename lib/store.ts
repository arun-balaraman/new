/**
 * Store downloads are free while STORE_FREE is not "false" (the default since 2026-12-14).
 * Free files download without an account or checkout. Set STORE_FREE=false in Vercel to charge again;
 * the price stored on each product is kept, so nothing else needs to change.
 */
export const STORE_FREE = process.env.STORE_FREE !== "false";


/** Tip amounts offered by the "Buy us a coffee" button, in AUD cents. */
export const TIP_AMOUNTS_CENTS = [300, 500, 1000] as const;

/** Optional external tip page (Buy Me a Coffee, Ko-fi...). When set, the coffee button links there instead of Stripe. */
export const COFFEE_URL = (process.env.NEXT_PUBLIC_COFFEE_URL ?? "").startsWith("https://") ? process.env.NEXT_PUBLIC_COFFEE_URL! : "";
