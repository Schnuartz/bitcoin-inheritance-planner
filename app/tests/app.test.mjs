// Unit tests for the security relevant parts of the app.
//
// The app has no bundler: the code lives in classic browser scripts. These tests cut the relevant pieces out of the
// real source files (so they always test what ships) and run them in Node, which has the same Web Crypto API.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, '..');
const read = (...p) => readFileSync(join(appRoot, ...p), 'utf8');

// Returns the part of `src` from the first match of `from` up to (not including) the first match of `to` after it.
function slice(src, from, to) {
  const a = src.indexOf(from);
  assert.ok(a >= 0, 'start marker not found: ' + from);
  const b = src.indexOf(to, a);
  assert.ok(b > a, 'end marker not found: ' + to);
  return src.slice(a, b);
}

test('diagram keeps derived wallets on the same row across seed groups and different card heights',()=>{
  const source=read('..','diagram.js');
  const layout=new Function(slice(source,'function overviewPositions','function overview(g,printLayout)')+'\nreturn overviewPositions;')();
  const nodes=[
    {id:'seed-0',kind:'seed',layer:0}, {id:'seed-1',kind:'seed',layer:0},
    {id:'derived-a',kind:'derived',layer:1,derivationIndex:'11'}, {id:'sw-a',kind:'software',layer:2},
    {id:'derived-b',kind:'derived',layer:1,derivationIndex:'2'}, {id:'sw-b',kind:'software',layer:2},
    {id:'backup-a',kind:'backup',layer:1},
    {id:'derived-c',kind:'derived',layer:1,derivationIndex:'0'}, {id:'sw-c',kind:'software',layer:2},
    {id:'cosigner',kind:'cosigner',layer:1}, {id:'ms',kind:'multisig',layer:2}, {id:'desc',kind:'descriptor',layer:3},
    {id:'exchange-0',kind:'exchange',layer:3}, {id:'pwm',kind:'storage',layer:3}
  ];
  const edges=[['seed-0','derived-a'],['seed-0','derived-b'],['derived-a','sw-a'],['derived-b','sw-b'],
    ['seed-0','backup-a'],['seed-1','derived-c'],['derived-c','sw-c'],['cosigner','ms'],['ms','desc']]
    .map(([from,to])=>({from,to}));
  const heights=Object.fromEntries(nodes.map((n,i)=>[n.id,70+i*9]));
  const byId=Object.fromEntries(nodes.map(n=>[n.id,n]));
  const positions=layout({nodes,edges,byId},{},80,heights);
  const center=id=>positions[id].y+positions[id].h/2;
  for(const [a,b] of [['derived-a','sw-a'],['derived-b','sw-b'],['derived-c','sw-c'],['cosigner','ms'],['ms','desc']]){
    assert.equal(center(a),center(b));
  }
  assert.equal(positions['seed-0'].y+positions['seed-0'].h/4,center('derived-b'));
  assert.ok(center('derived-b')<center('derived-a'),'numeric derivation index determines row order');
  assert.ok(center('derived-a')<center('backup-a')&&center('backup-a')<center('derived-c'));
  assert.equal(positions['exchange-0'].y,80,'independent cards use the free space at the top right');
  assert.ok(positions.pwm.y+positions.pwm.h<=positions.desc.y,'storage cards are above linked descriptors');
  for(let layer=0;layer<4;layer++){
    const cards=Object.values(positions).filter(p=>p.layer===layer).sort((a,b)=>a.y-b.y);
    for(let i=1;i<cards.length;i++)assert.ok(cards[i].y>=cards[i-1].y+cards[i-1].h+44);
  }
});

/* ---------- Plan import (index.html) ---------- */
function loadImport() {
  const html = read('..', 'index.html');
  const code =
    slice(html, 'var ADDR_TYPES', 'var ADDR_DEFAULT') + 'var ADDR_DEFAULT = "x";\n' +
    slice(html, 'var LIANA_MAX_TIMELOCK_BLOCKS', '// Seed-Phrase- / Passphrase-') +
    slice(html, 'var IMPORT_MAX_ITEMS', 'function applyLoadedState');
  return new Function(code + '\nreturn {normalizeLoadedState: normalizeLoadedState, defaultState: defaultState};')();
}

test('exchange notes survive plan import and remain optional for existing plans',()=>{
  const {normalizeLoadedState}=loadImport();
  const notes=['Savings plan','Separate account'];
  assert.deepEqual(normalizeLoadedState({ex:{count:2,names:['Bitvavo','Kraken'],notes}}).ex.notes,notes);
  assert.deepEqual(normalizeLoadedState({ex:{count:2,names:['Bitvavo','Kraken']}}).ex.notes,[]);
  assert.deepEqual(normalizeLoadedState({ex:{count:2,notes:['Savings plan',{invalid:true}]}}).ex.notes,['Savings plan','']);
});

test('chapter tooltip summaries show selected hardware and named seed phrases',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function chapterProgressDetail','function screens');
  const state={devices:[{model:'Specter Shield (Metal)',companions:[{app:'Specter Desktop'}]}],
    seeds:[{name:'Cold vault'}],addrTypes:[],sw:{pc:0,phone:0},ex:{count:0},multisigs:[],lianaWallets:[],contacts:[]};
  const api=new Function('state','deviceModelName','companionAppName','swModelName','exDisplayName','tr',code+'\nreturn chapterProgressDetail;')(
    state,device=>device.model,companion=>companion.app,()=>'',()=>'',(de)=>de);
  assert.equal(api({k:'dev',i:0}),'Specter Shield (Metal) · Specter Desktop');
  assert.equal(api({k:'seed',i:0}),'Cold vault');
  state.seeds[0].name='Changed vault';
  assert.equal(api({k:'seed',i:0}),'Changed vault','tooltip text reads the latest state at hover time');
});

test('import: a hostile plan is forced into the expected shape', () => {
  const { normalizeLoadedState } = loadImport();
  const evil = JSON.parse(JSON.stringify({
    seeds: 'not a list',
    devices: [{ model: 5, smartcards: '3', companions: 'x' }, 7, null, ['a']],
    multisigs: [{ m: '2', n: 3, seeds: 'bad', cosigners: { a: 1 } }],
    contacts: 42,
    sw: 'oops',
    offline: 'yes',
  }));
  const raw = JSON.parse('{"__proto__": {"polluted": true}, "seeds": [{"backups": "bad", "wallet": 3, "pp": {}}]}');
  const out = normalizeLoadedState(evil);
  assert.ok(Array.isArray(out.seeds) && out.seeds.length === 0);
  assert.equal(out.devices.length, 1, 'only object entries survive');
  assert.equal(out.devices[0].model, '5', 'numbers in string fields are converted');
  assert.equal(out.devices[0].smartcards, 3, 'numeric strings in number fields are converted');
  assert.ok(Array.isArray(out.devices[0].companions));
  assert.ok(Array.isArray(out.multisigs[0].seeds) && Array.isArray(out.multisigs[0].cosigners));
  assert.equal(out.multisigs[0].m, 2);
  assert.ok(Array.isArray(out.contacts) && out.contacts.length === 0);
  assert.equal(typeof out.sw, 'object');
  assert.equal(out.offline, false);

  const out2 = normalizeLoadedState(raw);
  assert.equal(({}).polluted, undefined, 'Object.prototype must stay clean');
  assert.equal(out2.polluted, undefined);
  assert.ok(Array.isArray(out2.seeds[0].backups) && Array.isArray(out2.seeds[0].pp));
  assert.equal(typeof out2.seeds[0].wallet, 'object');
});

