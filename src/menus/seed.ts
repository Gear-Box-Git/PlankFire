const asked = Number(new URLSearchParams(location.search).get('seed'));

/** A new map each time, or always the one in the address (`?seed=`), for testing. */
export const newSeed = () => asked || Math.floor(Math.random() * 1e9);
