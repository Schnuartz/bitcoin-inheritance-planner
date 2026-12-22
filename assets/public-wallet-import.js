/* Public wallet exports: Specter DIY/Desktop, Core descriptors and BC-UR.
   No key derivation or transaction signing is performed here. */
(function(){
  'use strict';
  var MAX=131072,MAX_ENTRIES=256;
  function check(ok){if(!ok) throw new Error('Invalid public wallet export');}
  function secret(s){
    return /(?:[xyzYZtuvUV]prv)[1-9A-HJ-NP-Za-km-z]{20,}|\b[5KL][1-9A-HJ-NP-Za-km-z]{50,51}\b/.test(s)
      || (typeof window.looksLikeSecret==='function' && window.looksLikeSecret(s));
  }
  function checksumValid(value){
    if(!value.includes('#')) return true;
    var split=value.split('#');if(split.length!==2 || split[1].length!==8) return false;
    // Bitcoin Core's BIP-380 descriptor checksum (MIT, Pieter Wuille).
    var chars="0123456789()[],'/*abcdefgh@:$%{}IJKLMNOPQRSTUVWXYZ&+-.;<=>?!^_|~ijklmnopqrstuvwxyzABCDEFGH`#\"\\ ";
    var alphabet='qpzry9x8gf2tvdw0s3jn54khce6mua7l',groups=[],symbols=[];
    for(var c of split[0]){var n=chars.indexOf(c);if(n<0)return false;symbols.push(n&31);groups.push(n>>5);if(groups.length===3){symbols.push(groups[0]*9+groups[1]*3+groups[2]);groups=[];}}
    if(groups.length===1) symbols.push(groups[0]);else if(groups.length===2) symbols.push(groups[0]*3+groups[1]);
    for(var cc of split[1]){var idx=alphabet.indexOf(cc);if(idx<0)return false;symbols.push(idx);}
    var chk=1n,gen=[0xf5dee51989n,0xa9fdca3312n,0x1bab10e32dn,0x3706b1677an,0x644d626ffdn];
    symbols.forEach(function(v){var top=chk>>35n;chk=((chk&0x7ffffffffn)<<5n)^BigInt(v);for(var i=0;i<5;i++)if((top>>BigInt(i))&1n)chk^=gen[i];});
    return chk===1n;
  }
  window.publicDescriptorChecksumValid=checksumValid;
  async function keyCandidate(value,label){
    var m=String(value||'').trim().match(/^(?:\[([a-fA-F0-9]{8})((?:\/\d+(?:h|H|')?)*)\])?([xyzYZtuvUV]pub[1-9A-HJ-NP-Za-km-z]+)((?:\/(?:\d+|\*|<\d+(?:;\d+)+>|\{\d+(?:,\d+)+\}))*)$/);
    if(!m || !await window.validatePublicQr(m[3],'xpub')) return null;
    var indexes=(m[2]||'').match(/\d+/g)||[];if(indexes.some(function(n){return Number(n)>=0x80000000;}))return null;
    return {value:m[0],label:label||m[3].slice(0,12)+'…',fingerprint:m[1]||'',derivation:m[1]?'m'+(m[2]||'').replace(/[hH]/g,"'"):''};
  }
  async function descriptorCandidate(value,label,branches){
    value=String(value||'').trim();
    if(!/^(?:sh|wsh|pk|pkh|wpkh|tr|multi|sortedmulti|combo|raw|addr)\(/.test(value) || secret(value) || !checksumValid(value)) return null;
    var source=value.split('#')[0],stack=[],pairs={')':'(',']':'[','}':'{','>':'<'};
    for(var c of source){if('([{<'.includes(c))stack.push(c);else if(')]}>'.includes(c) && stack.pop()!==pairs[c])return null;if(stack.length>64)return null;}
    if(stack.length || !source.endsWith(')') || /\s/.test(source))return null;
    var keys=source.match(/(?:\[[^\]]+\])?[xyzYZtuvUV]pub[1-9A-HJ-NP-Za-km-z]+(?:\/(?:\d+|\*|<\d+(?:;\d+)+>|\{\d+(?:,\d+)+\}))*/g)||[];
    if(keys.length>MAX_ENTRIES) return null;
    for(var key of keys)if(!await keyCandidate(key))return null;
    if(!keys.length && !/(?:[a-fA-F0-9]{64}|[a-fA-F0-9]{66}|[a-fA-F0-9]{130})/.test(source) && !/^(?:addr|raw)\(/.test(source))return null;
    return {value:value,label:label||'Descriptor',branches:branches||[]};
  }
  window.parsePublicWalletExport=async function(value,kind){
    check(typeof value==='string' && value.length<=MAX);value=value.replace(/^\uFEFF/,'').trim();
    check(!secret(value));
    if(kind==='address'){
      var address=await window.validatePublicQr(value,'address');check(address);return [{value:address,label:address}];
    }
    var result=[];
    function add(item){if(item && !result.some(function(x){return x.value===item.value;})){check(result.length<MAX_ENTRIES);result.push(item);}}
    async function addKey(v,label,fp,derivation){
      if(typeof v!=='string')return;
      if(fp && !v.startsWith('[')){
        fp=String(fp);if(!/^[a-fA-F0-9]{8}$/.test(fp))return;
        derivation=String(derivation||'m');if(!/^m(?:\/\d+(?:h|H|')?)*$/.test(derivation))return;
        v='['+fp+derivation.slice(1)+']'+v;
      }
      add(await keyCandidate(v,label));
    }
    async function addDescriptor(v,label,branches){
      if(typeof v!=='string')return;
      if(kind==='descriptor'){
        var candidate=await descriptorCandidate(v,label);if(!candidate)return;
        var validBranches=[];
        for(var branch of branches||[]){check(typeof branch==='string');check(await descriptorCandidate(branch));if(branch!==v && !validBranches.includes(branch))validBranches.push(branch);}
        candidate.branches=validBranches;add(candidate);
      }else{
        if(!await descriptorCandidate(v))return;
        var matches=v.match(/(?:\[[^\]]+\])?[xyzYZtuvUV]pub[1-9A-HJ-NP-Za-km-z]+(?:\/(?:\d+|\*|<\d+(?:;\d+)+>|\{\d+(?:,\d+)+\}))*/g)||[];
        for(var key of matches)await addKey(key,label);
      }
    }
    async function json(obj,depth){
      check(depth<12 && obj && typeof obj==='object');
      if(Array.isArray(obj)){check(obj.length<=MAX_ENTRIES);for(var entry of obj)await json(entry,depth+1);return;}
      var label=typeof obj.label==='string'?obj.label:typeof obj.name==='string'?obj.name:'';
      var branches=[];
      if(obj.branches!==undefined){check(Array.isArray(obj.branches) && obj.branches.length<=MAX_ENTRIES);branches=obj.branches;}
      if(typeof obj.change_descriptor==='string')branches=[obj.change_descriptor].concat(branches);
      await addDescriptor(obj.descriptor||obj.recv_descriptor,label,branches);
      if(kind==='xpub'){
        await addKey(obj.original||obj._pub||obj.xpub,label,obj.fingerprint||obj.xfp,obj.derivation||obj.deriv);
        if(Array.isArray(obj.keys)){check(obj.keys.length<=MAX_ENTRIES);for(var key of obj.keys)await json(key,depth+1);}
        for(var type of ['bip44','bip49','bip84','bip86','bip48_1','bip48_2']){
          var account=obj[type];if(account && typeof account==='object')await addKey(account._pub||account.xpub,[label,type,account.deriv].filter(Boolean).join(' · '),obj.xfp,account.deriv);
        }
      }
      if(Array.isArray(obj.descriptors)){check(obj.descriptors.length<=MAX_ENTRIES);for(var d of obj.descriptors){if(typeof d==='string')await addDescriptor(d,label,[]);else await json(d,depth+1);}}
    }
    if(value.startsWith('{') || value.startsWith('[') && !/^\[[a-fA-F0-9]{8}(?:\/|\])/.test(value)){
      await json(JSON.parse(value),0);
    }else if(/^addwallet\s/i.test(value)){
      var amp=value.indexOf('&');check(amp>=0);await addDescriptor(value.slice(amp+1),value.slice(10,amp).trim(),[]);
    }else if(/^(?:#|Name:|Policy:)/.test(value) && /Policy:/.test(value)){
      // Coldcard/BlueWallet multisig coordination format also accepted by Specter.
      var name='',format='',threshold=0,total=0,deriv='',keys=[];
      for(var line of value.split(/\r?\n/)){
        var commentDeriv=line.match(/^\s*#\s*derivation:\s*(.*?)\s*$/i);
        if(commentDeriv){deriv=commentDeriv[1];continue;}
        var pair=line.match(/^\s*([^:]+):\s*(.*?)\s*$/);if(!pair || line.trim().startsWith('#'))continue;
        if(pair[1]==='Name')name=pair[2];else if(pair[1]==='Format')format=pair[2];else if(pair[1]==='Derivation')deriv=pair[2];
        else if(pair[1]==='Policy'){var policy=pair[2].match(/^(\d+) of (\d+)$/);check(policy);threshold=Number(policy[1]);total=Number(policy[2]);}
        else if(/^[a-fA-F0-9]{8}$/.test(pair[1])){check(/^m(?:\/\d+(?:h|H|')?)*$/.test(deriv));keys.push('['+pair[1]+deriv.slice(1)+']'+pair[2]+'/{0,1}/*');}
      }
      check(keys.length===total && total<=MAX_ENTRIES && threshold>0 && threshold<=total);
      var multi='sortedmulti('+threshold+','+keys.join(',')+')';
      if(format==='P2WSH')multi='wsh('+multi+')';else if(format==='P2WSH-P2SH')multi='sh(wsh('+multi+'))';else if(format==='BIP45')multi='sh('+multi+')';else check(false);
      await addDescriptor(multi,name,[]);
    }else{
      if(kind==='descriptor')await addDescriptor(value,'',[]);
      else for(var row of value.split(/\r?\n/)){if(row.trim())await addKey(row.trim());}
    }
    check(result.length);return result;
  };

  function base64Text(value){
    check(value.length<=MAX*2 && /^[A-Za-z0-9+/]*={0,2}$/.test(value));
    var raw=atob(value),bytes=Uint8Array.from(raw,function(c){return c.charCodeAt(0);});check(bytes.length<=MAX);
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }
  window.createPublicWalletImportSession=function(kind){
    var parts=new Map(),identity='',total=0,length=0,ur=window.WalletQrTransport.createURSession();
    async function decodePayload(payload){
      try{return await window.parsePublicWalletExport(payload,kind);}catch(e){return window.parsePublicWalletExport(base64Text(payload),kind);}
    }
    async function legacy(encoded,checksum){
      var raw=window.WalletQrTransport.base32Decode(encoded);
      if(checksum){var expected=window.WalletQrTransport.base32Decode(checksum),actual=new Uint8Array(await crypto.subtle.digest('SHA-256',raw));check(expected.length===32 && actual.every(function(b,i){return b===expected[i];}));}
      return window.parsePublicWalletExport(window.WalletQrTransport.unwrapBytes(raw),kind);
    }
    return {async receive(frame){
      check(typeof frame==='string' && frame.length<=MAX*2);
      var m=frame.match(/^p(\d+)of(\d+) ([\s\S]*)$/i),bc=frame.match(/^ur:bytes\/(?:(\d+)of(\d+)\/)?(?:([a-z0-9]+)\/)?([a-z0-9]+)$/i);
      // Legacy BCUR uses Bech32 digits; modern UR uses only Bytewords letters.
      var isLegacy=bc && (bc[1] || bc[3] || /[0-9]/.test(bc[4]));
      if(m || isLegacy && bc[1]){
        var index=Number(m?m[1]:bc[1]),count=Number(m?m[2]:bc[2]),chunk=m?m[3]:bc[4],id=m?'text:'+count:'legacy:'+count+':'+bc[3];
        check(count>0 && count<=512 && index>0 && index<=count && (!identity || identity===id));identity=id;total=count;
        if(parts.has(index))check(parts.get(index)===chunk);else{length+=chunk.length;check(length<=MAX*2);parts.set(index,chunk);}
        if(parts.size<total)return {progress:parts.size/total,received:parts.size,total:total};
        var combined='';for(var i=1;i<=total;i++)combined+=parts.get(i);
        return {candidates:m?await decodePayload(combined):await legacy(combined,bc[3]),progress:1};
      }
      if(/^ur:/i.test(frame)){
        if(isLegacy)return {candidates:await legacy(bc[4],bc[3]),progress:1};
        check(!identity || identity==='ur');identity='ur';
        var decoded;
        try{decoded=ur.receive(frame);}catch(e){if(bc && !bc[1] && !bc[3])return {candidates:await legacy(bc[4]),progress:1};throw e;}
        return decoded.text!==undefined?{candidates:await window.parsePublicWalletExport(decoded.text,kind),progress:1}:decoded;
      }
      check(!identity);return {candidates:await decodePayload(frame),progress:1};
    }};
  };
})();