test('import: list sizes are capped and non-objects are rejected', () => {
  const { normalizeLoadedState } = loadImport();
  const many = { devices: Array.from({ length: 5000 }, () => ({ model: 'x' })) };
  assert.equal(normalizeLoadedState(many).devices.length, 200);
  assert.deepEqual(Object.keys(normalizeLoadedState(null)).sort(), Object.keys(normalizeLoadedState({})).sort());
  assert.deepEqual(Object.keys(normalizeLoadedState([1, 2])).sort(), Object.keys(normalizeLoadedState({})).sort());
});

test('cold seed BIP85 metadata preserves source, index and supported BIP39 word lengths',()=>{
  const {normalizeLoadedState}=loadImport();
  const out=normalizeLoadedState({seeds:[
    {name:'Parent seed'},
    {name:'Derived 18 words',bip85Derived:true,bip85Source:'0',bip85Index:'7',bip85Words:'18'},
    {name:'Invalid self source',bip85Derived:true,bip85Source:'2',bip85Words:15},
    {name:'Invalid source',bip85Derived:true,bip85Source:'99',bip85Words:99}
  ]});
  assert.equal(out.seeds[1].bip85Source,'0');assert.equal(out.seeds[1].bip85Index,'7');assert.equal(out.seeds[1].bip85Words,18);
  assert.equal(out.seeds[2].bip85Source,'');assert.equal(out.seeds[2].bip85Words,15);
  assert.equal(out.seeds[3].bip85Source,'');assert.equal(out.seeds[3].bip85Words,12,'unsupported word counts fall back safely');
});

test('cold seed page exposes BIP85 source, index and word count controls',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function seedB85Block','function renderBackup');
  const state={seeds:[{name:'Parent seed'},{name:'Child seed',bip85Derived:true,bip85Source:'0',bip85Index:'7',bip85Words:18}]};
  const api=new Function('state','tr','L','esc','render','seedName',code+'\nreturn {seedB85Block,toggleSeedB85,setSeedB85Source,setSeedB85Index,setSeedB85Words};')(
    state,(de)=>de,key=>key,value=>String(value),()=>{},index=>state.seeds[index].name);
  const block=api.seedB85Block(1);
  assert.match(block,/Parent seed/);assert.match(block,/value="7"/);assert.match(block,/value="18" selected/);
  assert.match(block,/value="12"/);assert.match(block,/value="15"/);assert.match(block,/value="21"/);assert.match(block,/value="24"/);
  api.setSeedB85Source(1,'0');api.setSeedB85Index(1,'9');api.setSeedB85Words(1,'24');
  assert.equal(state.seeds[1].bip85Source,'0');assert.equal(state.seeds[1].bip85Index,'9');assert.equal(state.seeds[1].bip85Words,24);
  api.toggleSeedB85(1);assert.equal(state.seeds[1].bip85Derived,false);
});

test('fingerprint rings stay stable and descriptor owners include standard and passphrase wallets',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function seedName(i)','function newDevice');
  const state={seeds:[
    {name:'Vault seed',wallet:{fp:'A1B2C3D4'},pp:[{fp:'11223344'}]},
    {name:'Travel seed',wallet:{fp:'A1B2C3D4'},pp:[]}
  ]};
  const api=new Function('state','LANG','tr','isValidFingerprint',code+'\nreturn {fingerprintRingColor,fingerprintWalletLabels};')(
    state,'de',(de)=>de,value=>/^[0-9A-F]{8}$/.test(value));
  assert.equal(api.fingerprintRingColor('a1b2c3d4'),api.fingerprintRingColor('A1B2C3D4'));
  assert.deepEqual(api.fingerprintWalletLabels('A1B2C3D4'),['Vault seed','Travel seed']);
  assert.deepEqual(api.fingerprintWalletLabels('11223344'),['Vault seed · Passphrase-Wallet #1']);
  assert.deepEqual(api.fingerprintWalletLabels('FFFFFFFF'),[]);
});

/* ---------- Plan file encryption (index.html) ---------- */
function loadFileCrypto() {
  const html = read('..', 'index.html');
  const code = slice(html, 'var PBKDF2_ITER', '// ---- Passwort-Modal');
  const fn = new Function('state', code + '\nreturn {encryptState: encryptState, decryptState: decryptState, iterationsFor: iterationsFor, PBKDF2_ITER: PBKDF2_ITER};');
  return fn({ hello: 'plan' });
}

test('plan file: new files use 600k rounds and round-trip', async () => {
  const c = loadFileCrypto();
  const env = await c.encryptState('a long test password');
  assert.equal(env.iterations, 600000);
  assert.deepEqual(await c.decryptState('a long test password', env), { hello: 'plan' });
  await assert.rejects(c.decryptState('wrong password', env));
});

test('plan file: files from older versions (210k rounds) still open', async () => {
  const c = loadFileCrypto();
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey('raw', enc.encode('old password 1'), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ old: true })));
  const b64 = (u8) => Buffer.from(u8).toString('base64');
  const env = { enc: 'AES-GCM', iterations: 210000, salt: b64(salt), iv: b64(iv), ciphertext: b64(new Uint8Array(ct)) };
  assert.deepEqual(await c.decryptState('old password 1', env), { old: true });
});

test('plan file: crafted iteration counts are bounded', () => {
  const c = loadFileCrypto();
  assert.equal(c.iterationsFor({ iterations: 1e12 }), 210000);
  assert.equal(c.iterationsFor({ iterations: 5 }), 210000);
  assert.equal(c.iterationsFor({ iterations: 'x' }), 210000);
  assert.equal(c.iterationsFor({ iterations: 600000 }), 600000);
});

/* ---------- Password key handling (app-shell.js) ---------- */
function loadShellCrypto() {
  const src = read('src', 'app-shell.js');
  const code = slice(src, 'var te = new TextEncoder()', 'function loadJson(key)');
  return new Function(code + '\nreturn {encBytes: encBytes, decBytes: decBytes, deriveKek: deriveKek, importDek: importDek, unwrapDek: unwrapDek, b64e: b64e, b64d: b64d};')();
}

