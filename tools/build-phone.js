// Builds public/phone.html: the whole game in one file that runs on a phone with no laptop.
// Run from the project folder:  node tools/build-phone.js
// Re-run it after changing server.js, public/index.html, cards/ or phone/.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const noClose = s => s.split('</' + 'script').join('<\\/script');

// Game rules: the same code the laptop server runs.
const server = read('server.js');
const logic = server.slice(server.indexOf('// ---------- card definitions'), server.indexOf('// ---------- HTTP')); // rules plus Card Studio saving
if (logic.length < 1000) throw new Error('Could not find the game logic in server.js');

// Cards, with their art built in so nothing has to be downloaded.
const uri = f => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(ROOT, f)).toString('base64');
const cards = JSON.parse(read('cards/cards.json'));
for (const c of cards) {
  const poster = `cards/art/poster-${c.id}.svg`; // poster card style, only while the card keeps its own art
  if (c.image && fs.existsSync(path.join(ROOT, poster)) && fs.existsSync(path.join(ROOT, c.image))) c.poster = uri(poster);
  if (c.image && fs.existsSync(path.join(ROOT, c.image))) c.image = uri(c.image);
}
const engine = read('phone/engine-shim.js').replace('/*LOGIC*/', () => logic);

const html = read('public/index.html');
const head = html.slice(html.indexOf('<head>') + 6, html.indexOf('</head>'))
  .replace('href="/manifest.webmanifest"', 'href="phone.webmanifest"')
  .replace('href="/icon.svg"', `href="${uri('public/icon.svg')}"`);
let body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'))
  .replace('<script src="/sound.js"></script>', () => `<script>${noClose(read('public/sound.js'))}</script>`); // music and sound effects, built in
body = body.split("url('cards/art/card-back.svg')").join(`url('${uri('cards/art/card-back.svg')}')`);
const headOut = head.split("url('cards/art/card-back.svg')").join(`url('${uri('cards/art/card-back.svg')}')`);

const out = `<!doctype html>
<html lang="en">
<head>${headOut}</head>
<body>
<script>
// ---- Deck Builder, phone version. Built by tools/build-phone.js; edit the source files, not this one. ----
(function () {
const CARDS_JSON = ${JSON.stringify(JSON.stringify(cards))};
const EFFECTS_JSON = ${JSON.stringify(read('cards/effects.json'))};
${noClose(engine)}
})();
</script>
${body}
<script>${noClose(read('public/qrcode.js'))}</script>
<script>${noClose(read('phone/jsQR.js'))}</script>
<script>${noClose(read('phone/ui.js'))}</script>
</body>
</html>
`;
fs.writeFileSync(path.join(ROOT, 'public', 'phone.html'), out);
// Apes Together Strong as its own installable app: the same page with its own name, icon and manifest.
const apes = out.replace('href="phone.webmanifest"', 'href="apes-phone.webmanifest"')
  .replace(`href="${uri('public/icon.svg')}"`, `href="${uri('public/apes-icon.svg')}"`)
  .replace('<title>Deck Builder</title>', '<title>Apes Together Strong</title>')
  .replace('<body>\n', '<body>\n<script>window.__APES__ = true;</script>\n');
fs.writeFileSync(path.join(ROOT, 'public', 'apes.html'), apes);
// Card Studio on the phone: the card maker page with the same in-phone game engine underneath.
const maker = read('public/maker.html');
const engineScript = `<script>
(function () {
const CARDS_JSON = ${JSON.stringify(JSON.stringify(cards.map(({ poster, ...c }) => c)))}; // the studio shows the classic frame, so no posters
const EFFECTS_JSON = ${JSON.stringify(read('cards/effects.json'))};
${noClose(engine)}
})();
window.__HOME__ = 'phone.html';
</script>`;
const inline = f => `<script>${noClose(read('public/' + f))}</script>`; // the Card Creator's drawing kit, built in
const studio = maker.replace('<body>', '<body>\n' + engineScript)
  .replace('<script src="/artkit.js"></script>', () => inline('artkit.js'))
  .replace('<script src="/creator.js"></script>', () => inline('creator.js'))
  .replace('<script src="/sound.js"></script>', () => inline('sound.js'))
  .replace('<script src="/sound-studio.js"></script>', () => inline('sound-studio.js'))
  .split("url('cards/art/card-back.svg')").join(`url('${uri('cards/art/card-back.svg')}')`);
fs.writeFileSync(path.join(ROOT, 'public', 'phone-studio.html'), studio);
console.log('Wrote public/phone.html (' + Math.round(out.length / 1024) + ' KB)');
