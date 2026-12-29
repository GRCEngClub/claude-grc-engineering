// Preloaded into every script under test. Answers fetch from recorded routes and
// blocks every other way out, so a test can never reach a real service.
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { createRequire, syncBuiltinESMExports } from 'node:module';

const { matches, respond, record } = createRequire(import.meta.url)('./routes.cjs');
const routes = process.env.GRC_TEST_FETCH ? JSON.parse(fs.readFileSync(process.env.GRC_TEST_FETCH, 'utf8')) : [];
const callsFile = process.env.GRC_TEST_CALLS;
const hits = new Map();
record(process.env.GRC_TEST_ARGV, process.argv.slice(1));

const refusal = what => Object.assign(new Error(`network blocked in tests: ${what}`), { code: 'ENETUNREACH' });
const blocked = what => {
  record(callsFile, { name: 'network', line: what, unexpected: true });
  return refusal(what);
};

globalThis.fetch = async (input, init = {}) => {
  const url = String(input?.url ?? input);
  const method = (init.method ?? input?.method ?? 'GET').toUpperCase();
  const index = routes.findIndex(route => (!route.method || route.method === method) && matches(route.url, url, []));
  const headers = Object.fromEntries(new Headers(init.headers ?? input?.headers));
  record(callsFile, { name: 'fetch', method, url, line: `${method} ${url}`, headers, body: init.body === undefined ? undefined : String(init.body), route: index, unexpected: index === -1 });
  if (index === -1) throw refusal(`${method} ${url}`);
  const response = respond(routes[index], hits.get(index) ?? 0);
  hits.set(index, (hits.get(index) ?? 0) + 1);
  if (response.error) throw Object.assign(new TypeError('fetch failed'), { cause: new Error(response.error) });
  const body = response.json !== undefined ? JSON.stringify(response.json) : response.body ?? '';
  const status = response.status ?? 200;
  return new Response([204, 304].includes(status) ? null : body, {
    status,
    headers: { ...(response.json !== undefined ? { 'content-type': 'application/json' } : {}), ...response.headers },
  });
};

// Loopback stays open for scripts that serve or probe a local port.
const isLocal = host => !host || ['localhost', '127.0.0.1', '::1'].includes(host);
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (options && typeof options === 'object' && options.port && !isLocal(options.host)) throw blocked(`${options.host}:${options.port}`);
  return connect.apply(this, args);
};
for (const [module, scheme] of [[http, 'http'], [https, 'https']]) {
  for (const name of ['request', 'get']) {
    const original = module[name];
    module[name] = (...args) => {
      const target = typeof args[0] === 'string' || args[0] instanceof URL ? new URL(args[0]) : args[0];
      if (!isLocal(target?.hostname ?? target?.host)) throw blocked(`${scheme}://${target.hostname ?? target.host}`);
      return original(...args);
    };
  }
}
syncBuiltinESMExports();