test('password: the data key is not extractable and survives wrap and unwrap', async () => {
  const s = loadShellCrypto();
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const dek = await s.importDek(raw);
  assert.equal(dek.extractable, false);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const kek = await s.deriveKek('12345678', salt, 1000);
  const wrapped = await s.encBytes(kek, raw);
  const data = await s.encBytes(dek, new TextEncoder().encode('secret plan'));

  const again = await s.unwrapDek(wrapped, await s.deriveKek('12345678', salt, 1000));
  assert.equal(again.extractable, false);
  assert.equal(new TextDecoder().decode(await s.decBytes(again, data)), 'secret plan');
  await assert.rejects(s.unwrapDek(wrapped, await s.deriveKek('87654321', salt, 1000)), 'wrong password must fail');
});

test('password: changing the password keeps the same data key', async () => {
  const s = loadShellCrypto();
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const dek = await s.importDek(raw);
  const salt1 = crypto.getRandomValues(new Uint8Array(16)), salt2 = crypto.getRandomValues(new Uint8Array(16));
  const wrapped1 = await s.encBytes(await s.deriveKek('11111111', salt1, 1000), raw);
  // same steps as changePassword: decrypt with the old password key, wrap with the new one
  const raw2 = await s.decBytes(await s.deriveKek('11111111', salt1, 1000), wrapped1);
  const wrapped2 = await s.encBytes(await s.deriveKek('22222222', salt2, 1000), raw2);
  const data = await s.encBytes(dek, new TextEncoder().encode('kept'));
  const dek2 = await s.unwrapDek(wrapped2, await s.deriveKek('22222222', salt2, 1000));
  assert.equal(new TextDecoder().decode(await s.decBytes(dek2, data)), 'kept');
});

/* ---------- Backup text (app-shell.js) ---------- */
function loadPack() {
  const src = read('src', 'app-shell.js');
  const code = slice(src, 'var te = new TextEncoder()', 'function parseEnc') + slice(src, 'var BACKUP_NOTE_LIMIT', 'function copyText(text)');
  return new Function(code + '\nreturn {packText: packText, unpackText: unpackText};')();
}

test('backup text: round trip', async () => {
  const p = loadPack();
  const text = JSON.stringify({ a: 'äöü', b: [1, 2, 3] });
  assert.equal(await p.unpackText(await p.packText(text)), text);
});

test('backup text: gzip bombs and oversized input are refused', async () => {
  const p = loadPack();
  const bomb = await p.packText('0'.repeat(20 * 1024 * 1024));
  assert.ok(bomb.length < 100000, 'the bomb itself is small');
  await assert.rejects(p.unpackText(bomb), /too-large/);
  await assert.rejects(p.unpackText('x'.repeat(4000000)), /too-large/);
});

/* ---------- Checklist and calendar (planner-extras.js) ---------- */
function loadExtras(state, applyLoadedState) {
  const win = { Capacitor: undefined };
  if(typeof applyLoadedState==='function')win.applyLoadedState=applyLoadedState;
  const fn = new Function('window', 'document', 'state', read('src', 'planner-extras.js'));
  fn(win, { documentElement: { classList: { add() {} } } }, state);
  return typeof applyLoadedState==='function'?win:win.PX;
}
const emptyState = () => ({ devices: [], seeds: [], ex: { count: 0 }, pwm: { use: null }, multisigs: [], lianaWallets: [], timelock: {}, dig: {}, reminder: { on: true, date: '2027-03-01', time: '10:00' } });

test('planner extras preserves the source JSON filename while sanitizing a loaded plan',()=>{
  let received;
  const win=loadExtras(emptyState(),(loaded,filename)=>{received={loaded,filename};});
  win.applyLoadedState({seeds:[],devices:[]},'inheritance-review.json');
  assert.equal(received.filename,'inheritance-review.json');
  assert.deepEqual(received.loaded.seeds,[]);
});

test('checklist state: unsafe ids and prototype keys are removed', () => {
  const PX = loadExtras(emptyState());
  const dirty = JSON.parse('{"__proto__": {"x": 1}, "constructor": 1, "checkCustom": {"add": [{"id": "x\');alert(1);(\'", "t": "bad"}, {"id": "u1ok", "t": "' + 'a'.repeat(500) + '"}, {"id": 5, "t": "n"}], "removed": ["fine-1", "a b", "x\');//"]}}');
  const clean = PX.sanitizeState(dirty);
  assert.equal(clean.constructor, Object);
  assert.deepEqual(clean.checkCustom.add.map((a) => a.id), ['u1ok']);
  assert.equal(clean.checkCustom.add[0].t.length, 140);
  assert.deepEqual(clean.checkCustom.removed, ['fine-1']);
  assert.deepEqual(PX.sanitizeState('x'), {});
  assert.deepEqual(PX.sanitizeState([1]), {});
});

test('calendar entry carries no plan details', () => {
  const st = emptyState();
  st.seeds = [{ name: 'Tresor Bank Mueller', backups: [{ type: 'metal', bagNo: '4711' }], passphrases: 0 }];
  const PX = loadExtras(st);
  PX.host.planName = () => 'Erbe fuer Familie Mueller';
  const ics = PX.buildIcs({ date: '2027-03-01', time: '10:00', planNo: 2, planId: 'abc' });
  assert.ok(ics.includes('BEGIN:VEVENT'));
  assert.ok(!/Tresor|Mueller|4711|Familie/.test(ics), 'no plan details in the calendar file');
  assert.ok(/SUMMARY:.*Plan 2/.test(ics), 'plans are told apart by number only');
  const first = PX.buildIcs({ date: '2027-03-01', time: '10:00', planNo: 1, planId: 'abc' });
  assert.ok(!/Plan 1/.test(first));
});

test('password: new passwords require at least 10 characters', () => {
  const src = read('src', 'app-shell.js');
  assert.match(src, /PW_MIN_NEW = 10/);
  assert.match(src, /PW_MAX = 128/);
  assert.match(src, /PW_ITER = 600000/);
  assert.ok(!src.includes('PIN_MIN_NEW'), 'old PIN constant must be gone');
  assert.ok(!src.includes('pinPad('), 'old numeric keypad must be gone');
});

test('password prompt captures the submitted value and offers a visible cancel button', () => {
  const src = read('src', 'app-shell.js');
  assert.match(src, /var submitted = inp\.value;/);
  assert.match(src, /inp\.disabled = on/);
  assert.match(src, /id="px-pw-cancel"/);
  assert.match(src, /pw-cancel/);
});

/* ---------- Backup encryption (app-shell.js) ---------- */
function loadBackupCrypto() {
  const src = read('src', 'app-shell.js');
  const code =
    'var PW_ITER = 600000;\n' +
    slice(src, 'var te = new TextEncoder()', 'function loadJson(key)') +
    slice(src, 'var clipTimer = null;', 'function backupToManager(){');
  return new Function(code + '\nreturn {encryptPayload: encryptPayload};')();
}

test('backup: payload is encrypted with AES-GCM and opens with the plan decryptor', async () => {
  const c = loadBackupCrypto();
  const env = await c.encryptPayload('a long backup password', { state: { hello: 'plan' } });
  assert.equal(env.enc, 'AES-GCM');
  assert.equal(env.kdf, 'PBKDF2-SHA256');
  assert.equal(env.iterations, 600000);
  const file = loadFileCrypto();
  assert.deepEqual(await file.decryptState('a long backup password', env), { state: { hello: 'plan' } });
  await assert.rejects(file.decryptState('wrong password', env));
});

