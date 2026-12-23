// Fetches a large binary file. The built site holds these packed (see vite.config.js), as <name>.z.
export async function getBin(url) {
  if (!import.meta.env?.PROD) return (await fetch(url)).arrayBuffer();
  const r = await fetch(url + '.z'); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
