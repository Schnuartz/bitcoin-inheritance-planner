import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const scripts = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);

// Run the actual browser scripts without starting the wizard. Printing and
// page measurements are covered separately by rendering with a browser.
function planner(){
  const ctx = createContext({
    document:{readyState:'loading', documentElement:{}, addEventListener(){}}
  });
  ctx.window = ctx;
  for(const src of [...scripts,read('assets/compact-plan.js')]) runInContext(src,ctx);
  ctx.LANG = 'de';
  ctx.state.bip85 = true;
  ctx.state.seeds = [ctx.newSeed(),ctx.newSeed()];
  ctx.state.seeds.forEach(seed => { seed.name='Reserve'; });
  return ctx;
}

function build(ctx){
  const root = {classList:{remove(){}}, getBoundingClientRect(){}};
  ctx.CompactPlan.build(root);
  return root.innerHTML;
}

test('print layouts and booking links use the selected language',()=>{
  const p=planner();
  for(const lang of ['de','en']){
    p.LANG=lang;
    const de=lang==='de';
    const site='https://www.bitcoininheritance.app/'+(de?'de/':'');
    const credit='BTC Inheritance App 2026 '+(de?'von den Machern von':'from the makers of')+' ClavaStack';
    assert.equal(p.L('pdfCredit'),credit);
    assert.ok(p.pdfSiteLink().includes('href="'+site+'">www.bitcoininheritance.app</a>'));
    const sheet=build(p);
    assert.ok(sheet.includes(credit) && sheet.includes(p.pdfSiteLink()));
    assert.ok(!sheet.includes('www.clavastack.com'));
    const talk='https://clavastack.com'+(de?'/de':'')+'/security-talk';
    p.IS_NATIVE=false;
    assert.equal(p.securityTalkUrl(),talk);
    p.IS_NATIVE=true;
    assert.equal(p.securityTalkUrl(),talk+'?utm_source=inheritance-planner-app');
    assert.equal(p.L('bookBtn'),de?'Kostenloses Sicherheitsgespräch buchen':'Book a free security call');
  }
});