test('backup: the encrypted envelope does not expose the plan structure', async () => {
  const c = loadBackupCrypto();
  const env = await c.encryptPayload('a long backup password', { state: { hello: 'plan' } });
  assert.ok(!JSON.stringify(env).includes('hello'), 'payload is not readable without the password');
});

/* ---------- Secret guard (index.html) ---------- */
function loadSecretGuard() {
  const html = read('..', 'index.html');
  const code = slice(html, 'var BIP39_WORDS', 'function stateHasSecret');
  return new Function(code + '\nreturn {looksLikeSecret: looksLikeSecret};')();
}

test('secret guard: BIP39 seeds, xprv, WIF and 64-hex are detected', () => {
  const g = loadSecretGuard();
  const seed = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
  assert.equal(g.looksLikeSecret(seed), true);
  assert.equal(g.looksLikeSecret('xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi'), true);
  assert.equal(g.looksLikeSecret('5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ'), true);
  assert.equal(g.looksLikeSecret('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'), true);
  assert.equal(g.looksLikeSecret('Tresor im Keller, Bank Mueller'), false);
  assert.equal(g.looksLikeSecret('Ledger Nano S Plus im Safe'), false);
});

/* ---------- URL allowlist (app-shell.js) ---------- */
function loadSafeUrl() {
  const src = read('src', 'app-shell.js');
  const code = slice(src, 'function safeExternalUrl', 'function openLink');
  return new Function('location', code + '\nreturn safeExternalUrl;')({ href: 'https://clavastack.com/' });
}

