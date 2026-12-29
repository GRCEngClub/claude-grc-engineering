// Stands in for a cloud or vendor CLI. See stubCommand in sandbox.mjs.
const fs = require('node:fs');
const { matches, respond, record } = require('./routes.cjs');

exports.answer = ({ name, file, callsFile }) => {
  const args = process.argv.slice(2);
  const line = [name, ...args].join(' ');
  const routes = JSON.parse(fs.readFileSync(file, 'utf8'));
  const index = routes.findIndex(route => matches(route.args, line, args));
  const earlier = fs.existsSync(callsFile) ? fs.readFileSync(callsFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  const hits = earlier.filter(call => call.name === name && call.route === index).length;
  const input = fs.fstatSync(0).isFIFO() || fs.fstatSync(0).isFile() ? fs.readFileSync(0, 'utf8') : '';
  record(process.env.GRC_TEST_ARGV, [name, ...args]);
  record(callsFile, { name, args, line, route: index, unexpected: index === -1, ...(input ? { input } : {}) });
  if (index === -1) {
    process.stderr.write(`unexpected call: ${line}\n`);
    process.exitCode = 97;
    return;
  }
  const { stdout, json, stderr = '', code = 0 } = respond(routes[index], hits);
  process.stdout.write(json !== undefined ? JSON.stringify(json) : stdout ?? '');
  process.stderr.write(stderr);
  process.exitCode = code;
};