test('BIP85 uses the selected seed, including numeric zero and duplicate seed names',()=>{
  const p=planner();
  Object.assign(p.state.sw,{
    pc:1,pcModels:['Sparrow Wallet'],pcSeed:[0],pcB85:[true],pcIdx:[0],pcWords:[24],
    phone:1,phoneModels:['BlueWallet'],phoneSeed:['1'],phoneB85:[true],phoneIdx:['7'],phoneWords:[12]
  });
  const html=build(p);
  assert.equal((html.match(/class="cp-star/g)||[]).length,2);
  const [first,second]=html.split('Seedphrase S2');
  assert.match(first,/Index 0.*24 Wörter.*sparrow.png.*Notiz/);
  assert.doesNotMatch(first,/BlueWallet/);
  assert.match(second,/Index 7.*12 Wörter.*bluewallet.webp/);
  assert.doesNotMatch(second,/Sparrow/);
  assert.match(p.standardPdfHtml(),/Sparrow Wallet.*Index 0.*BlueWallet.*Index 7/s);
});

test('missing sources stay unassigned and stale BIP85 fields never turn accounts into derived wallets',()=>{
  const p=planner();
  p.LANG='en';
  Object.assign(p.state.sw,{
    phone:5,phoneModels:['Blink','Sparrow Wallet','Muun','Phoenix','BlueWallet'],
    phoneMode:['custodial','noncustodial'],phoneRecoveryValue:['a@example.org','hidden@example.org'],
    phoneSeed:['0','0','0','','7'],phoneIdx:['8','0','3','4','5'],phoneB85:Array(5).fill(true)
  });
  const html=build(p);
  assert.equal((html.match(/class="cp-leaf"/g)||[]).length,1);
  assert.equal((html.match(/source missing/g)||[]).length,2);
  assert.match(html,/Index 0.*Phone 2/);
  assert.match(html,/a@example.org/);
  assert.doesNotMatch(html,/hidden@example.org|Index 8|Index 3/);
  assert.match(html,/Emergency Kit/);
  p.state.bip85=false;
  assert.doesNotMatch(build(p),/cp-star|source missing/);
});

test('Blink and Wallet of Satoshi non-custodial support BIP39/BIP85 recovery',()=>{
  const p=planner();
  p.LANG='en';
  Object.assign(p.state.sw,{
    phone:2,phoneModels:['Blink','Wallet of Satoshi'],
    phoneMode:['noncustodial','noncustodial'],
    phoneSeed:['0','0'],phoneIdx:['4','4'],phoneB85:[true,true],phoneWords:[12,12]
  });
  const html=build(p);
  assert.equal((html.match(/class="cp-star/g)||[]).length,1);
  assert.equal((html.match(/class="cp-leaf"/g)||[]).length,2);
  assert.match(html,/Index 4/);
  assert.match(html,/Phone 1/);
  assert.match(html,/Phone 2/);
  assert.match(p.standardPdfHtml(),/Blink/);
  assert.match(p.standardPdfHtml(),/Wallet of Satoshi/);
  assert.match(p.standardPdfHtml(),/BIP85/);
});

test('offline-only fields, backup locations, account numbers and multisig references',()=>{
  const p=planner();
  const s=p.state.seeds[0];
  s.backups[0].bagNo='SEAL-123';
  Object.assign(s.wallet,{xpub:'sample_xpub',derivPath:'sample_path',acc:{0:2},pur:{0:['A','B']}});
  p.state.multisigs=[{...p.newMultisig(),seeds:[0,1],descriptor:'sample_descriptor',dbBackups:['1:0'],
    cosigners:[{name:'Ada',descriptorLocation:'private_location',xpub:'other_xpub'}]}];
  const html=build(p);
  assert.doesNotMatch(html,/sample_|private_location|other_xpub/);
  assert.match(html,/Konto #0.*A.*Konto #1.*B.*SEAL-123/);
  assert.match(html,/2 \/ 3.*S1 · S2.*Ada/);
  p.state.offline=true;
  const offline=build(p);
  for(const value of ['sample_xpub','sample_path','sample_descriptor','private_location','other_xpub','S2 / B1','BC-UR']) assert.ok(offline.includes(value),value);
});

test('catalog classifications match custody models and BIP85 capabilities',()=>{
  const p=planner();
  assert.equal(p.findExchange('Bittr').serviceOnly, true);
  assert.ok(!p.findExchange('Bittr').custodial);
  assert.equal(p.findExchange('BitAgent').serviceOnly, true);
  assert.equal(p.findExchange('Pocket Bitcoin').hasSeed, true);
  assert.equal(p.findExchange('Bity').custodial, true);
  assert.equal(p.findExchange('Swan Bitcoin').serviceOnly, true);
  assert.ok(!p.findExchange('Swan Bitcoin').hasSeed);
  assert.match(p.findExchange('Swan Bitcoin').recovery, /2-von-3-Multisig/);
  assert.match(p.findExchange('Swan Bitcoin').recovery, /auch ohne Swan/);
  assert.doesNotMatch(p.findExchange('21bitcoin App').recovery, /Non-Custodial-Modus/);
  assert.match(p.findExchange('21bitcoin App').recovery, /Auto Transfer/);
  assert.match(p.findExchange('Satoshi Connect SA').serviceNote, /keine Verwahrung/);
  assert.match(p.findExchange('Kraken').recovery, /12\/18\/24/);
  assert.equal(p.findExchange('Relai').recovery.includes('12-Wort'), true);
  assert.equal(p.findExchange('Huobi').label, 'HTX (ehemals Huobi)');
  assert.equal(p.findExchange('Bittrex').label, 'Bittrex (geschlossen)');
  assert.equal(p.getSwWallet('Wallet of Satoshi').dualMode, true);
  assert.equal(p.getSwWallet('Blink').dualMode, true);
  assert.equal(p.getSwWallet('Fedi').federated, true);
  assert.equal(p.getSwWallet('Aqua Wallet').url, 'https://aqua.net');
  assert.doesNotMatch(p.getSwWallet('Aqua Wallet').recovery, /speichert die Phrase nicht/);
  assert.match(p.getSwWallet('Aqua Wallet').recovery, /kein Konto/);
  assert.match(p.getSwWallet('Blockstream Green').recovery, /CSV-Timelock/);
  assert.match(p.getSwWallet('Blockstream Green').recovery, /2-von-3/);
  assert.equal(p.swCanBip85(p.getSwWallet('Blink')), true);
  assert.equal(p.swCanBip85(p.getSwWallet('Wallet of Satoshi')), true);
  assert.equal(p.swCanBip85(p.getSwWallet('Electrum')), true);
  assert.equal(p.swCanBip85(p.getSwWallet('Fedi')), true);
  assert.equal(p.swCanBip85(p.getSwWallet('Primal')), true);
  assert.equal(p.swCanBip85(p.getSwWallet('Coinsnap POS')), true);
  assert.equal(p.swCanBip85(p.getSwWallet('BlitzWallet')), true);
  assert.equal(p.swCanBip85(p.getSwWallet('Sparrow Wallet')), true);
  assert.equal(p.swCanBip85(p.getSwWallet('Trust Wallet')), true);
  assert.equal(p.swCanBip85(p.getSwWallet('MetaMask')), true);
  assert.equal(p.swCanBip85(p.getSwWallet('Bull Bitcoin Wallet (BULL)')), true);
  assert.equal(Array.from(p.swWords(p.getSwWallet('Aqua Wallet'))).join(','), '12');
  assert.equal(Array.from(p.swWords(p.getSwWallet('Sparrow Wallet'))).join(','), '12,24');
  assert.equal(Array.from(p.swWords(p.getSwWallet('Trust Wallet'))).join(','), '12,24');
  assert.equal(Array.from(p.swWords(p.getSwWallet('MetaMask'))).join(','), '12,24');
  assert.equal(Array.from(p.swWords(p.getSwWallet('Bull Bitcoin Wallet (BULL)'))).join(','), '12');
  assert.equal(p.backupTypeLabel('paper'), 'Papier');
  p.LANG='en';
  assert.equal(p.backupTypeLabel('paper'), 'Paper');
  assert.equal(p.optLabel('Andere'), 'Other');
});

test('standard PDF escapes personal names in titles and companion/smartcard labels',()=>{
  const p=planner();
  p.state.seeds[0].name='<img src=x onerror=alert(1)>';
  p.state.seeds[0].passphrases=1; p.state.seeds[0].pp=[p.newWallet()];
  p.state.multisigs=[{...p.newMultisig(),name:'<b>Vault</b>',seeds:[0]}];
  p.state.devices=[{...p.newDevice(),model:'Specter Shield Lite',smartcards:1,smartcardNames:['<svg onload=1>'],
    companions:[{app:'Andere',appCustom:'<i>App</i>',platform:'<u>PC</u>',model:'<em>Model</em>'}]}];
  const html=p.standardPdfHtml();
  assert.doesNotMatch(html,/<img src=x|<b>Vault<\/b>|<svg onload=1>|<i>App<\/i>|<u>PC<\/u>|<em>Model<\/em>/);
  assert.match(html,/&lt;img src=x/);
  assert.match(html,/&lt;b&gt;Vault&lt;\/b&gt;/);
  assert.match(html,/&lt;svg onload=1&gt;/);
  assert.match(html,/&lt;i&gt;App&lt;\/i&gt;/);
});

test('personal labels remain text, secrets are handwriting lines, and the printout leaves the plan intact',()=>{
  const p=planner();
  const raw='<img src=x onerror=alert(1)>';
  p.state.contacts[0].info=raw;
  p.state.seeds[0].name=raw;
  p.state.seeds[0].pp=[p.newWallet()];
  p.state.seeds[0].passphrases=1;
  p.state.devices=[{...p.newDevice(),model:'Andere',manualCustom:raw,pin:'NEVER-PRINT'}];
  p.state.dig={use:true,enc:true,password:'NEVER-PRINT'};
  const before=JSON.stringify(p.state);
  const html=build(p);
  assert.match(html,/&lt;img src=x/);
  assert.doesNotMatch(html,/<img src=x|NEVER-PRINT|<input/);
  assert.match(html,/Passphrase oder Ablageort.*<i><\/i>/);
  assert.equal(JSON.stringify(p.state),before);
});