test('external links only allow http(s)', () => {
  const safe = loadSafeUrl();
  assert.equal(safe('https://clavastack.com/security-talk'), 'https://clavastack.com/security-talk');
  assert.equal(safe('http://example.com'), 'http://example.com/');
  assert.equal(safe('javascript:alert(1)'), null);
  assert.equal(safe('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(safe('file:///etc/passwd'), null);
  assert.equal(safe('intent://foo'), null);
});

test('password manager backup remains encrypted', () => {
  const shell = read('src', 'app-shell.js');
  assert.ok(shell.includes('encryptPayload(pw, payload)'), 'password manager backup is encrypted');
  assert.ok(!/packText\(payload\)/.test(shell), 'no plaintext backup payload');
});


test('file export: empty passwords require confirmation and secret data blocks export', async () => {
  const html = read('..', 'index.html');
  const code = slice(html, 'function savePlan(){', '// ---- Secret guard:');
  for (const [password, confirmed, secret, expected] of [
    ['', true, false, 'plain'], ['', false, false, null],
    [null, true, false, null], ['long password 123', false, false, 'encrypted'],
    ['', true, true, null],
  ]) {
    const downloads = [], downloadNames = [], confirmations = [], prompts = [];
    const deps = {
      state: {example: 'plan'}, LANG: 'de', BACKUP_MIN_PASSWORD: 10,
      stateHasSecret: () => secret, showSecretWarning: () => {},
      L: key => key, askPassword: opts => { prompts.push(opts); return Promise.resolve(password); },
      askUnencryptedSave: () => { confirmations.push(true); return Promise.resolve(confirmed); },
      planFilenameForSave: () => 'imported-wallet-plan.json', setCurrentPlanFilename: () => {},
      cryptoOK: () => true, encryptState: () => Promise.resolve({enc: 'AES-GCM'}),
      triggerDownload: (text,name) => {downloads.push(JSON.parse(text));downloadNames.push(name);}, showToast: () => {},
      alert: message => { throw new Error(message); },
    };
    new Function('deps', 'with(deps){' + code + '; return savePlan;}')(deps)();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(prompts.length, secret ? 0 : 1);
    if (!secret) assert.equal(prompts[0].allowEmpty, true);
    assert.equal(confirmations.length, !secret && password === '' ? 1 : 0);
    assert.equal(downloads.length, expected ? 1 : 0);
    if (expected) assert.equal(downloadNames[0], 'imported-wallet-plan.json');
    if (expected === 'plain') assert.deepEqual(downloads[0], deps.state);
    if (expected === 'encrypted') assert.equal(downloads[0].enc, 'AES-GCM');
  }
});

test('loaded JSON filenames are sanitized and reused for the next save',()=>{
  const html=read('..','index.html');
  const code=slice(html,'var currentPlanFilename = "";','// ===== STATE =====');
  const api=new Function(code+'\nreturn {setCurrentPlanFilename:setCurrentPlanFilename,planFilenameForSave:planFilenameForSave,sanitizePlanFilename:sanitizePlanFilename};')();
  api.setCurrentPlanFilename('inheritance-review.json');
  assert.equal(api.planFilenameForSave(),'inheritance-review.json');
  api.setCurrentPlanFilename('C:\\private\\wallet-plan.json');
  assert.equal(api.planFilenameForSave(),'wallet-plan.json');
  api.setCurrentPlanFilename('');
  assert.match(api.planFilenameForSave(),/^clavastack-inheritance-plan-\d{4}-\d{2}-\d{2}\.json$/);
});


test('OpenDime address survives plan import, with empty default for older plans', () => {
  const {normalizeLoadedState}=loadImport();
  const address='1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
  assert.equal(normalizeLoadedState({devices:[{model:'OpenDime',address}]}).devices[0].address,address);
  assert.equal(normalizeLoadedState({devices:[{model:'OpenDime'}]}).devices[0].address,'');
});

test('imported Specter receive/change descriptors survive saving and loading a plan',()=>{
  const {normalizeLoadedState}=loadImport();
  const descriptor='wpkh('+('example'.repeat(800))+'/0/*)',change='wpkh('+('example'.repeat(800))+'/1/*)';
  const wallet={descriptor,descriptorBranches:[change],descriptorLabel:'Specter fixture'};
  const out=normalizeLoadedState(JSON.parse(JSON.stringify({seeds:[{wallet,pp:[wallet]}],multisigs:[wallet],lianaWallets:[wallet]})));
  for(const item of [out.seeds[0].wallet,out.seeds[0].pp[0],out.multisigs[0],out.lianaWallets[0]]){
    assert.equal(item.descriptor,descriptor);assert.deepEqual(item.descriptorBranches,[change]);
  }
});

test('sub-account public keys stay separate across formats and passphrase wallets',()=>{
  const {normalizeLoadedState}=loadImport();
  const wallet={fmts:[0,1],acc:{0:2,1:1},accountKeys:{
    '0:0':{xpub:'segwit-zero',derivPath:"m/84'/0'/0'"},
    '0:1':{xpub:'segwit-one',derivPath:"m/84'/0'/1'"},
    '1:0':{xpub:'taproot-zero',derivPath:"m/86'/0'/0'"},
  }};
  const out=normalizeLoadedState(JSON.parse(JSON.stringify({seeds:[{wallet,pp:[{accountKeys:{'0:0':{xpub:'passphrase-zero',derivPath:'m'}}}]}]})));
  assert.deepEqual(out.seeds[0].wallet.accountKeys,wallet.accountKeys);
  assert.equal(out.seeds[0].pp[0].accountKeys['0:0'].xpub,'passphrase-zero');
});

test('legacy wallet xPub migrates once to account zero without duplicating it',()=>{
  const {normalizeLoadedState}=loadImport();
  const first=normalizeLoadedState({seeds:[{wallet:{fmts:[2],acc:{2:2},xpub:'legacy-key',derivPath:"m/49'/0'/0'"}}]});
  const wallet=first.seeds[0].wallet;
  assert.equal(wallet.accountKeys['2:0'].xpub,'legacy-key');
  assert.equal(wallet.accountKeys['2:1'],undefined);assert.equal(wallet.xpub,'');
  const second=normalizeLoadedState(JSON.parse(JSON.stringify(first)));
  assert.deepEqual(second.seeds[0].wallet.accountKeys,wallet.accountKeys);
});

test('software wallet import caps counts and migrates legacy BIP85 notes to general wallet notes',()=>{
  const {normalizeLoadedState}=loadImport();
  const loaded={sw:{pc:25,phone:25,pcModels:Array(25).fill('Bull Bitcoin'),phoneModels:Array(25).fill('Andere'),
    pcB85:Array(25).fill(true),phoneB85:Array(25).fill(true),
    pcB85Note:Array(25).fill('Mainnet savings'),phoneB85Note:Array(25).fill('Testnet experiments'),
    pcSeed:Array(25).fill('0'),phoneSeed:Array(25).fill('0'),pcIdx:Array(25).fill('7'),phoneIdx:Array(25).fill('8')}};
  const out=normalizeLoadedState(JSON.parse(JSON.stringify(loaded)));
  assert.equal(out.sw.pc,25);assert.equal(out.sw.phone,25);
  assert.equal(out.sw.pcNotes[24],'Mainnet savings');assert.equal(out.sw.phoneNotes[24],'Testnet experiments');
  assert.equal(out.sw.pcB85Note,undefined);assert.equal(out.sw.phoneB85Note,undefined);
  out.bip85=false;
  const reloaded=normalizeLoadedState(JSON.parse(JSON.stringify(out)));
  assert.equal(reloaded.sw.pcNotes[24],'Mainnet savings');assert.equal(reloaded.sw.phoneNotes[24],'Testnet experiments');
  assert.equal(out.sw.pcModels[24],'Bull Bitcoin');assert.equal(out.sw.phoneModels[24],'Andere');
  assert.equal(out.sw.pcB85[24],true);assert.equal(out.sw.phoneB85[24],true);
  assert.equal(out.sw.pcCustomDerived,undefined,'removed custom derivation fields are ignored');
  assert.equal(normalizeLoadedState({sw:{pc:900,phone:-3}}).sw.pc,25);
  assert.equal(normalizeLoadedState({sw:{pc:900,phone:-3}}).sw.phone,0);
});

test('Other PC and phone wallets expose BIP85 controls and independent note fields',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function bip85Block','function renderSw');
  const state={bip85:true,sw:{pc:1,phone:1,pcB85:[true],pcSeed:['0'],pcIdx:['17'],pcWords:[12],pcNotes:['Mainnet'],phoneB85:[true],phoneSeed:['0'],phoneIdx:['18'],phoneWords:[24],phoneNotes:['Testnet']}};
  const api=new Function('state','L','tr','seedOpts','esc','MAX_STRING',code+'\nreturn {swDerivationBlock,swWalletNoteBlock};')(
    state,key=>key,(de)=>de,()=>'<option value="0">Seed</option>',value=>String(value),4000);
  const pc=api.swDerivationBlock('pc',0,{label:'Andere'});
  const phone=api.swDerivationBlock('phone',0,{label:'Andere'});
  assert.match(pc,/data-sw-sort-focus="pc-0-index"/);assert.match(phone,/data-sw-sort-focus="phone-0-index"/);
  assert.doesNotMatch(pc,/data-sw-note/);assert.doesNotMatch(phone,/data-sw-note/);
  assert.doesNotMatch(pc,/Custom derivation|Benutzerdefiniert abgeleitet/);
  state.bip85=false;
  assert.equal(api.swDerivationBlock('pc',0,{label:'Andere'}),'');
  assert.match(api.swWalletNoteBlock('pc',0,state.sw.pcNotes[0]),/data-sw-note="pc-0"[^>]*.*Mainnet/);
  assert.match(api.swWalletNoteBlock('phone',0,state.sw.phoneNotes[0]),/data-sw-note="phone-0"[^>]*.*Testnet/);
});

test('PDF smartcard seed names are filled from the seed-to-card association',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function scLabel(d,s)','function allScPairs');
  const state={devices:[{smartcardNames:['Reserve','Travel']},{smartcardNames:['Backup']}],seeds:[
    {name:'Cold storage',deviceOpts:{0:{withSc:true,sc:'0-2'}},backups:[]},
    {name:'Inheritance',deviceOpts:{},backups:[{type:'smartcard',smartcard:'1-1'}]},
    {name:'Unchecked link',deviceOpts:{0:{withSc:false,sc:'0-1'}},backups:[]}
  ]};
  const api=new Function('state','Lf','seedName',code+'\nreturn smartcardSeedName;')(
    state,(key,device,card,name)=>name||('Smartcard '+(card+1)),i=>state.seeds[i].name||'Seed '+(i+1));
  assert.equal(api(0,2),'Cold storage');
  assert.equal(api(1,1),'Inheritance');
  assert.equal(api(0,1),'','unchecked smartcard selections are not treated as active links');
  const devicePdf=slice(html,'// 3. Devices','// 4.');
  assert.match(devicePdf,/smartcardSeedName\(d,scn\)/,
    'the printable Smartcard seed phrase line uses the device index for the linked card');
});

test('software wallet PDF cards place compact logos beside their recovery and note details',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function softwareWalletPdfBlock','function twofaChecks');
  const state={bip85:true,sw:{phoneModels:['Fedi']},seeds:[{name:'First_Bag'}]};
  const wallet={label:'Fedi',img:'assets/apps/fedi.png',dualMode:false,custodial:true,bip85:true,bip85Words:12};
  const meta={mode:'',recoveryValue:'',b85:true,seed:'0',idx:'7',words:12,note:'Mint wallet'};
  const block=new Function('state','getSwWallet','swMeta','Lf','esc','swModelName','recoveryText','tr','L','seedName','fRow',
    code+'\nreturn softwareWalletPdfBlock;')(
    state,()=>wallet,()=>meta,(key,...args)=>key+' '+args.join(' / '),value=>String(value),()=> 'Fedi',()=> 'Fedi recovery',de=>de,key=>key,
    index=>state.seeds[index].name,(label,value)=>'<div class="pdf-field-row">'+label+' '+value+'</div>')('phone',0);
  assert.ok(block.indexOf('pdf-sw-logo-img')<block.indexOf('pdf-sw-details'));
  assert.match(block,/Fedi recovery/);assert.match(block,/First_Bag/);assert.match(block,/Mint wallet/);
  assert.match(html,/\.pdf-sw-logo-img \{[^}]*width: 38pt; height: 38pt;[^}]*object-fit: contain/s);
});

