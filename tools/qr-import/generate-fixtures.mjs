// Deterministic, public-only interoperability fixtures. No wallet secrets.
import {UR,UREncoder} from '@ngraveio/bc-ur';
import bs58check from 'bs58check';
import {writeFileSync,mkdirSync,readFileSync,existsSync} from 'node:fs';
const tag=(tag,value)=>({tag,value}),map=entries=>new Map(entries);
function cbor(value){
  function head(type,n){if(n<24)return Buffer.from([(type<<5)|n]);if(n<256)return Buffer.from([(type<<5)|24,n]);if(n<65536)return Buffer.from([(type<<5)|25,n>>8,n&255]);const b=Buffer.alloc(5);b[0]=(type<<5)|26;b.writeUInt32BE(n,1);return b;}
  if(typeof value==='number')return head(0,value);
  if(typeof value==='boolean')return Buffer.from([value?245:244]);
  if(typeof value==='string'){const b=Buffer.from(value);return Buffer.concat([head(3,b.length),b]);}
  if(Buffer.isBuffer(value))return Buffer.concat([head(2,value.length),value]);
  if(Array.isArray(value))return Buffer.concat([head(4,value.length),...value.map(cbor)]);
  if(value instanceof Map)return Buffer.concat([head(5,value.size),...Array.from(value,([k,v])=>Buffer.concat([cbor(k),cbor(v)]))]);
  return Buffer.concat([head(6,value.tag),cbor(value.value)]);
}
function checksum(source){
  const chars="0123456789()[],'/*abcdefgh@:$%{}IJKLMNOPQRSTUVWXYZ&+-.;<=>?!^_|~ijklmnopqrstuvwxyzABCDEFGH`#\"\\ ",alphabet='qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  let groups=[],symbols=[],chk=1n;
  for(const c of source){const n=chars.indexOf(c);symbols.push(n&31);groups.push(n>>5);if(groups.length===3){symbols.push(groups[0]*9+groups[1]*3+groups[2]);groups=[];}}
  if(groups.length===1)symbols.push(groups[0]);if(groups.length===2)symbols.push(groups[0]*3+groups[1]);
  symbols.push(...Array(8).fill(0));
  for(const n of symbols){const top=chk>>35n;chk=((chk&0x7ffffffffn)<<5n)^BigInt(n);[0xf5dee51989n,0xa9fdca3312n,0x1bab10e32dn,0x3706b1677an,0x644d626ffdn].forEach((g,i)=>{if((top>>BigInt(i))&1n)chk^=g;});}
  chk^=1n;return source+'#'+Array.from({length:8},(_,i)=>alphabet[Number((chk>>BigInt(5*(7-i)))&31n)]).join('');
}
function encode(type,value){return new UREncoder(new UR(cbor(value),type),10000).nextPart();}
const pub=Buffer.from('0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798','hex');
const raw=Buffer.alloc(78);raw.writeUInt32BE(0x0488b21e);raw[4]=3;raw.writeUInt32BE(0x80000000,9);pub.copy(raw,45);
const xpub=bs58check.encode(raw),origin='[deadbeef/84h/0h/0h]',key=origin+xpub;
const descriptor=checksum('wpkh('+key+'/0/*)'),change=checksum('wpkh('+key+'/1/*)');
const wallet={label:'Specter fixture',blockheight:481824,descriptor,branches:[change]};
const json=JSON.stringify(wallet);
const encoder=new UREncoder(UR.fromBuffer(Buffer.from(json)),60);
const fountain=Array.from({length:24},()=>encoder.nextPart());
const hd=map([[3,pub],[4,Buffer.alloc(32)],[6,tag(304,map([[1,[84,true,0,true,0,true]],[2,0xdeadbeef]]))],[7,tag(304,map([[1,[0,false,[],false]]]))]]);
const output=tag(404,tag(303,hd));
const modern=tag(40308,map([[1,'wpkh(@0)'],[2,[tag(40303,hd)]]]));
const fixture={xpub,key,descriptor,change,wallet,
  specter:{name:'Specter fixture',recv_descriptor:descriptor,change_descriptor:change,keys:[{xpub,original:xpub,fingerprint:'deadbeef',derivation:"m/84'/0'/0'"}]},
  urBytes:new UREncoder(UR.fromBuffer(Buffer.from(json)),10000).nextPart(),fountain,
  urHdkey:encode('crypto-hdkey',hd),urOutput:encode('crypto-output',output),urAccount:encode('crypto-account',map([[1,0xdeadbeef],[2,[tag(308,output)]]])),
  urModern:encode('output-descriptor',modern),
  officialOutput:encode('output-descriptor',tag(40308,map([[1,'pk(@0)'],[2,[tag(40306,map([[3,Buffer.from('03e220e776d811c44075a4a260734445c8967865f5357ba98ead3bc6a6552c36f2','hex')]]))]]]))),
  urPrivate:encode('crypto-hdkey',new Map([...hd,[2,true]])),
  urPsbt:encode('crypto-psbt',Buffer.from('not a wallet export')),
};
const target=new URL('../../app/tests/fixtures/',import.meta.url);mkdirSync(target,{recursive:true});
const file=new URL('wallet-qr-exports.json',target);
// Keep the independently generated Specter-Python BCUR fixtures.
if(existsSync(file)){
  const previous=JSON.parse(readFileSync(file,'utf8'));
  for(const key of ['legacySingle','legacyHashed','legacyParts'])if(previous[key])fixture[key]=previous[key];
}
writeFileSync(file,JSON.stringify(fixture,null,2)+'\n');
