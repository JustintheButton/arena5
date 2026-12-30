import { MAPS } from "./webfiles.js";
import { AGENT_NAMES } from "./agents.js";

// The feed of a match that runs in the page itself: what net.js connectLive is to a server's.

/** The agents by the names the game knows them by (python/arena/server/match.py AGENTS). */
export const AGENT_IDS = AGENT_NAMES.map((name) => name.toLowerCase());

/** No agent: the smoke and the flash the bots have, and no ultimate (python/arena/server/match.py PLAIN). */
export const PLAIN = "plain";

/** What a match page's address asks for: {kind, map, agent}, or null when it is not one of these. */
export function webGameOf(params) {
  const kind = params.get("web");
  if (!Object.hasOwn(MAPS, kind ?? "")) return null;
  const map = params.get("map");
  const agent = params.get("agent");
  return { kind, map: MAPS[kind].includes(map) ? map : MAPS[kind][0], agent: agent === PLAIN || AGENT_IDS.includes(agent) ? agent : AGENT_IDS[0] };
}

/**
 * Starts the match in a worker. onMessage(msg) for each message; onProgress(0..1) while its files come; onFailed(text);
 * onRecord(record) after each round, the match so far (python/arena/web.py Page.record).
 * Returns a function that stops it, with `send(msg)` for the player's messages.
 */
export function connectWeb(game, { onMessage, onProgress, onFailed, onRecord }) {
  const worker = new Worker(new URL("./webworker.js", import.meta.url), { type: "module" });
  const stats = { ticks: 0, took: 0, most: 0 };
  worker.onmessage = ({ data }) => {
    if (data.text) {
      for (const line of data.text.split("\n")) onMessage(JSON.parse(line));
      if (data.ticks) {
        stats.ticks += data.ticks;
        stats.took += data.took;
        stats.most = Math.max(stats.most, data.took / data.ticks);
      }
    } else if (data.record) onRecord?.(JSON.parse(data.record));
    else if (data.progress !== undefined) onProgress(data.progress);
    else if (data.failed) onFailed(data.failed);
  };
  worker.onerror = (e) => onFailed(e.message ?? "the game could not start");
  worker.postMessage({ start: { ...game, seed: crypto.getRandomValues(new Uint32Array(1))[0] >>> 1 } });
  const stop = () => worker.terminate();
  stop.send = (msg) => worker.postMessage(JSON.stringify(msg));
  stop.stats = stats;
  return stop;
}
