// Route matching shared by the fake command and the fake fetch.
const fs = require('node:fs');

const matches = (matcher, text, list) => {
  if (Array.isArray(matcher)) return list.some((_, i) => matcher.every((m, j) => list[i + j] === m));
  if (matcher && typeof matcher === 'object') return new RegExp(matcher.pattern, matcher.flags).test(text);
  return typeof matcher === 'string' && text.startsWith(matcher);
};

// Picks the response for the nth time a route is hit; the last one repeats.
function respond(route, hits) {
  return route.responses ? route.responses[Math.min(hits, route.responses.length - 1)] : route;
}

const record = (file, call) => fs.appendFileSync(file, `${JSON.stringify(call)}\n`);

module.exports = { matches, respond, record };