test('hardware PDF images and tutorial QR codes use a compact horizontal layout',()=>{
  const html=read('..','index.html');
  const hardwarePdf=slice(html,'// 3. Devices','// 4. Seeds');
  assert.match(hardwarePdf,/pdf-hw-intro/);assert.match(hardwarePdf,/pdf-hw-device-img/);
  assert.match(hardwarePdf,/manualQrBlock\(manualUrl\)/);assert.match(hardwarePdf,/pdf-hw-notes/);
  assert.match(html,/\.pdf-qr\.pdf-qr-sm\.pdf-qr-inline \.pdf-qr-img svg \{ width: 15mm; height: 15mm; \}/);
  assert.match(html,/\.pdf-qr-manual \{[^}]*margin: 2pt 0 0 auto;[^}]*\}/);
  assert.match(html,/\.pdf-hw-device-img \{[^}]*width: 78pt; height: 64pt;[^}]*object-fit: contain/s);
});

test('PDF omits manual xPubs and empty derivation paths from standard accounts',()=>{
  const html=read('..','index.html');
  const accounts=slice(html,'function walletAccountsBlock','// Druckt die eigenen Seeds');
  const liana=slice(html,'function pdfLwPathRows','// ===== GLOSSARY CONDITIONS');
  const print=slice(html,'function buildAndPrint','// app extension point');
  assert.match(accounts,/if\(isNonStandardDerivationPathForPdf\(f,ac,account\.derivPath\)\)h\+=fRow/);
  assert.doesNotMatch(accounts,/account\.xpub|xpubQrBlock|xPub \(Watch-Only\)/);
  assert.doesNotMatch(liana,/cs\.xpub|xpubQrBlock/);
  assert.doesNotMatch(print,/xpubQrBlock|pdfCosignerXpub/);
});

test('standard account derivation paths are omitted while custom paths remain printable',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function normalizedDerivationPathForPdf','function walletAccountsBlock');
  const api=new Function(code+'\nreturn {normalizedDerivationPathForPdf,isNonStandardDerivationPathForPdf};')();
  assert.equal(api.isNonStandardDerivationPathForPdf(0,0,"m/84'/0'/0'"),false);
  assert.equal(api.isNonStandardDerivationPathForPdf(0,1,"m/84h/0h/1h"),false);
  assert.equal(api.isNonStandardDerivationPathForPdf(1,0,"m/86'/0'/0'/1"),false);
  assert.equal(api.isNonStandardDerivationPathForPdf(2,0,"m/49'/0'/0'"),false);
  assert.equal(api.isNonStandardDerivationPathForPdf(3,0,"m/44'/0'/0'"),false);
  assert.equal(api.isNonStandardDerivationPathForPdf(0,0,"m/84'/1'/0'"),true);
  assert.equal(api.isNonStandardDerivationPathForPdf(0,0,''),false);
});

test('seed phrase PDF intro text and tamper-evident bag image share a compact row',()=>{
  const html=read('..','index.html');
  const print=slice(html,'// 4. Seeds','// 5. Software wallets');
  assert.match(print,/pdf-seeds-intro/);
  assert.match(print,/pdfSeedsDetail[\s\S]*pdf-seed-intro-img/);
  assert.match(html,/\.pdf-seeds-intro \{[^}]*display: flex/);
  assert.match(html,/\.pdf-seed-intro-img \{[^}]*width: 82pt; height: 74pt/);
});

test('exchange PDF blocks place a small logo beside account information and notes',()=>{
  const html=read('..','index.html');
  const exchanges=slice(html,'// 6. Exchanges','// 7. Password Manager');
  assert.match(exchanges,/pdf-ex-body/);assert.match(exchanges,/pdf-ex-logo-img/);assert.match(exchanges,/pdf-ex-details/);
  assert.match(exchanges,/state\.ex\.notes/);assert.doesNotMatch(exchanges,/pdf-device-img/);
  assert.match(html,/\.pdf-ex-logo-img \{[^}]*width: 36pt; height: 36pt;[^}]*object-fit: contain/s);
});

test('descriptor PDFs place fingerprint matches beside one Specter-compatible descriptor QR',()=>{
  const html=read('..','index.html');
  const print=slice(html,'function buildAndPrint','// app extension point');
  assert.match(print,/pdf-descriptor-panel/);
  assert.match(print,/pdf-descriptor-fingerprints/);assert.match(print,/pdf-descriptor-content-row/);
  assert.match(print,/descriptorSpecterQrBlock\(ms\.descriptor\)/);
  assert.match(print,/descriptorSpecterQrBlock\(lw\.descriptor\)/);
  assert.match(html,/window\.descriptorSpecterQrBlock = function\(desc\)/);
  assert.match(html,/\.pdf-descriptor-qr-single \.pdf-qr-img svg \{ width: 27mm; height: 27mm; \}/);
  assert.doesNotMatch(print,/descriptorQrPairBlock|descriptorQrBlock\(/);
  assert.match(html,/pdf-descriptor-fingerprint-title/);
});

test('printed descriptor text puts each key on a separate line while QR uses the original descriptor',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function formatDescriptorForPdf','function fRow');
  const format=new Function('cleanForQr',code+'\nreturn formatDescriptorForPdf;')(
    value=>String(value||'').replace(/\s+/g,''));
  const descriptor='wsh(sortedmulti(2,[1A2B3C4D/48h]xpub-a,[DEADBEEF/48h]xpub-b))';
  assert.equal(format(descriptor),'wsh(sortedmulti(2,\n[1A2B3C4D/48h]xpub-a,\n[DEADBEEF/48h]xpub-b))');
  const print=slice(html,'function buildAndPrint','// app extension point');
  assert.match(print,/descriptorSpecterQrBlock\(ms\.descriptor\)/);
  assert.match(print,/formatDescriptorForPdf\(ms\.descriptor\)/);
});

test('Blink non-custodial, Fedi and Primal wallet catalog entries allow BIP85 with correct word count metadata',()=>{
  const html=read('..','index.html');
  const catalogCode=slice(html,'var SOFTWARE_WALLETS = [','function recoveryText');
  const wallets=new Function(catalogCode+'\nreturn SOFTWARE_WALLETS;')();
  const byName=Object.fromEntries(wallets.map(wallet=>[wallet.label,wallet]));
  assert.equal(byName.Blink.dualMode,true);assert.equal(byName.Blink.bip85,true);assert.equal(byName.Blink.bip85Words,12);
  assert.match(byName.Blink.recoveryNC,/12-Wort/);
  assert.equal(byName.Fedi.custodial,true,'Fedi remains identified as a federated wallet');
  assert.equal(byName.Fedi.bip85,true);assert.equal(byName.Fedi.bip85Words,12);
  assert.equal(byName.Primal.custodial,false);assert.equal(byName.Primal.seed,true);
  assert.match(byName.Primal.recovery,/Spark/);
});

