// turn.js: runs one mind's turn on its own, so it keeps going if The Room restarts.
// The Room starts this detached; this runs the tool with its input and output in files and waits.
// node turn.js <spec.json>   spec: { cmd, args[], cwd, env{}, in, out, err }
'use strict';
const fs = require('fs'), { spawn } = require('child_process');
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const fin = fs.openSync(spec.in, 'r'), fo = fs.openSync(spec.out, 'w'), fe = fs.openSync(spec.err, 'w');
const child = spawn(spec.cmd, spec.args, { cwd: spec.cwd, shell: true, windowsHide: true, stdio: [fin, fo, fe], env: Object.assign({}, process.env, spec.env || {}) });
child.on('error', e => { try { fs.appendFileSync(spec.err, String(e)); } catch (x) {} });
child.on('close', code => { try { fs.writeFileSync(spec.out + '.exit', String(code)); } catch (e) {} process.exit(0); });
