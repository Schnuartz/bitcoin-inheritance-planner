// BC-UR framing uses the established Ngrave implementation. Public registry values
// are converted without deriving keys, scripts or addresses from wallet secrets.
import {URDecoder} from '@ngraveio/bc-ur';
import bytewords from '@ngraveio/bc-ur/dist/bytewords.js';
import bs58check from 'bs58check';
import {bech32,bech32m} from 'bech32';
const MAX=131072, MAX_PARTS=512;
const text=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
function requireValue(ok){if(!ok) throw new Error('Invalid or unsupported wallet QR data');}

// Small, bounded CBOR reader. Numeric maps avoid object/prototype interpretation.
export function readCbor(bytes){
  bytes=Buffer.from(bytes);requireValue(bytes.length<=MAX);
  let pos=0,items=0;
  function read(depth=0){
    requireValue(depth<48 && ++items<16000 && pos<bytes.length);
    const first=bytes[pos++],major=first>>5,ai=first&31;
    let n=ai;
    if(ai>=24){
      const count={24:1,25:2,26:4,27:8}[ai];requireValue(count && pos+count<=bytes.length);
      n=0;for(let i=0;i<count;i++) n=n*256+bytes[pos++];requireValue(Number.isSafeInteger(n));
    }
    if(major===0) return n;
    if(major===1) return -1-n;
    if(major===2 || major===3){requireValue(pos+n<=bytes.length);const b=bytes.subarray(pos,pos+n);pos+=n;return major===2?b:text(b);}
    if(major===4){requireValue(n<16000);return Array.from({length:n},()=>read(depth+1));}
    if(major===5){requireValue(n<8000);const map=new Map();for(let i=0;i<n;i++){const k=read(depth+1);requireValue(!map.has(k));map.set(k,read(depth+1));}return map;}
    if(major===6) return {tag:n,value:read(depth+1)};
    requireValue(major===7 && [20,21,22].includes(ai));return ai===20?false:ai===21?true:null;
  }
  const result=read();requireValue(pos===bytes.length);return result;
}
const unwrap=v=>v && typeof v.tag==='number'?v.value:v;
function path(item){
  const m=unwrap(item);requireValue(m instanceof Map);
  const parts=m.get(1)||[];requireValue(Array.isArray(parts) && parts.length<=64);
  let out=[];
  for(let i=0;i<parts.length;){
    const index=parts[i++];
    if(Array.isArray(index) && index.length){out.push('<'+path(new Map([[1,index]])).join(';')+'>');continue;}
    const hardened=parts[i++];requireValue(typeof hardened==='boolean');
    requireValue(Array.isArray(index) && index.length===0 || Number.isInteger(index) && index>=0 && index<0x80000000);
    out.push((Array.isArray(index)?'*':index)+(hardened?"'":''));
  }
  return out;
}
function fingerprint(n){requireValue(Number.isInteger(n) && n>=0 && n<=0xffffffff);return n.toString(16).padStart(8,'0');}
function hdkey(item){
  const m=unwrap(item);requireValue(m instanceof Map && !m.get(1) && !m.get(2));
  const key=m.get(3),chain=m.get(4),origin=unwrap(m.get(6)),children=m.get(7),info=unwrap(m.get(5));
  requireValue(Buffer.isBuffer(key) && key.length===33 && [2,3].includes(key[0]) && Buffer.isBuffer(chain) && chain.length===32);
  requireValue(!info || info instanceof Map && (!info.get(1) || info.get(1)===0) && [undefined,0,1].includes(info.get(2)));
  const components=origin?path(origin):[], depth=origin?.get(3)??components.length;
  requireValue(Number.isInteger(depth) && depth>=components.length && depth<=255);
  let index=components.at(-1),child=0;
  if(index){requireValue(/^\d+'?$/.test(index));child=Number(index.replace("'",''))+(index.endsWith("'")?0x80000000:0);}
  const raw=Buffer.alloc(78);raw.writeUInt32BE(info?.get(2)===1?0x043587cf:0x0488b21e,0);raw[4]=depth;
  raw.writeUInt32BE(m.get(8)??0,5);raw.writeUInt32BE(child,9);chain.copy(raw,13);key.copy(raw,45);
  const fp=origin?.get(2),prefix=fp===undefined?'':'['+fingerprint(fp)+(components.length?'/'+components.join('/'):'')+']';
  return prefix+bs58check.encode(raw)+(children?'/'+path(children).join('/'):'');
}
function address(item){
  const m=unwrap(item),info=unwrap(m.get(1)),network=info?.get(2)||0,data=m.get(3),kind=m.get(2)||0;
  requireValue([0,1].includes(network) && (!info || !info.get(1)) && Buffer.isBuffer(data));
  if(kind===0 || kind===1){requireValue(data.length===20);return bs58check.encode(Buffer.concat([Buffer.from([network?(kind?196:111):(kind?5:0)]),data]));}
  requireValue(kind===2 && [20,32].includes(data.length));
  return bech32.encode(network?'tb':'bc',[0,...bech32.toWords(data)]);
}
function key(item){
  requireValue(item && item.tag);
  if([303,40303].includes(item.tag)) return hdkey(item);
  if([306,40306].includes(item.tag)){const m=item.value,b=m.get(3);requireValue(!m.get(2) && (!m.get(1) || m.get(1)===0) && Buffer.isBuffer(b) && [33,65].includes(b.length));return b.toString('hex');}
  if([307,40307].includes(item.tag)) return address(item);
  throw new Error('Unsupported public key registry');
}
function output(item){
  if([308,40308].includes(item?.tag)) return output(item.value);
  if(item instanceof Map){
    const source=item.get(1),keys=item.get(2)||[];requireValue(typeof source==='string' && Array.isArray(keys) && keys.length<=256);
    const result=source.replace(/@(\d+)/g,(_,n)=>{requireValue(keys[Number(n)]);return key(keys[Number(n)]);});
    requireValue(!result.includes('@'));return result;
  }
  const expressions={400:'sh',401:'wsh',402:'pk',403:'pkh',404:'wpkh',405:'combo',406:'multi',407:'sortedmulti',408:'addr',409:'raw',410:'tr'};
  const expression=expressions[item?.tag];requireValue(expression);
  const inner=item.value;
  if([406,407].includes(item.tag)){
    requireValue(inner instanceof Map && Array.isArray(inner.get(2)) && inner.get(2).length<=256 && inner.get(1)>0 && inner.get(1)<=inner.get(2).length);
    return expression+'('+inner.get(1)+','+inner.get(2).map(key).join(',')+')';
  }
  return expression+'('+([400,401].includes(item.tag)?output(inner):key(inner))+')';
}
function publicText(ur){
  const data=readCbor(ur.cbor),item=unwrap(data);
  if(ur.type==='bytes'){requireValue(Buffer.isBuffer(item));return text(item);}
  if(['crypto-hdkey','hdkey'].includes(ur.type)) return hdkey(item);
  if(['crypto-output','output-descriptor'].includes(ur.type)) return output(data);
  if(['crypto-account','account-descriptor'].includes(ur.type)){
    requireValue(item instanceof Map && Array.isArray(item.get(2)) && item.get(2).length<=256);
    return JSON.stringify({descriptors:item.get(2).map(d=>({descriptor:output(d)}))});
  }
  throw new Error('This QR contains no public wallet export');
}

export function createURSession(){
  let decoder=new URDecoder(),identity='',seen=new Set();
  return {receive(frame){
    requireValue(frame.length<=16384 && seen.size<4096);
    const [type,components]=URDecoder.parse(frame);
    requireValue(['bytes','crypto-hdkey','hdkey','crypto-output','output-descriptor','crypto-account','account-descriptor'].includes(type));
    let id=type;
    if(components.length===2){
      const [seq,count]=URDecoder.parseSequenceComponent(components[0]);
      requireValue(seq<=0xffffffff && count<=MAX_PARTS);
      const part=readCbor(Buffer.from(bytewords.decode(components[1],bytewords.STYLES.MINIMAL),'hex'));
      requireValue(Array.isArray(part) && part.length===5 && part[0]===seq && part[1]===count && part[2]>0 && part[2]<=MAX && part[4]?.length<=16384 && Math.ceil(part[2]/part[4].length)===count);
      id+=':'+count+':'+part[2]+':'+part[3];
    }
    requireValue(!identity || identity===id);identity=id;
    if(!seen.has(frame.toLowerCase())){decoder.receivePart(frame);seen.add(frame.toLowerCase());}
    requireValue(!decoder.isError());
    if(decoder.isSuccess()) return {text:publicText(decoder.resultUR()),progress:1};
    return {progress:Math.min(.99,decoder.estimatedPercentComplete()),received:decoder.receivedPartIndexes().length,total:decoder.expectedPartCount()};
  }};
}

export function unwrapBytes(bytes){const value=unwrap(readCbor(bytes));requireValue(Buffer.isBuffer(value));return text(value);}
export function base32Decode(encoded){
  requireValue(encoded.length<=MAX*2 && /^[qpzry9x8gf2tvdw0s3jn54khce6mua7l]+$/i.test(encoded));
  const chars='qpzry9x8gf2tvdw0s3jn54khce6mua7l',gen=[0x3b6a57b2,0x26508e6d,0x1ea119fa,0x3d4233dd,0x2a1462b3];
  let chk=0x20,acc=0,bits=0;const out=[];
  for(let i=0;i<encoded.length;i++){
    const v=chars.indexOf(encoded[i].toLowerCase()),top=chk>>>25;chk=((chk&0x1ffffff)<<5)^v;
    for(let j=0;j<5;j++)if((top>>>j)&1)chk^=gen[j];
    if(i<encoded.length-6){acc=(acc<<5)|v;bits+=5;if(bits>=8){bits-=8;out.push((acc>>>bits)&255);}}
  }
  requireValue((chk>>>0)===0x3fffffff && bits<5 && (!bits || !(acc&((1<<bits)-1))));return Buffer.from(out);
}
