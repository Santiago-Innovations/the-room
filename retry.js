// Windows refuses to swap a new file into place while another program is reading the old one, if only for a moment (seen with two
// of the Room's own programs, and with virus scanners). So a swap is tried again for about half a second. If it still fails, the
// old file is whole and the error goes to whoever asked.
'use strict';
const fs = require('fs'), plain = fs.renameSync;
if (process.platform === 'win32' && !plain.patient) {
  const nap = new Int32Array(new SharedArrayBuffer(4));
  fs.renameSync = function (a, b) { for (let i = 0; ; i++) try { return plain.call(fs, a, b); } catch (e) { if (i >= 11 || !/^(EPERM|EACCES|EBUSY)$/.test(e.code)) throw e; Atomics.wait(nap, 0, 0, 4 + i * 8); } };
  fs.renameSync.patient = true;
}
