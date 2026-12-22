/* QR camera/image reader. Decoder: vendored jsQR 1.4.0 (Apache-2.0). No network requests. */
(function(){
  'use strict';
  function tr(de,en){ return window.LANG==='de'?de:en; }
  function shape(value,kind){
    return kind==='address'
      ? /^(?:[13mn2][1-9A-HJ-NP-Za-km-z]{25,34}|(?:bc1|tb1|bcrt1)[ac-hj-np-z02-9]{11,87})$/i.test(value)
      : /^(?:[xyzYZtuvUV]pub)[1-9A-HJ-NP-Za-km-z]{107,108}$/.test(value);
  }
  async function base58Data(value){
    var alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz', n=0n;
    for(var c of value){ var d=alphabet.indexOf(c); if(d<0) return null; n=n*58n+BigInt(d); }
    var bytes=[];
    while(n){ bytes.unshift(Number(n&255n)); n>>=8n; }
    for(var i=0;value[i]==='1';i++) bytes.unshift(0);
    if(bytes.length<5) return null;
    var raw=new Uint8Array(bytes), data=raw.slice(0,-4);
    var first=await crypto.subtle.digest('SHA-256',data);
    var hash=new Uint8Array(await crypto.subtle.digest('SHA-256',first));
    return hash.slice(0,4).every(function(b,i){return b===raw[raw.length-4+i];})?data:null;
  }
  function segwitValid(value){
    if(value!==value.toLowerCase() && value!==value.toUpperCase()) return false;
    value=value.toLowerCase();
    var sep=value.lastIndexOf('1'), hrp=value.slice(0,sep), chars='qpzry9x8gf2tvdw0s3jn54khce6mua7l';
    var data=Array.from(value.slice(sep+1),function(c){return chars.indexOf(c);});
    if(data.some(function(n){return n<0;}) || data.length<7 || data[0]>16) return false;
    var values=Array.from(hrp,function(c){return c.charCodeAt(0)>>5;}).concat([0],Array.from(hrp,function(c){return c.charCodeAt(0)&31;}),data);
    var chk=1, gen=[0x3b6a57b2,0x26508e6d,0x1ea119fa,0x3d4233dd,0x2a1462b3];
    values.forEach(function(v){var top=chk>>>25; chk=((chk&0x1ffffff)<<5)^v; for(var i=0;i<5;i++) if((top>>>i)&1) chk^=gen[i];});
    var payload=data.slice(1,-6), bits=payload.length*5, len=Math.floor(bits/8), padding=bits%8;
    return (chk>>>0)===(data[0]===0?1:0x2bc830a3) && len>=2 && len<=40
      && (data[0]!==0 || len===20 || len===32) && padding<5 && (!padding || !(payload[payload.length-1]&((1<<padding)-1)));
  }
  window.validatePublicQr=async function(value,kind){
    value=String(value||'').trim();
    if(kind==='address' && /^bitcoin:/i.test(value)) value=value.slice(8).split('?')[0];
    if(!shape(value,kind)) return null;
    if(kind==='address' && /^(bc1|tb1|bcrt1)/i.test(value)) return segwitValid(value)?value:null;
    var data=await base58Data(value);
    if(!data) return null;
    if(kind==='address') return data.length===21 && [0,5,111,196].indexOf(data[0])>=0?value:null;
    return data.length===78 && (data[45]===2 || data[45]===3)?value:null;
  };
  window.publicQrScanButton=function(kind){
    return '<button type="button" class="btn btn-subtle" style="margin-top:6px;" data-qr-kind="'+(kind==='address'?'address':kind==='descriptor'?'descriptor':'xpub')+'" onclick="openPublicQrScanner(this)">'+tr('Scannen / importieren','Scan / import')+'</button>';
  };
  var activeClose=null;
  window.openPublicQrScanner=function(button){
    if(activeClose) activeClose();
    var input=button.parentElement.querySelector('input,textarea'), kind=button.dataset.qrKind;
    if(!input) return;
    var ov=document.createElement('div'), stream=null, timer=null, closed=false, busy=false,choosing=false;
    var session=window.createPublicWalletImportSession(kind);
    ov.className='modal-overlay modal-center';
    ov.innerHTML='<div class="modal-box modal-visible" style="max-height:calc(100dvh - 40px);overflow-y:auto;" role="dialog" aria-modal="true" aria-labelledby="qr-scan-title">'
      +'<h3 id="qr-scan-title">'+(kind==='address'?tr('Bitcoin-Adresse importieren','Import Bitcoin address'):kind==='descriptor'?tr('Wallet importieren','Import wallet'):tr('xPub importieren','Import xPub'))+'</h3>'
      +'<p>'+tr('QR-Code vor die Kamera halten oder eine Exportdatei auswählen. Bei animierten QR-Codes die Kamera ruhig halten, bis alle Teile gelesen sind. Alles bleibt auf diesem Gerät.','Hold the QR code in front of the camera or choose an export file. For animated QR codes, keep the camera steady until all parts are read. Everything stays on this device.')+'</p>'
      +'<video autoplay muted playsinline style="width:100%;max-height:42vh;background:#000;border-radius:8px;"></video>'
      +'<p class="mini-note" role="status" aria-live="polite"></p>'
      +'<div data-candidates></div>'
      +'<input type="file" accept="image/*,.txt,.json,.pub,.desc,application/json,text/plain" multiple hidden>'
      +'<details><summary>'+tr('Exporttext einfügen','Paste export text')+'</summary><textarea class="form-control" rows="3" maxlength="131072" aria-label="'+tr('Öffentlicher Wallet-Export','Public wallet export')+'"></textarea><button type="button" class="btn btn-subtle" data-paste>'+tr('Text übernehmen','Import text')+'</button></details>'
      +'<div class="modal-actions" style="flex-wrap:wrap;"><button type="button" class="btn btn-ghost" data-close>'+tr('Abbrechen','Cancel')+'</button>'
      +'<button type="button" class="btn btn-ghost" data-reset>'+tr('Neu starten','Restart')+'</button>'
      +'<button type="button" class="btn btn-primary" data-image>'+tr('Datei / QR-Bild','File / QR image')+'</button></div></div>';
    document.body.appendChild(ov);
    var video=ov.querySelector('video'), status=ov.querySelector('[role="status"]'), file=ov.querySelector('input');
    var canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true});
    function stop(){ if(stream) stream.getTracks().forEach(function(t){t.stop();}); stream=null; video.srcObject=null; }
    function close(){
      if(closed) return; closed=true; clearTimeout(timer); stop(); ov.remove(); activeClose=null;
      window.removeEventListener('pagehide',close); document.removeEventListener('visibilitychange',hidden);
      if(button.isConnected) button.focus({preventScroll:true});
    }
    function hidden(){if(document.hidden) close();}
    activeClose=close;
    window.addEventListener('pagehide',close); document.addEventListener('visibilitychange',hidden);
    function apply(candidate){
      if(closed) return false;
      if(!input.isConnected){close(); return false;}
      input.value=candidate.value; input.dispatchEvent(new Event('input',{bubbles:true}));
      if(typeof window.applyPublicWalletMetadata==='function')window.applyPublicWalletMetadata(input,candidate);
      close(); return true;
    }
    async function accept(text){
      try{
        var result=await session.receive(text);
        if(closed || choosing) return false;
        if(!result.candidates){status.textContent=tr('Scan-Fortschritt: ','Scan progress: ')+Math.round(result.progress*100)+'%'+(result.total?' ('+result.received+'/'+result.total+')':'');return false;}
        if(result.candidates.length===1)return apply(result.candidates[0]);
        choosing=true;stop();
        status.textContent=tr('Mehrere Konten oder Schlüssel gefunden. Bitte den passenden Eintrag auswählen.','Several accounts or keys found. Choose the matching entry.');
        var list=ov.querySelector('[data-candidates]');list.replaceChildren();
        result.candidates.forEach(function(candidate){
          var option=document.createElement('button');option.type='button';option.className='btn btn-subtle';option.style.cssText='width:100%;margin-bottom:8px;white-space:normal;overflow-wrap:anywhere;text-align:left;';
          option.textContent=[candidate.label,candidate.derivation,candidate.fingerprint,candidate.value.slice(0,40)+'…'].filter(Boolean).join(' · ');
          option.onclick=function(){apply(candidate);};list.appendChild(option);
        });
        list.querySelector('button').focus();return false;
      }catch(e){if(!closed)status.textContent=tr('Kein gültiger öffentlicher Wallet-Export für dieses Feld. Prüfe Format und Prüfsumme; bei einem anderen QR-Code bitte neu starten.','No valid public wallet export for this field. Check the format and checksum; restart when scanning a different QR code.');return false;}
    }
    async function decode(source,width,height){
      var scale=Math.min(1,1200/Math.max(width,height));
      canvas.width=Math.round(width*scale); canvas.height=Math.round(height*scale);
      ctx.drawImage(source,0,0,canvas.width,canvas.height);
      var pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
      var qr=window.jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
      return qr?accept(qr.data):false;
    }
    async function tick(){
      if(closed) return;
      if(!busy && !choosing && video.readyState>=2 && video.videoWidth){
        busy=true;
        try{await decode(video,video.videoWidth,video.videoHeight);}catch(e){status.textContent=tr('QR-Code konnte nicht gelesen werden.','Unable to read QR code.');}
        busy=false;
      }
      if(!closed) timer=setTimeout(tick,180);
    }
    ov.querySelector('[data-close]').onclick=close;
    ov.querySelector('[data-image]').onclick=function(){file.click();};
    ov.querySelector('[data-paste]').onclick=function(){if(!choosing)accept(ov.querySelector('textarea').value);};
    ov.querySelector('[data-reset]').onclick=function(){close();window.openPublicQrScanner(button);};
    file.onchange=async function(){
      var selected=Array.from(file.files);if(!selected.length || choosing)return;
      for(var entry of selected){
        if(closed || choosing)break;
        var image;
        try{
          status.textContent='';
          if(entry.type.startsWith('image/')){
            if(entry.size>20*1024*1024)throw new Error('size');
            image=await createImageBitmap(entry);if(closed)return;
            if(!await decode(image,image.width,image.height) && !closed && !status.textContent)status.textContent=tr('Kein QR-Code erkannt. Wähle ein schärferes Bild.','No QR code found. Choose a clearer image.');
          }else{
            if(entry.size>131072)throw new Error('size');
            await accept(await entry.text());
          }
        }catch(e){if(!closed)status.textContent=tr('Datei nicht lesbar. Exportdateien bis 128 KB oder QR-Bilder bis 20 MB verwenden.','Cannot read file. Use export files up to 128 KB or QR images up to 20 MB.');}
        finally{if(image)image.close();}
      }
      file.value='';
    };
    ov.onmousedown=function(e){if(e.target===ov) close();};
    ov.onkeydown=function(e){
      if(e.key==='Escape') close();
      if(e.key==='Tab'){
        var focusable=Array.from(ov.querySelectorAll('button,textarea,summary')).filter(function(el){return el.getClientRects().length;});
        var first=focusable[0],last=focusable[focusable.length-1];
        if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus();}
        else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
      }
    };
    ov.querySelector('[data-close]').focus();
    if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
      status.textContent=tr('Keine Kamera verfügbar. Nutze HTTPS oder localhost, oder wähle ein QR-Bild.','Camera unavailable. Use HTTPS or localhost, or choose a QR image.'); return;
    }
    status.textContent=tr('Kamera wird geöffnet …','Opening camera …');
    navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false}).then(async function(s){
      if(closed || choosing){s.getTracks().forEach(function(t){t.stop();}); return;}
      stream=s; video.srcObject=s; await video.play();
      if(closed) return;
      status.textContent=tr('QR-Code vor die Kamera halten.','Hold the QR code in front of the camera.'); tick();
    }).catch(function(){stop(); if(!closed) status.textContent=tr('Kamera nicht verfügbar oder Zugriff abgelehnt. Du kannst stattdessen ein QR-Bild auswählen.','Camera unavailable or permission denied. You can choose a QR image instead.');});
  };
})();
