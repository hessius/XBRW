/** A browser cannot tell that it stands in for an iPad, so `shoot.mjs` says so. */
export const takesCards = () => globalThis.__shot?.noCards !== true;