test('BIP85 sorting places regular wallets first, then groups source seeds by derivation index',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function swB85Count','function toggleSwWalletOpen');
  const state={bip85:true,sw:{pc:5,pcB85:[false,true,true,false,true],pcSeed:['','1','0','','0'],pcIdx:['','3','10','','2']}};
  const api=new Function('state','swWalletUi','swCountLimit',code+'\nreturn {swB85Count,swWalletDisplayOrder};')(
    state,{pc:{openIndex:0,sortB85:true}},value=>Number(value));
  assert.equal(api.swB85Count('pc'),3);
  assert.deepEqual(api.swWalletDisplayOrder('pc'),[0,3,4,2,1]);
});

test('BIP85 sorted groups are labelled by source seed and derived wallets show #index labels',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function swWalletSortActive','function swWalletOpenIndex');
  const state={bip85:true,seeds:[{name:'Cold seed'},{name:'Travel seed'}],sw:{pc:4,pcB85:[false,true,true,true],pcSeed:['','1','0',''],pcIdx:['','17','2','']}};
  const ui={pc:{openIndex:0,sortB85:true}};
  const api=new Function('state','swWalletUi','swB85Count','seedName','tr',code+'\nreturn {swWalletSortActive,swWalletSortGroupKey,swWalletSortGroupLabel,swWalletPositionLabel};')(
    state,ui,()=>3,index=>'Seed '+index+': '+state.seeds[index].name,(de)=>de);
  assert.equal(api.swWalletSortActive('pc'),true);
  assert.equal(api.swWalletSortGroupKey('pc',0),'not-derived');
  assert.equal(api.swWalletSortGroupLabel('not-derived'),'Nicht abgeleitet');
  assert.equal(api.swWalletSortGroupLabel(api.swWalletSortGroupKey('pc',2)),'Abgeleitet aus Seed 0: Cold seed');
  assert.equal(api.swWalletSortGroupLabel(api.swWalletSortGroupKey('pc',1)),'Abgeleitet aus Seed 1: Travel seed');
  assert.equal(api.swWalletSortGroupLabel(api.swWalletSortGroupKey('pc',3)),'Abgeleitet, Quell-Seed nicht ausgewählt');
  assert.equal(api.swWalletPositionLabel('pc',2,3,true),'#2');
  assert.equal(api.swWalletPositionLabel('pc',3,4,true),'#?');
  assert.equal(api.swWalletPositionLabel('pc',0,1,true),1);
});

test('printed software wallets follow the active BIP85 grouping and stay unchanged when sorting is inactive',()=>{
  const html=read('..','index.html');
  const sortHelpers=slice(html,'function swB85Count','function swWalletDeleteButton');
  const pdfHelpers=slice(html,'function softwareWalletSortedPdfBlock','function twofaChecks');
  const state={bip85:true,seeds:[{name:'Cold seed'},{name:'Travel seed'}],sw:{
    pc:5,phone:1,
    pcModels:['Blink','BlueWallet','Fedi','Sparrow','Primal'],pcModelsCustom:[],
    pcB85:[false,true,true,false,true],pcSeed:['','1','0','','0'],pcIdx:['','3','10','','2'],pcWords:[12,12,12,12,12],pcNotes:['','','Spark on mainnet','',''],
    pcMode:['noncustodial','','','',''],pcRecoveryValue:['','','','',''],
    phoneModels:['Phone wallet'],phoneModelsCustom:[],phoneB85:[false],phoneSeed:[''],phoneIdx:[''],phoneWords:[12],phoneNotes:[''],phoneMode:[''],phoneRecoveryValue:['']
  }};
  const ui={pc:{sortB85:true},phone:{sortB85:false}};
  const getMeta=(kind,i)=>({mode:(state.sw[kind+'Mode']||[])[i]||'',recoveryValue:(state.sw[kind+'RecoveryValue']||[])[i]||'',b85:!!(state.sw[kind+'B85']||[])[i],seed:(state.sw[kind+'Seed']||[])[i]||'',idx:(state.sw[kind+'Idx']||[])[i]||'',words:(state.sw[kind+'Words']||[])[i]||12,note:(state.sw[kind+'Notes']||[])[i]||''});
  const api=new Function('state','swWalletUi','swCountLimit','seedName','tr','getSwWallet','swMeta','swModelName','recoveryText','esc','softwareWalletPdfBlock',sortHelpers+pdfHelpers+'\nreturn softwareWalletPdfSection;')(
    state,ui,value=>Number(value),index=>state.seeds[index]?.name||'Seed '+index,(de)=>de,
    label=>({label,custodial:false,recovery:'Recovery details for '+label,bip85Words:12}),getMeta,
    (kind,i)=>state.sw[kind+'Models'][i],wallet=>wallet.recovery,
    value=>String(value==null?'':value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])),
    (kind,i)=>'<legacy>'+kind+'-'+i+'</legacy>');
  const render=api();
  assert.ok(render.indexOf('Computer-Wallets')<render.indexOf('Nicht abgeleitet'));
  assert.ok(render.indexOf('Nicht abgeleitet')<render.indexOf('Abgeleitet aus Cold seed'));
  assert.ok(render.indexOf('Abgeleitet aus Cold seed')<render.indexOf('Abgeleitet aus Travel seed'));
  assert.ok(render.indexOf('Blink')<render.indexOf('Sparrow'));
  assert.ok(render.indexOf('Sparrow')<render.indexOf('Primal'));
  assert.ok(render.indexOf('Primal')<render.indexOf('Fedi'));
  assert.ok(render.indexOf('Fedi')<render.indexOf('BlueWallet'));
  assert.match(render,/pdf-sw-compact-number">#2/);
  assert.match(render,/pdf-sw-compact-number">#10/);
  assert.match(render,/pdf-sw-compact-number">#3/);
  assert.match(render,/<strong>BIP85<\/strong> Index #10/);
  assert.match(render,/Notiz:<\/strong> Spark on mainnet/);
  assert.match(render,/<legacy>phone-0<\/legacy>/,'a device list without active BIP85 sorting retains the existing PDF card renderer');
  assert.doesNotMatch(render,/Smartphone-Wallets/,'an unsorted device list does not gain a sorted-view heading');
  ui.pc.sortB85=false;
  const unsorted=api();
  assert.doesNotMatch(unsorted,/pdf-sw-group-heading|pdf-sw-compact-item/);
  assert.match(unsorted,/<legacy>pc-0<\/legacy>[\s\S]*<legacy>pc-4<\/legacy>/);
});

test('changing BIP85 sort keeps the same wallet field focused and at its previous screen position',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function rerenderSwWalletKeepingPosition','function hasSwWalletDataAfter');
  const active={getAttribute:()=>null,getBoundingClientRect:()=>({top:160}),selectionStart:null,selectionEnd:null};
  const changedControl={getAttribute:key=>key==='data-sw-sort-focus'?'pc-3-seed':null,getBoundingClientRect:()=>({top:284}),selectionStart:null,selectionEnd:null};
  const target={focusOptions:null,focus(options){this.focusOptions=options;},getAttribute:key=>key==='data-sw-sort-focus'?'pc-3-seed':null,getBoundingClientRect:()=>({top:284})};
  let renders=0,scrollDelta=0;
  const document={activeElement:active,querySelectorAll:()=>[target]};
  const window={scrollBy:(x,y)=>{scrollDelta=y;}};
  const ui={pc:{sortB85:true}};
  const api=new Function('document','requestAnimationFrame','window','render','swWalletUi',code+'\nreturn refreshSwB85Sort;')(
    document,callback=>callback(),window,()=>renders++,ui);
  api('pc',3,changedControl);
  assert.equal(renders,1);assert.deepEqual(target.focusOptions,{preventScroll:true});
  assert.equal(scrollDelta,0,'the screen stays pinned when the active wallet field is in the same viewport position');
  ui.pc.sortB85=false;api('pc',3);assert.equal(renders,1,'no rerender is needed when BIP85 sorting is inactive');
});

test('reducing PC or phone wallet count confirms before discarding entered wallet details',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function swArrayValueIsEntered','function setSwPcModel');
  const state={sw:{pc:2,phone:2,pcModels:['BlueWallet','Sparrow'],pcModelsCustom:['',''],pcB85:[false,false],pcSeed:['',''],pcIdx:['',''],pcWords:[12,12],pcNotes:['',''],pcMode:['',''],pcRecoveryType:['',''],pcRecoveryValue:['',''],phoneModels:['',''],phoneModelsCustom:['',''],phoneB85:[false,false],phoneSeed:['',''],phoneIdx:['',''],phoneWords:[12,12],phoneNotes:['',''],phoneMode:['',''],phoneRecoveryType:['',''],phoneRecoveryValue:['','']}};
  let accept=false,renders=0;const messages=[];
  const sync=(kind,count)=>Object.keys(state.sw).forEach(key=>{if(key.indexOf(kind)===0&&Array.isArray(state.sw[key]))state.sw[key].length=count;});
  const ui={pc:{openIndex:1,sortB85:false},phone:{openIndex:1,sortB85:false}};
  const api=new Function('state','window','tr','swCountLimit','syncSwKind','render','swWalletUi',code+'\nreturn {setSwPc,setSwPhone};')(
    state,{confirm:message=>{messages.push(message);return accept;}},de=>de,value=>Math.max(0,Math.min(25,Math.floor(Number(value)||0))),sync,()=>renders++,ui);
  assert.equal(api.setSwPc(1),false);
  assert.equal(state.sw.pc,2);assert.equal(state.sw.pcModels[1],'Sparrow');assert.equal(renders,0);
  assert.match(messages[0],/Fortschritt.*löschen/);
  accept=true;assert.equal(api.setSwPc(1),true);
  assert.equal(state.sw.pc,1);assert.equal(state.sw.pcModels.length,1);assert.equal(renders,1);
  assert.equal(api.setSwPhone(1),true,'empty removed phone slots need no warning');
  assert.equal(messages.length,2,'only the PC data loss required confirmation, once for each attempt');
});

