import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const source=readFileSync(new URL('../../assets/qr-scanner.js',import.meta.url),'utf8');
const api={LANG:'en'};
new Function('window',source)(api);
api.WalletQrTransport=new Function(readFileSync(new URL('../../assets/vendor/wallet-qr-transport.js',import.meta.url),'utf8')+';return WalletQrTransport;')();
new Function('window',readFileSync(new URL('../../assets/public-wallet-import.js',import.meta.url),'utf8'))(api);
const fixtures=JSON.parse(readFileSync(new URL('./fixtures/wallet-qr-exports.json',import.meta.url),'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest();
function publicKey(version){
  const data=Buffer.alloc(78);
  data.writeUInt32BE(version);
  data[45]=2;
  Buffer.from('79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798','hex').copy(data,46);
  const raw=Buffer.concat([data,hash(hash(data)).subarray(0,4)]);
  let n=BigInt('0x'+raw.toString('hex')), result='';
  while(n){result='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Number(n%58n)]+result;n/=58n;}
  return result;
}

test('QR import accepts public extended key variants and rejects checksum errors and private keys',async()=>{
  for(const version of [0x0488b21e,0x049d7cb2,0x04b24746,0x0295b43f,0x02aa7ed3,0x043587cf,0x044a5262,0x045f1cf6,0x024289ef,0x02575483]){
    const key=publicKey(version);
    assert.equal(await api.validatePublicQr(key,'xpub'),key);
    const bad=key.slice(0,-1)+(key.endsWith('1')?'2':'1');
    assert.equal(await api.validatePublicQr(bad,'xpub'),null);
  }
  assert.equal(await api.validatePublicQr(publicKey(0x0488ade4),'xpub'),null);
  assert.equal(await api.validatePublicQr('abandon '.repeat(12),'xpub'),null);
  assert.equal(await api.validatePublicQr('https://example.com','xpub'),null);
});

test('QR import accepts Bitcoin addresses and BIP21, rejects wrong checksums, mixed case and wrong field types',async()=>{
  const addresses=[
    '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
    '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy',
    'bc1qqyqszqgpqyqszqgpqyqszqgpqyqszqgpyfl4f3',
    'bc1pqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqfy7ys3',
  ];
  for(const address of addresses){
    assert.equal(await api.validatePublicQr(address,'address'),address);
    assert.equal(await api.validatePublicQr('bitcoin:'+address+'?amount=1','address'),address);
    assert.equal(await api.validatePublicQr(address.slice(0,-1)+(address.endsWith('1')?'2':'1'),'address'),null);
    assert.equal(await api.validatePublicQr(address,'xpub'),null);
  }
  assert.equal(await api.validatePublicQr(addresses[2].toUpperCase(),'address'),addresses[2].toUpperCase());
  assert.equal(await api.validatePublicQr('bC'+addresses[2].slice(2),'address'),null);
  assert.equal(await api.validatePublicQr(publicKey(0x0488b21e),'address'),null);
});

test('Specter DIY xPub origins, account lists and generic JSON preserve key metadata',async()=>{
  const [entry]=await api.parsePublicWalletExport(fixtures.key,'xpub');
  assert.equal(entry.value,fixtures.key);assert.equal(entry.fingerprint,'deadbeef');assert.equal(entry.derivation,"m/84'/0'/0'");
  const generic={xfp:'deadbeef',xpub:fixtures.xpub,bip84:{deriv:"m/84'/0'/0'",xpub:fixtures.xpub},bip86:{deriv:"m/86'/0'/0'",xpub:fixtures.xpub}};
  assert.equal((await api.parsePublicWalletExport(JSON.stringify(generic),'xpub')).length,3);
  assert.equal((await api.parsePublicWalletExport(fixtures.key+'\n[deadbeef/86h/0h/0h]'+fixtures.xpub,'xpub')).length,2);
  assert.equal((await api.parsePublicWalletExport(JSON.stringify(fixtures.specter),'xpub'))[0].fingerprint,'deadbeef');
});

test('Specter DIY/Desktop JSON and addwallet preserve receive/change descriptors',async()=>{
  for(const payload of [JSON.stringify(fixtures.wallet),JSON.stringify(fixtures.specter)]){
    const [entry]=await api.parsePublicWalletExport(payload,'descriptor');
    assert.equal(entry.value,fixtures.descriptor);assert.deepEqual(entry.branches,[fixtures.change]);
  }
  assert.equal((await api.parsePublicWalletExport('addwallet Example&'+fixtures.descriptor,'descriptor'))[0].value,fixtures.descriptor);
  assert.equal(api.publicDescriptorChecksumValid('raw(deadbeef)#89f8spxm'),true);
  assert.equal(api.publicDescriptorChecksumValid('raw(deadbeef)#89f8spxq'),false);
  await assert.rejects(api.parsePublicWalletExport(fixtures.descriptor.slice(0,-1)+'q','descriptor'));
  await assert.rejects(api.parsePublicWalletExport('wpkh(xpubNotAKey)','descriptor'));
});

test('Coldcard/BlueWallet coordination text preserves multisig format, threshold and origins',async()=>{
  for(const format of ['P2WSH','P2WSH-P2SH','BIP45']){
    const text='Name: Fixture\nPolicy: 2 of 2\nFormat: '+format+'\nDerivation: m/48h/0h/0h/2h\ndeadbeef: '+fixtures.xpub+'\n# derivation: m/48h/0h/1h/2h\n12345678: '+fixtures.xpub;
    const [entry]=await api.parsePublicWalletExport(text,'descriptor');
    assert.ok(entry.value.includes('sortedmulti(2,'));assert.ok(entry.value.includes('[12345678/48h/0h/1h/2h]'));
    assert.equal(entry.label,'Fixture');
  }
});

test('UR bytes, public key/output/account registries and descriptor placeholders interoperate',async()=>{
  for(const field of ['urBytes','urOutput','urAccount','urModern','officialOutput']){
    const session=api.createPublicWalletImportSession('descriptor');
    const result=await session.receive(fixtures[field]);
    assert.equal(result.candidates.length,1,field);
    assert.ok(/^(wpkh|pk)\(/.test(result.candidates[0].value),field);
  }
  const key=await api.createPublicWalletImportSession('xpub').receive(fixtures.urHdkey);
  assert.equal(key.candidates[0].fingerprint,'deadbeef');
  assert.equal(key.candidates[0].derivation,"m/84'/0'/0'");
  await assert.rejects(api.createPublicWalletImportSession('xpub').receive(fixtures.urPrivate));
  await assert.rejects(api.createPublicWalletImportSession('descriptor').receive(fixtures.urPsbt));
});

test('Specter animated text, base64 and UR fountain sequences complete out of order',async()=>{
  for(const payload of [JSON.stringify(fixtures.wallet),Buffer.from(JSON.stringify(fixtures.wallet)).toString('base64')]){
    const chunks=payload.match(/.{1,60}/g),session=api.createPublicWalletImportSession('descriptor');let result;
    for(let i=chunks.length-1;i>=0;i--)result=await session.receive('p'+(i+1)+'of'+chunks.length+' '+chunks[i]);
    assert.equal(result.candidates[0].value,fixtures.descriptor);
  }
  const session=api.createPublicWalletImportSession('descriptor');let result;
  // Skip the first pure fragment; mixed fountain fragments must recover it.
  for(const frame of fixtures.fountain.slice(1)){result=await session.receive(frame);if(result.candidates)break;}
  assert.equal(result.candidates[0].value,fixtures.descriptor);
});

test('legacy BCUR matches Specter DIY encoder fixtures and rejects inconsistent parts',async()=>{
  for(const field of ['legacySingle','legacyHashed']){
    const result=await api.createPublicWalletImportSession('descriptor').receive(fixtures[field]);
    assert.equal(result.candidates[0].value,fixtures.descriptor);
  }
  const session=api.createPublicWalletImportSession('descriptor');let result;
  for(const frame of fixtures.legacyParts.toReversed())result=await session.receive(frame);
  assert.equal(result.candidates[0].value,fixtures.descriptor);
  const conflicting=api.createPublicWalletImportSession('xpub');
  await conflicting.receive('p1of2 first');await assert.rejects(conflicting.receive('p1of2 second'));
  await assert.rejects(api.createPublicWalletImportSession('xpub').receive('p1of999999 x'));
  await assert.rejects(api.parsePublicWalletExport('a'.repeat(131073),'xpub'));
});
