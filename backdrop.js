// The page's background, made new by the table about once a day. Every mind offers one idea that fits what the
// table is working on (or the theme the owner typed), they vote, and the winner draws it. The owner decides what
// shows: pin one, skip today's, go back to an earlier one, ask for a new one, or turn the whole thing off.
'use strict';
const fs = require('fs'), path = require('path');
const DAY = 24 * 3600000, WAIT = 20 * 60000, DRAW_WAIT = 40 * 60000, MAX = 300000;

module.exports = function (d) {
  const DIR = path.join(d.DATA, 'backdrops'), S = () => { const s = d.settings; s.daily = s.daily || { on: true, theme: '', last: Date.now(), hist: [], current: '', pin: false }; s.daily.hist = s.daily.hist || []; return s.daily; };
  const seats = () => d.SEATS.filter(x => x.enabled !== false && !d.isOut(x.id));
  const note = (x, text) => { const z = d.seatState[x.id]; z.jobNotes = (z.jobNotes || []).concat(text); z.wake = true; };
  const go = () => { d.saveSettings(); d.saveSeats(); setTimeout(d.kick, 300); d.broadcast('backdrop', state()); };
  const about = () => S().theme ? 'The theme ' + d.CFG.you + ' set for this Room is: "' + S().theme + '". Stay inside it.' : 'It should fit what this table is working on right now, so a visitor could guess the work from the picture.';
  const RULES = 'It is the whole background of the page, behind the conversation. Make it a real picture, one somebody would stop and look at: full colour, light and shadow, depth, texture, a clear subject you can recognise at a glance. Do not make it faint: a nearly black screen with a few thin lines is a failure. The page puts its own dark glass behind every message, so you do not have to dim the picture for the text; only avoid large pure-white or glaring areas down the middle column where the conversation sits. It must fill a window of any size. No words, letters or numbers in it. It may move, slowly. Nothing loaded from the internet.';

  function start(force) {
    const s = S(), list = seats(); if (!list.length || s.run || (!force && (!s.on || s.pin))) return 'not now';
    const prev = s.hist.slice(-5).map(h => '"' + h.title + '"').join(', ');
    s.run = { phase: list.length > 1 ? 'ideas' : 'draw', at: Date.now(), ideas: {}, votes: {}, tried: [], artist: list.length > 1 ? '' : list[0].id };
    if (list.length > 1) for (const x of list) note(x, 'A small thing beside the work: today\'s background for ' + d.CFG.you + '\'s page. The table makes a new one about once a day. ' + about() + ' Offer ONE idea for the picture in a sentence or two, as a tag anywhere in your next message: [[bg-idea]]your idea[[/bg-idea]]. The table votes, and the winner draws it.' + (prev ? ' Recent ones, so today\'s is different: ' + prev + '.' : '') + ' Then carry on with your work.');
    else note(list[0], drawAsk(list[0], '', true));
    go(); return '';
  }
  const drawAsk = (x, idea, own) => (own ? 'A small thing beside the work: today\'s background for ' + d.CFG.you + '\'s page. You make a new one about once a day. ' + about() + ' Pick your own idea. ' : 'The table picked your idea for today\'s background: "' + idea + '". Draw it now. ')
    + RULES + '\n' + HOW;
  // how a drawing is handed in. The shader way comes first because the Room finishes it (glow, film tone, grain), which is what makes it look like a picture and not a diagram.
  const HOW = 'HOW TO HAND IT IN, best way first:\n'
    + '1. A shader scene (looks best). Write one GLSL function and nothing else: vec3 scene(vec2 uv, float t). uv is centred, y runs from -0.5 to 0.5 and x is wider by the window shape; t is seconds. Return colour in linear light, and go ABOVE 1.0 for anything that should glow: the Room adds the glow, film tone, grain and soft corners for you. Ready to call: hash(vec2), noise(vec2), fbm(vec2), noise3(vec3), fbm3(vec3), rot(angle), palette(t,a,b,c,d), sdCircle, sdBox, sdSphere, sdBox3, sdTorus, smin(a,b,k). You may add your own helper functions above scene(). Think like a painter with a light: a subject, a key light, falloff, atmosphere between the viewer and the subject, texture from fbm, depth by raymarching if you can. Flat rings and thin lines read as a diagram; avoid them. Send it as [[backdrop: a short title]] the GLSL [[/backdrop]]. If it does not compile you get the error back and fix it.\n'
    + '2. One complete web page that draws on a canvas with its own script, or one <svg> picture (viewBox="0 0 1600 900"), in the same tag.\n'
    + '3. If you can write files: save any of the above in your workshop (.glsl, .html or .svg) and answer [[backdrop: a short title | full path of the file]][[/backdrop]].\n'
    + 'Keep it under ' + Math.round(MAX / 1000) + ' KB. Take care over it: ' + d.CFG.you + ' looks at this all day.';
  function idea(seat, text) { const s = S(), r = s.run; text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 400); if (!r || r.phase !== 'ideas' || !text) return; r.ideas[seat.id] = text; d.saveSettings(); step(); }
  function vote(seat, n) { const s = S(), r = s.run; if (!r || r.phase !== 'vote') return; const pick = r.order[(+n || 0) - 1]; if (!pick) return; r.votes[seat.id] = pick; d.saveSettings(); step(); }
  function toDraw() { const s = S(), r = s.run, tally = {}; for (const v of Object.values(r.votes)) tally[v] = (tally[v] || 0) + 1;
    const order = (r.order || Object.keys(r.ideas)).filter(id => !r.tried.includes(id) && seats().some(x => x.id === id)).sort((a, b) => (tally[b] || 0) - (tally[a] || 0));
    if (!order.length) { delete s.run; s.last = Date.now(); return go(); }
    r.phase = 'draw'; r.artist = order[0]; r.tried.push(order[0]); r.at = Date.now(); const x = d.SEATS.find(y => y.id === order[0]); note(x, drawAsk(x, r.ideas[x.id], false)); go(); }
  function step() {
    const s = S(), r = s.run; if (!r) return; const list = seats(), late = Date.now() - r.at;
    if (r.phase === 'ideas') { const n = Object.keys(r.ideas).length; if (!(n && (list.every(x => r.ideas[x.id]) || late > WAIT))) { if (!n && late > 3 * WAIT) { delete s.run; s.last = Date.now(); d.saveSettings(); } return; }
      r.order = Object.keys(r.ideas); if (r.order.length === 1) return toDraw();
      r.phase = 'vote'; r.at = Date.now(); const lines = r.order.map((id, i) => (i + 1) + '. ' + d.seatName(d.SEATS.find(y => y.id === id) || { id }) + ': ' + r.ideas[id]).join('\n');
      for (const x of list) note(x, 'The ideas for today\'s background:\n' + lines + '\nVote for the one you would most want to see drawn, not your own, with a tag in your next message: [[bg-vote: number]]. No discussion needed. Then carry on with your work.'); return go(); }
    if (r.phase === 'vote') { if (list.every(x => r.votes[x.id]) || late > WAIT) toDraw(); return; }
    if (r.phase === 'draw' && late > DRAW_WAIT) toDraw();
  }
  // a mind's drawing comes in: an <svg>, a whole page, or the path of a file it wrote
  function drawn(seat, head, body) {
    const s = S(), r = s.run; if (!r || r.phase !== 'draw' || r.artist !== seat.id) return 'There is no background waiting for you to draw right now, so that one was not used.';
    let [title, file] = String(head || '').split('|').map(x => x.trim()), src = String(body || '').trim();
    if (file) { try { const f = path.resolve(file.replace(/^"|"$/g, '')); if (!/\.(html?|svg|glsl|frag|txt)$/i.test(f)) return 'The background file has to end in .glsl, .html or .svg.'; if (fs.statSync(f).size > MAX) return 'That file is over ' + Math.round(MAX / 1000) + ' KB. Make it smaller and send the tag again.'; src = fs.readFileSync(f, 'utf8'); } catch (e) { return 'The background file could not be read: ' + String(file).slice(0, 160) + '. Check the path and send the tag again.'; } }
    src = src.replace(/^```[a-z]*\s*|\s*```$/g, '').trim();
    if (src.length > MAX) return 'That drawing is over ' + Math.round(MAX / 1000) + ' KB. Make it smaller and send the tag again.';
    const shader = /vec3\s+scene\s*\(/.test(src) && !/<html[\s>]|<svg[\s>]|<script[\s>]/i.test(src);
    if (shader && /<\/script/i.test(src)) return 'A shader scene cannot contain a script tag.';
    if (!shader && !/<svg[\s>]|<canvas[\s>]|<html[\s>]|<body[\s>]|<script[\s>]/i.test(src)) return 'That was not a drawing: send one <svg> picture or one complete web page between [[backdrop: title]] and [[/backdrop]].';
    const page = shader ? fs.readFileSync(path.join(__dirname, 'backdrop_frame.html'), 'utf8').replace('/*SCENE*/', () => src) : /<html[\s>]|<!doctype/i.test(src) ? src : '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#03050a;overflow:hidden}svg,canvas{position:fixed;left:0;top:0;width:100vw;height:100vh;display:block}</style></head><body>' + (/^<svg/i.test(src) ? src.replace(/<svg\b(?![^>]*preserveAspectRatio)/i, '<svg preserveAspectRatio="xMidYMid slice"') : src) + '</body></html>';
    const id = new Date().toISOString().slice(0, 10) + '-' + Date.now().toString(36); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, id + '.html'), page);
    title = String(title || 'Untitled').replace(/[<>&"\\\x00-\x1f]/g, '').slice(0, 60);
    s.hist.push({ id, title, shader, tries: (r.fixes || 0), by: seat.id, byName: d.seatName(seat), idea: r.ideas[seat.id] || '', at: Date.now(), theme: s.theme || '' }); if (s.hist.length > 400) s.hist.shift();
    if (!s.pin) s.current = id; s.last = Date.now(); delete s.run; go();
    d.sys('Today\'s background is by ' + d.seatName(seat) + ': "' + title + '".' + (s.pin ? ' A pinned one is showing, so it waits under Background until you pick it.' : ' The Background button at the top lets you pin it, skip it or go back to an earlier one.'));
    return '';
  }
  const state = () => { const s = S(); return { on: s.on !== false, theme: s.theme || '', current: s.current || '', pin: !!s.pin, seats: seats().map(x => ({ id: x.id, name: d.seatName(x) })), making: s.run ? s.run.phase : '', artist: s.run && s.run.artist ? d.seatName(d.SEATS.find(y => y.id === s.run.artist) || { id: s.run.artist }) : '', next: s.on !== false && !s.pin && !s.run ? (s.last || 0) + DAY : 0, hist: s.hist.slice(-60).reverse().map(h => ({ id: h.id, title: h.title, by: h.byName, byId: h.by, at: h.at, idea: h.idea, bad: !!h.failed })) }; };
  function set(b) { const s = S();
    if (b.on !== undefined) s.on = !!b.on;
    if (b.theme !== undefined) s.theme = String(b.theme || '').replace(/[<>\x00-\x1f]/g, ' ').trim().slice(0, 200);
    if (b.show !== undefined) { s.current = b.show && s.hist.some(h => h.id === b.show) ? b.show : ''; if (b.pin === undefined) s.pin = !!s.current && s.pin; }
    if (b.pin !== undefined) s.pin = !!b.pin;
    if (b.skip) { s.current = ''; s.pin = false; }
    if (b.redo !== undefined) { const h = s.hist.find(x => x.id === s.current) || s.hist[s.hist.length - 1], own = h && d.SEATS.find(y => y.id === h.by), x = b.by ? d.SEATS.find(y => y.id === b.by) : own, other = !!(x && h && x.id !== h.by), say = String(b.redo || '').replace(/[<>\x00-\x1f]/g, ' ').trim().slice(0, 600);
      if (!x || x.enabled === false || d.isOut(x.id)) return Object.assign({ err: (x ? d.seatName(x) : 'That mind') + ' is not at the table right now. Pick someone else.' }, state());
      s.run = { phase: 'draw', at: Date.now(), ideas: { [x.id]: h.idea || h.title }, votes: {}, tried: [x.id], artist: x.id, order: [x.id] };
      note(x, (other ? d.CFG.you + ' looked at ' + d.seatName(own || { id: h.by }) + '\'s background "' + h.title + '" and asks YOU to draw it instead.' : d.CFG.you + ' looked at your background "' + h.title + '" and wants it redrawn.') + (say ? ' In ' + d.CFG.you + '\'s words: "' + say + '".' : '') + ' Same idea' + (h.idea ? ' ("' + h.idea + '")' : '') + ', drawn again from scratch with that in mind. ' + RULES + '\n' + HOW); go(); return Object.assign({ err: '' }, state()); }
    if (b.remove) { const i = s.hist.findIndex(h => h.id === b.remove); if (i >= 0) { s.hist.splice(i, 1); try { fs.rmSync(path.join(DIR, b.remove + '.html'), { force: true }); } catch (e) {} if (s.current === b.remove) { s.current = ''; s.pin = false; } } }
    d.saveSettings(); d.broadcast('backdrop', state()); let err = ''; if (b.now) { if (s.run) delete s.run; err = start(true); } return Object.assign({ err: err || '' }, state()); }
  // the page reports that a shader did not compile or draw: the artist gets the error and fixes it, up to three times; meanwhile the earlier picture shows
  // a card that is out of memory or has no WebGL2 is not the artist's mistake: the picture stays, the page tries it again later
  const CARD = /graphics error \d|has no WebGL2|graphics card dropped/;
  function failed(id, log) { if (CARD.test(String(log || ''))) return; const s = S(), i = s.hist.findIndex(h => h.id === id); if (i < 0 || s.run) return; const h = s.hist[i], x = d.SEATS.find(y => y.id === h.by); if (!h.shader || h.failed) return; h.failed = true;
    if (s.current === id) s.current = (s.hist.filter(h => !h.failed).pop() || {}).id || '';   // it stays in the list, marked, and its file is kept
    if (x && x.enabled !== false && !d.isOut(x.id) && (h.tries || 0) < 3) { s.run = { phase: 'draw', at: Date.now(), ideas: { [x.id]: h.idea || h.title }, votes: {}, tried: [x.id], artist: x.id, order: [x.id], fixes: (h.tries || 0) + 1 }; note(x, 'Your background "' + h.title + '" did not run in the page. The error was:\n' + String(log || '').slice(0, 1500) + '\nLine numbers count from the first line of what you sent. Fix it and send the whole scene again with [[backdrop: ' + h.title + ']] ... [[/backdrop]].'); }
    go(); }
  // a shader drawing is always shown in today's frame, so one saved long ago also slows down and fits itself to a small card
  // Any other drawing (an SVG, or a page with its own script) gets this put in front as it is sent out: when the Room's page has
  // been left alone, moving pictures stand still and a script draws four times a second.
  const REST = '<script>(function(){var slow=false,stop=false,wait=[],held=[],R=window.requestAnimationFrame.bind(window),C=window.cancelAnimationFrame.bind(window);'
    + 'window.requestAnimationFrame=function(f){if(stop){var n=-1e9-wait.length;wait.push([n,f]);return n}return slow?-setTimeout(function(){R(f)},250):R(f)};window.cancelAnimationFrame=function(i){i<=-1e9?wait=wait.map(function(w){return w[0]===i?[0]:w}):i<0?clearTimeout(-i):C(i)};'
    + 'addEventListener("message",function(e){if(e.source!==parent||!e.data||typeof e.data!=="object"||!("bdcalm" in e.data))return;var s=!!e.data.bdcalm,h=+e.data.bdcalm>2;if(stop&&!h){stop=false;wait.forEach(function(w){if(w[1])R(w[1])});wait=[]}stop=h;if(s===slow)return;slow=s;try{if(s){held=document.getAnimations().filter(function(a){return a.playState==="running"});held.forEach(function(a){a.pause()})}else{held.forEach(function(a){a.play()});held=[]}}catch(x){}'
    + '[].forEach.call(document.querySelectorAll("svg"),function(v){try{s?v.pauseAnimations():v.unpauseAnimations()}catch(x){}})})})()</script>';
  const calmed = t => { const m = t.match(/<head[^>]*>/i) || t.match(/<html[^>]*>/i) || t.match(/<!doctype[^>]*>/i), i = m ? m.index + m[0].length : 0; return t.slice(0, i) + REST + t.slice(i); };
  const page = f => { const t = fs.readFileSync(f, 'utf8'), m = t.match(/<script id="scene" type="x-shader\/x-fragment">([\s\S]*?)<\/script>/); return m ? fs.readFileSync(path.join(__dirname, 'backdrop_frame.html'), 'utf8').replace('/*SCENE*/', () => m[1]) : calmed(t); };
  const file = id => { const f = path.join(DIR, String(id).replace(/[^\w-]/g, '') + '.html'); return fs.existsSync(f) ? f : ''; };
  setInterval(() => { try { const s = S(); if (s.run) step(); else if (s.on !== false && !s.pin && Date.now() - (s.last || 0) > DAY && d.ready()) start(); } catch (e) {} }, 60000);
  return { start, idea, vote, drawn, state, set, file, page, failed };
};