test('removing one software wallet confirms its data and keeps the remaining entries aligned',()=>{
  const html=read('..','index.html');
  const code=slice(html,'function swArrayValueIsEntered','function setSwPcModel');
  const state={sw:{pc:4,phone:1,pcModels:['A','B','C','D'],pcModelsCustom:['','','',''],pcB85:[false,true,true,false],pcSeed:['','0','1',''],pcIdx:['','2','8',''],pcWords:[12,12,24,12],pcNotes:['','note B','note C',''],pcMode:['','','',''],pcRecoveryType:['','','',''],pcRecoveryValue:['','','',''],phoneModels:['Phone A'],phoneModelsCustom:[''],phoneB85:[false],phoneSeed:[''],phoneIdx:[''],phoneWords:[12],phoneNotes:[''],phoneMode:[''],phoneRecoveryType:[''],phoneRecoveryValue:['']}};
  let accept=false,renders=0;const messages=[];
  const ui={pc:{openIndex:3,sortB85:true},phone:{openIndex:0,sortB85:false}};
  const api=new Function('state','window','tr','swCountLimit','swWalletUi','swB85Count','render',code+'\nreturn {removeSwWallet};')(
    state,{confirm:message=>{messages.push(message);return accept;}},de=>de,value=>Math.max(0,Math.min(25,Math.floor(Number(value)||0))),ui,
    kind=>(state.sw[kind+'B85']||[]).filter(Boolean).length,()=>renders++);
  assert.equal(api.removeSwWallet('pc',1),false);
  assert.deepEqual(state.sw.pcModels,['A','B','C','D']);assert.equal(renders,0);
  assert.match(messages[0],/Wallet.*Angaben löschen/);
  accept=true;assert.equal(api.removeSwWallet('pc',1),true);
  assert.equal(state.sw.pc,3);assert.deepEqual(state.sw.pcModels,['A','C','D']);
  assert.deepEqual(state.sw.pcB85,[false,true,false]);assert.deepEqual(state.sw.pcIdx,['','8','']);
  assert.deepEqual(state.sw.pcNotes,['','note C','']);
  assert.equal(ui.pc.openIndex,2);assert.equal(ui.pc.sortB85,false);assert.equal(renders,1);
  assert.deepEqual(state.sw.phoneModels,['Phone A'],'the other device list is untouched');
});

test('cosigner descriptor storage location updates without rerendering while typing',()=>{
  const html=read('..','index.html');
  const handlers=slice(html,'function setMsCosignerCount','// ===== Liana Wallet (Primaerpfad')
    +slice(html,'function lwPath','// ===== Liana Wallet: Wallet-Descriptor-Backup-Tracking');
  let renders=0;
  const state={multisigs:[{cosigners:[{descriptorLocation:''}]}],lianaWallets:[{primary:{cosigners:[{descriptorLocation:''}],recoveries:[]}}]};
  const f=new Function('state','render',handlers+'\nreturn {setMsCosignerDescriptorLocation,setLwCosignerDescriptorLocation};')(state,()=>renders++);
  f.setMsCosignerDescriptorLocation(0,0,'Specter Desktop');
  f.setLwCosignerDescriptorLocation(0,-1,0,'Sparrow on PC');
  assert.equal(state.multisigs[0].cosigners[0].descriptorLocation,'Specter Desktop');
  assert.equal(state.lianaWallets[0].primary.cosigners[0].descriptorLocation,'Sparrow on PC');
  assert.equal(renders,0,'input handlers must not replace the focused form');
});
