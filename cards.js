// cards.js: which graphics cards does this computer have, any brand? Asks the NVIDIA tool first, then Windows itself.
// Reads only. A failed look is tried again; "no card" is only believed when Windows says so.
'use strict';
const { execFile } = require('child_process');
const run = (exe, args, ms) => new Promise(ok => execFile(exe, args, { windowsHide: true, timeout: ms, encoding: 'utf8' }, (e, so) => ok(e ? null : String(so))));
const PS = `$k='HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}'
$m=@{}; Get-ChildItem $k -ErrorAction SilentlyContinue | ForEach-Object { $p=Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue; $b=$p.'HardwareInformation.qwMemorySize'; if($p.DriverDesc -and $b){ if([double]$b -gt [double]$m[$p.DriverDesc]){ $m[$p.DriverDesc]=[double]$b } } }
Get-CimInstance Win32_VideoController | Where-Object { $_.PNPDeviceID -like 'PCI*' } | ForEach-Object { $b=[double]$m[$_.Name]; if(-not $b){ $b=[double]$_.AdapterRAM }; '{0}|{1}' -f $_.Name,[math]::Round($b/1MB) }
'done'`;
const tidy = n => String(n).replace(/[^\w .,()+\-]/g, '').replace(/^NVIDIA GeForce /, '').replace(/^AMD /, '').trim().slice(0, 40);
const nvidia = t => String(t || '').trim().split(/\r?\n/).map(l => { const i = l.lastIndexOf(','); return { name: tidy(l.slice(0, i)), gb: Math.round(+l.slice(i + 1) / 1024) }; }).filter(c => c.name && c.gb > 0);
const windows = t => String(t || '').split(/\r?\n/).filter(l => l.includes('|')).map(l => { const [n, mb] = l.split('|'); return { name: tidy(n), gb: Math.round(+mb / 1024) }; }).filter(c => c.name && c.gb >= 1);
async function look() {   // null = could not tell
  const a = nvidia(await run('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], 15000));
  if (process.platform !== 'win32') return a.length ? a : null;
  const t = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS], 30000); if (t === null || !/done/.test(t)) return a.length ? a : null;
  return a.concat(windows(t).filter(c => !a.some(x => x.name === c.name)));
}
let list = [], known = false, timer = null;
async function refresh(changed) { clearTimeout(timer); const l = await look().catch(() => null); if (l) { const was = JSON.stringify(list) + known; list = l; known = true; if (changed && was !== JSON.stringify(list) + known) changed(); } timer = setTimeout(() => refresh(changed), l ? 6 * 3600000 : 20000); timer.unref(); return l; }
module.exports = { refresh, look, windows, nvidia, all: () => list, known: () => known, most: () => Math.max(0, ...list.map(c => c.gb)) };
