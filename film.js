// The intro film. It is too big to carry in the installer, so the Room fetches it once from the maker's site, from the
// same place as its updates, and keeps it with its own records. The file has to match the fingerprint below or it is
// thrown away. Until it is here the page draws the flight live.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const NAME = 'intro_film-57c68dca.mp4', SHA256 = '57c68dca52e2120e3d4c0c7774d511167819cd15e2e00a0ad53c83c233249883', BYTES = 59592777;
const ADDRESS = 'https://santiago-innovations.com/the-room/updates/latest.json', AGAIN = [5, 60, 360];   // minutes until the next try
const allowed = url => /^https:\/\//i.test(url) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(url);

module.exports = ({ appDir, root, cfg }) => {
  const own = path.join(appDir, 'intro_film.mp4'), kept = path.join(root, 'room-data', NAME), part = kept + '.part';
  const address = cfg.updateUrl === undefined ? ADDRESS : String(cfg.updateUrl || '');   // updates off means nothing is fetched here either
  const file = () => fs.existsSync(own) ? own : kept;
  let busy = false, tries = 0;

  async function get() {
    if (busy || !address || fs.existsSync(file())) return;
    busy = true;
    let out = null;
    try {
      const url = new URL(NAME, address).href;
      if (!allowed(url)) throw new Error('the address must start with https');
      const res = await fetch(url, { signal: AbortSignal.timeout(3600000), redirect: 'follow' });
      if (!res.ok) throw new Error('the site answered ' + res.status);
      const sum = crypto.createHash('sha256'); let size = 0;
      fs.mkdirSync(path.dirname(part), { recursive: true });
      out = await fs.promises.open(part, 'w');
      for await (const piece of res.body) { size += piece.length; if (size > BYTES) throw new Error('the file is bigger than it should be'); sum.update(piece); await out.writeFile(piece); }
      await out.close(); out = null;
      if (size !== BYTES || sum.digest('hex') !== SHA256) throw new Error('the file does not match its fingerprint');
      fs.renameSync(part, kept);
      for (const f of fs.readdirSync(path.dirname(kept))) if (/^intro_film-[0-9a-f]{8}\.mp4$/.test(f) && f !== NAME) try { fs.rmSync(path.join(path.dirname(kept), f), { force: true }); } catch (x) {}   // an older film is no longer needed
      console.log('The intro film is here.');
    } catch (e) {
      if (out) await out.close().catch(() => {});
      try { fs.rmSync(part, { force: true }); } catch (x) {}
      console.log('The intro film was not fetched: ' + String(e.message || e) + '. The page draws the flight live.');
      if (tries < AGAIN.length) setTimeout(get, AGAIN[tries++] * 60000).unref();
    }
    busy = false;
  }
  return { file, start: () => setTimeout(get, 2000).unref() };
};
