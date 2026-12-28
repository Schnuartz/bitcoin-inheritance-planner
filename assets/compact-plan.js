/* Compact, print-only variant of the planner. Never ask for secrets in the browser. */
window.CompactPlan = (function(){
  'use strict';
  const t = (de,en) => LANG === 'de' ? de : en;
  const join = parts => parts.filter(Boolean).join(' · ');
  const num = i => String(i + 1).padStart(2,'0');
  const seedId = i => { const n=Number(i); return Number.isInteger(n) && n>=0 ? 'S'+(n+1) : 'S?'; };
  const hwId = i => { const n=Number(i); return Number.isInteger(n) && n>=0 ? 'H'+(n+1) : 'H?'; };
  const appId = (kind,i) => (kind === 'pc' ? 'PC' : t('Handy','Phone')) + ' ' + (i + 1);
  const note = () => t('Notiz','Note');
  const place = () => t('Ort','Location');
  const password = () => t('Passwort','Password');
  const icon = (src,fallback) => '<img class="cp-icon" src="' + esc(src || 'assets/bitcoin-icons/' + fallback + '.svg') + '" alt="">';
  const strong = text => '<strong>' + esc(text) + '</strong>';
  const small = text => '<span class="cp-meta">' + esc(text) + '</span>';
  const line = (...cells) => '<div class="cp-line">' + cells.join('') + '</div>';
  const row = (...lines) => '<div class="cp-row">' + lines.join('') + '</div>';
  const label = (src,title,detail,fallback='wallet') => '<div class="cp-label">' + icon(src,fallback)
    + '<div>' + strong(title) + (detail ? small(detail) : '') + '</div></div>';

  // A missing value is a real writing line. Never substitute a guessed account or key.
  function field(name,value,weight=1){
    const filled = value != null && String(value).trim() !== '';
    return '<div class="cp-field" style="flex-grow:' + weight + '"><span>' + esc(name) + '</span>'
      + (filled ? '<b>' + esc(value) + '</b>' : '<i></i>') + '</div>';
  }
  function section(title,rows,detail=''){
    if(!rows.length) return '';
    return '<section class="cp-section"><h2><span>' + esc(title) + '</span>' + small(detail) + '</h2>' + rows.join('') + '</section>';
  }

  function software(){
    const stars=state.seeds.map(()=>[]), other=[];
    for(const wallet of pdfSoftwareWallets()){
      wallet.id=appId(wallet.kind,wallet.i);
      if(!wallet.name) wallet.name=t('Wallet offen','Wallet unspecified');
      if(wallet.derived && wallet.seed!==null) stars[wallet.seed].push(wallet);
      else other.push(wallet);
    }
    return {stars,other};
  }

  // All geometry is in millimetres. Each spoke has a horizontal segment for
  // its index and word count. Stagger odd counts around a common centre.
  function star(seed,i,wallets){
    const single = wallets.length === 1;
    const h = Math.max(29,Math.ceil(wallets.length/2)*22);
    const cx = single ? 36 : 92, cy = h/2;
    let paths = '', cards = '';
    wallets.forEach((w,k) => {
      const left = !single && k%2 === 0;
      const n = left ? Math.ceil(wallets.length/2) : Math.floor(wallets.length/2) || 1;
      const y = h*(Math.floor(k/2)+0.5)/n;
      const x = left ? 46 : (single ? 110 : 138);
      const dir = left ? -1 : 1;
      const bend = x - dir*(single ? 45 : 26);
      paths += '<path d="M'+cx+' '+cy+' C'+(cx+dir*11)+' '+cy+' '+(bend-dir*6)+' '+y+' '+bend+' '+y+' H'+(x-dir*0.8)+'"/>'
        + '<path class="cp-tip" d="M'+(x-dir*3)+' '+(y-1.25)+' l'+(dir*2.7)+' 1.25 l'+(-dir*2.7)+' 1.25 Z"/>';
      const index = w.index || '_____';
      const longIndex = index.length > 10;
      cards += '<div class="cp-edge" style="left:'+(x-dir*(single?26:14.5))+'mm;top:'+y+'mm">'
        + strong('Index '+(longIndex?'*':index)) + small(w.meta.words+' '+t('Wörter','words')) + '</div>'
        + '<div class="cp-leaf" style="'+(left?'left':'right')+':0;top:'+y+'mm">'
        + label(w.catalog.img,w.name,w.id) + line(field(note())) + '</div>';
    });
    const name = seed.name && seed.name.length<=11 ? seed.name : t('Seedphrase','Seed phrase');
    const chart = '<div class="cp-star'+(single?' cp-single':'')+'" style="height:'+h+'mm">'
      + '<svg viewBox="0 0 184 '+h+'" aria-hidden="true">'+paths+'</svg>'
      + '<div class="cp-hub" style="left:'+cx+'mm">'+small('BIP85')+strong(name)+small(seedId(i))+'</div>'+cards+'</div>';
    return chart + wallets.filter(w=>w.index.length>10).map(w=>line(field('* '+w.id+' · Index',w.index))).join('');
  }

  function otherWallet(w){
    const c=w.catalog, m=w.meta, modeMissing=!!(c.dualMode && !m.mode);
    const type=w.derived ? t('BIP85 · Quelle offen','BIP85 · source missing') :
      w.isAccount ? 'Custodial' : c.noSeed ? 'Recovery Kit' :
      c.federated ? t('Föderiert','Federated') :
      modeMissing ? t('Modus offen','Mode unspecified') :
      c.dualMode ? 'Non-custodial · '+m.words+' '+t('Wörter','words') : c.seed ? t('Eigener Seed','Own seed') : '';
    const app=label(c.img,w.name,join([w.id,type]));
    if(modeMissing){
      return row(line(app,field('Login'),field(password())),
        line(field('2FA / Recovery'),field(t('Seed / Backup','Seed / backup'),null,1.3),field(note())));
    }
    if(w.isAccount){
      const via=m.recoveryType==='phone'?t('Telefon','Phone'):m.recoveryType==='email'?t('E-Mail','Email'):'Login';
      return row(line(app,field(c.dualMode?via:'Login',c.dualMode?m.recoveryValue:null),field(password())),
        line(field('2FA / Recovery'),field(note())));
    }
    if(c.noSeed) return row(line(app,field('Recovery-Code'),field('Emergency Kit')),line(field('Login'),field(password())));
    if(c.federated) return row(line(app,field(t('Persönliches Backup','Personal backup')),field('PIN / '+password())),
      line(field('Federation'),field(note())));
    return row(line(app,field(w.derived?t('Quell-Seed','Source seed'):'Backup'),field('PIN / '+password())),
      w.derived?line(field('Index',w.index),field(t('Wörter','Words'),m.words),field(note())):'');
  }

  function cardId(value){
    const pair = /^(\d+)-(\d+)$/.exec(value);
    return pair ? hwId(pair[1])+' / SC'+pair[2] : 'Smartcard ____';
  }
  function deviceRef(seed,id){
    const options=(seed.deviceOpts||{})[id] || {};
    const match=/^\d+-(\d+)$/.exec(options.sc||'');
    const card=match ? 'SC'+match[1] : 'Smartcard ____';
    const tags=[options.pin && 'PIN', options.withSc && card, options.sdCard && 'SD'].filter(Boolean);
    return hwId(id) + (tags.length ? ' (' + tags.join(' + ') + ')' : '');
  }

  function backup(b,i){
    const types={paper:t('Papier','Paper'),paper_rip:t('Reißfestes Papier','Tear-resistant paper'),
      metal:t('Metall','Metal'),sd:t('SD unverschlüsselt','SD unencrypted'),smartcard:'Smartcard'};
    const title=join(['Backup B'+(i+1),types[b.type]||b.type,b.type==='metal'&&backupBrandName(b),
      b.type==='smartcard' && cardId(b.smartcard),state.offline && b.descriptorWithBackup && '+ Descriptor']);
    const first=line(strong(title),field(place(),null,1.3),field(note()));
    if(!backupIsPlain(b.type)) return row(first);
    const seal=t('Siegel-Nr.','Seal no.');
    if(!b.bagDigital) return row(first,line(field(seal),field(t('Ort des Beutels','Bag location'),null,1.5)));
    return row(first,line(field(seal,b.bagNo,1.1),field(L('bagColDate')),field(t('Gültig','Valid'),null,.65),
      field(t('Neues Siegel / Datum','Next seal / date'),null,1.5)));
  }

  // Keep the readable text even if a descriptor is too large for a static QR.
  function watchOnly(title,raw,qr){
    const value=cleanForQr(raw);
    const parts=value.match(/.{1,1200}/g) || [''];
    return parts.map((part,k)=>row('<div class="cp-watch"><div>'+strong(title+(parts.length>1?' · '+(k+1)+'/'+parts.length:''))
      +'<code>'+esc(part)+'</code></div>'+(k===0?qr:'')+'</div>'));
  }
  function accounts(w,id,pp){
    const rows=[], fp=validFingerprint(w.fp);
    let first=line(strong(id),fingerprintSquiggleFigure(fp,'cp-fp'),field('Fingerprint',fp),
      field(t('Pfad','Path'),state.offline?w.derivPath:null,1.4));
    if(pp) first+=line(field(t('Passphrase oder Ablageort','Passphrase or location'),null,1.6),field(t('Weitere Kopie','Other copy')));
    const formats=w.fmts && w.fmts.length ? w.fmts : [defFmt()];
    for(const f of formats){
      const count=Math.max(1,Math.min(IMPORT_MAX_ITEMS,Number(w.acc && w.acc[f])||1));
      const purposes=(w.pur && w.pur[f])||[];
      for(let a=0;a<count;a+=3){
        const cells=[];
        for(let b=a;b<Math.min(a+3,count);b++) cells.push(field(t('Konto #','Account #')+b,purposes[b]));
        rows.push(row(first,line(small((pp ? id+' · ' : '')+(ADDR_TYPES[f]||f)),...cells)));
        first='';
      }
    }
    if(state.offline && (w.xpub || w.derivPath)){
      const codes=(w.xpub?xpubQrBlock(w.xpub,'xPub'):'')+(w.derivPath?derivPathQrBlock(w.derivPath,t('Pfad','Path')):'');
      if(w.xpub) rows.push(...watchOnly(id+' · xPub',w.xpub,codes));
      else rows.push(row(line(field(id+' · xPub'),codes)));
    } else if(state.offline) rows.push(row(line(field(id+' · xPub'))));
    return rows;
  }
  function seedSection(s,i,derived){
    const rows=[];
    // The wizard allows ten apps. Also paginate larger imported plans.
    for(let k=0;k<derived.length;k+=10) rows.push(row(star(s,i,derived.slice(k,k+10))));
    rows.push(...accounts(s.wallet, t('Standard','Default'),false));
    (s.pp||[]).slice(0,s.passphrases).forEach((w,p)=>rows.push(...accounts(w,'Passphrase '+(p+1),true)));
    (s.backups||[]).forEach((b,k)=>rows.push(backup(b,k)));
    if(!s.backups.length) rows.push(row(line(field(t('Seed-Backup · Ort','Seed backup · location')),field(note()))));
    const devices=(s.devices||[]).map(d=>deviceRef(s,d)).join(', ');
    const title=t('Seedphrase','Seed phrase')+' '+seedId(i)+(s.name?'  /  '+s.name:'');
    return section(title,rows,join([devices,seedInMultisig(i)&&'Multisig',anyLianaCompanion()&&seedInAnyLiana(i)&&'Liana']));
  }


  function hardware(d,i){
    const c=getModel(d.model)||{}, id=hwId(i);
    const manual=d.model==='Andere'?d.manualCustom:((LANG==='de'&&c.manualDe)||c.manual);
    if(d.model==='OpenDime'){
      return [row(line(label(c.img,id+'  /  '+(pdfDeviceModelName(d)||'OpenDime'),c.url,'devices'),
        field('Name'),field(place(),null,1.3),field(t('Öffentliche Bitcoin-Adresse','Public Bitcoin address'),null,1.3)),
        manual?small(t('Anleitung  ','Manual  ')+manual):'')];
    }
    const rows=[row(line(label(c.img,id+'  /  '+(pdfDeviceModelName(d)||'Hardware'),c.url,'devices'),
      field('Name'),field(place(),null,1.3),field('PIN',null,.7)),
      c.antiPhish?line(field(t('Anti-Phishing-Wörter','Anti-phishing words'))):'',
      manual?small(t('Anleitung  ','Manual  ')+manual):'')];
    if(c.shield) for(let j=0;j<d.smartcards;j++){
      const sc=i+'-'+(j+1);
      const seeds=state.seeds.map((s,si)=>{
        const opt=(s.deviceOpts||{})[i];
        const used=opt && opt.withSc && opt.sc===sc && s.devices.includes(i);
        return used || s.backups.some(b=>b.type==='smartcard' && b.smartcard===sc) ? seedId(si) : '';
      }).filter(Boolean);
      rows.push(row(line(strong(cardId(sc)),field('Name',(d.smartcardNames||[])[j]),field('Seed',seeds.join(', '),.8),
        field('Anti-Phishing',null,1.6),field('PIN',null,.7))));
    }
    for(const a of d.companions||[]){
      const app=getCompanion(a.app)||{};
      const platform=a.platform==='Handy'?t('Handy','Phone'):a.platform;
      rows.push(row(line(label(app.img,id+'  /  '+(companionAppName(a)||'Companion'),join([platform,a.model,app.url])),
        field('App-PIN'),field(t('PIN hinterlegt bei','PIN stored at'),null,1.5))));
    }
    return rows;
  }

  function exchange(i){
    const c=exchangeAt(i)||{}, ex=state.ex;
    const kyc=c.label && c.label!=='Andere' ? c.kyc ? (c.kycFull?'Full KYC':'KYC') : t('Kein / wenig KYC','No / minimal KYC') : '';
    const methods={app:'TOTP',sms:'SMS',email:t('E-Mail','Email'),hw:t('Hardware-Key','Hardware key'),other:t('Andere','Other')};
    const values={hw:ex.twofaHwModel,sms:ex.twofaSmsNumber,email:ex.twofaEmailAddr};
    const factors=(ex.twofa[i]||[]).map(key=>join([methods[key],values[key] && (values[key][i]||'_____')]));
    return row(line(label(c.img,exDisplayName(i)||L('pdfEx'),join([kyc,c.url]),'exchange'),field('Login'),field(password(),null,1.4)),
      line(field('2FA',factors.join(' / '),1.4),field('2FA-Backup'),c.hasSeed?field('Seed-Backup'):''),
      c.serviceOnly?line(field(t('Ziel-Wallet','Destination wallet'))):'');
  }
  function accessRows(){
    const rows=[];
    if(state.pwm.use){
      const c=PASSWORD_MANAGERS.find(a=>a.label===state.pwm.app);
      rows.push(row(line(label(c&&c.img,pwmDisplayName()||L('pdfPwm'),'', 'password'),field(t('Gerät','Device')),field('Login-PIN',null,.85)),
        line(field(t('Master-Passwort oder Ablageort','Master password or location')))));
    }
    if(state.book.use) rows.push(row(line(strong(L('pdfBook')),field(place()))));
    if(state.dig.use) rows.push(row(line(strong(t('Digitale Plankopie','Digital plan copy')),
      field('SD / USB · '+place()),state.dig.enc===true?field(password(),null,1.3):state.dig.enc===false?small(t('Unverschlüsselt','Unencrypted')):field(t('Verschlüsselt?','Encrypted?')))));
    return rows;
  }

  function pathRows(path,title,pathName=''){
    const keys=(path.seeds||[]).map(seedId);
    for(const id of path.hot||[]){
      const match=/^(pc|phone)-(\d+)$/.exec(id);
      keys.push(match ? appId(match[1],Number(match[2])) : id);
    }
    const rows=[row(line(strong(title),field(t('Eigene Schlüssel','Own keys'),join([...keys,path.custom]))))];
    (path.cosigners||[]).forEach((c,j)=>{
      const who=join([pathName,'Cosigner '+(j+1)]);
      const desc=c.descriptorStored?t('hinterlegt','stored'):t('offen','unknown');
      rows.push(row(line(field(who,join([c.name,c.hwModel])),state.offline && c.xpub?'':field('xPub / '+place())),
        state.offline?line(field('Descriptor',join([desc,c.descriptorLocation]),1.5),field(t('Geprüft','Checked'),c.lastChecked)):''));
      if(state.offline && c.xpub) rows.push(...watchOnly(who+' · xPub',c.xpub,xpubQrBlock(c.xpub,'xPub')));
    });
    return rows;
  }
  function descriptorRows(wallet,refs){
    const rows=[];
    const devices=state.devices.map((d,i)=>((wallet.dbDevices||[]).includes(i) || (wallet.descriptorLoadedOnHardwareWallets||{})[i]) ? hwId(i) : '').filter(Boolean);
    const backups=refs.filter(b=>(wallet.dbBackups||[]).includes(b.key)).map(b=>seedId(b.si)+' / B'+(b.bi+1));
    const places=join([wallet.dbLianaApp && 'Liana',wallet.companionPc && (wallet.companion||'PC'),
      wallet.dbPwm && (pwmDisplayName()||L('pdfPwm')),wallet.dbBook && L('pdfBook'),
      wallet.descriptorInPasswordManager && t('Eigenkopie im Passwort-Manager','Own copy in password manager')]);
    rows.push(row(line(strong('Descriptor'),field('Hardware',state.offline?devices.join(', '):''),field('Backups',state.offline?backups.join(', '):'')),
      line(field(t('Passwort-Manager / weitere Orte','Password manager / other locations'),state.offline?places:''))));
    if(state.offline && wallet.descriptor){
      const d=wallet.descriptor;
      const qr=descriptorPlainQrBlock(d,'Descriptor')+descriptorQrBlock(d,'BC-UR');
      rows.push(...watchOnly('Descriptor',d,qr));
    }
    return rows;
  }
  function multisig(ms,i){
    const name=join(['Multisig '+(i+1),ms.name]);
    return section(name,[...pathRows(ms,ms.m+' / '+ms.n),...descriptorRows(ms,msBackupRefs(i))],ms.companion);
  }
  function liana(lw,i){
    const rows=[];
    [lw.primary,...lw.recoveries].forEach((p,k)=>{
      const units={days:t('Tage','days'),months:t('Monate','months'),years:t('Jahre','years')};
      const duration=units[p.timelockUnit] ? p.timelockValue+' '+units[p.timelockUnit] : '';
      const lock=k ? join([duration,lwTimelockBlocks(p)+' '+t('Blöcke','blocks')]) : '';
      const pathName=k?'Recovery '+k:t('Primär','Primary');
      rows.push(...pathRows(p,join([pathName,p.m+' / '+p.n,lock]),pathName));
    });
    return section(join(['Liana '+(i+1),lw.name]),rows.concat(descriptorRows(lw,lwBackupRefs(i))),LIANA_WEBSITE);
  }
  function timelock(){
    const tl=state.timelock;
    const to=tl.toW==='__custom__'?tl.toCustom:tl.toW;
    return section('Timelock Recovery',[row(line(field(t('Von','From'),tl.fromW),field(t('An','To'),to)),
      line(field(t('Separater Recovery-Plan · Ablageort','Separate recovery plan · location'))))],
      join([TIMELOCK_WEBSITE,tl.ritrek && RITREK_WEBSITE]));
  }

  function annualCheck(){
    const r=state.reminder||{}, date=r.on && r.date && PX.parseDate(r.date);
    const items=PX.buildChecklist().flatMap(g=>g.items.some(it=>it.custom)?g.items.map(it=>it.t):[g.t]);
    const rows=[];
    for(let i=0;i<items.length;i+=4){
      rows.push(row('<div class="cp-check">'+items.slice(i,i+4).map(text=>'<span>'+esc(text)+'</span>').join('')+'</div>'));
    }
    rows.push(row(line(field(L('bagColDate')),field(t('Geprüft von','Checked by')),field(t('Änderungen','Changes'),null,2))));
    return section(t('Jahres-Check','Yearly check'),rows,date?PX.fmtDayMonth(date):'');
  }

  function build(root){
    const {stars,other}=software();
    const parts=state.seeds.map((s,i)=>seedSection(s,i,stars[i]));
    parts.push(section(t('Hardware & Apps','Hardware & apps'),state.devices.flatMap(hardware)));
    parts.push(section(L('pdfSw'),other.map(otherWallet)));
    parts.push(...state.multisigs.map(multisig));
    if(anyLianaCompanion()) parts.push(...state.lianaWallets.map(liana));
    if(state.timelock.use) parts.push(timelock());
    const exchanges=[];
    for(let i=0;i<state.ex.count;i++) exchanges.push(exchange(i));
    parts.push(section(L('pdfEx'),exchanges));
    parts.push(section(t('Zugang & Plankopien','Access & plan copies'),accessRows()));
    const contacts=state.contacts.length?state.contacts:[{},{}];
    parts.push(section(L('pdfTrustedContacts'),contacts.map((c,i)=>row(line(
      field(Lf('pdfContactLabel',i),c.info,2),field(t('Beziehung','Relationship'),c.note))))));
    if(window.PX && (state.reminder?.on || state.checkCustom?.add?.length)) parts.push(annualCheck());
    root.classList.remove('cp-tight');
    root.innerHTML=sheet()+parts.join('');
    // Force measurement with the final page width before waiting for fonts.
    root.getBoundingClientRect();
  }


  function sheet(){
    return '<article class="cp-page"><div class="cp-head">'
      +icon('assets/app-logo.svg')+'<div><div class="cp-kicker">Bitcoin Inheritance Planner &nbsp; / &nbsp; '+t('Kompakt','Compact')+' &nbsp; '+pdfSiteLink()+'</div>'
      +'<h1>'+t('Bitcoin-Nachlassplan','Bitcoin inheritance plan')+'</h1></div>'
      +'<div class="cp-date">'+small(t('Stand','Updated'))+strong(todayStr())+'</div><b class="cp-number"></b></div>'
      +'<div class="cp-content"></div><div class="cp-foot">'+line(field(t('Notizen','Notes'),null,2),field(t('Unterschrift','Signature')))
      +'<div class="cp-warning">'+strong(t('Vertraulich','Confidential'))+small(t('PINs, Passphrasen und Passwörter nur von Hand ergänzen. Ausdruck sicher verwahren.',
        'Add PINs, passphrases and passwords by hand only. Store the printout securely.'))+'</div><div class="pdf-credit">'+L('pdfCredit')+'</div></div></article>';
  }

  const height=el=>el.getBoundingClientRect().height;

  // Very long free text can exceed a page in a narrow column. Give those
  // values their own full-width continuation rows, preserving the reference.
  function expandLongFields(root,capacity){
    let ref=0;
    for(const entry of root.querySelectorAll('.cp-section > *')){
      if(height(entry)<capacity/2) continue;
      for(const field of entry.querySelectorAll('b,strong,.cp-meta,h2 > span')){
        if(height(field)<capacity/4 || field.closest('.cp-star')) continue;
        const id='['+(++ref)+']';
        const text=field.textContent;
        field.textContent=id;
        const parts=text.match(/[\s\S]{1,950}/gu)||[];
        entry.insertAdjacentHTML('afterend',parts.map((part,k)=>row(strong(id+' '+(k+1)+'/'+parts.length)+' '+esc(part))).join(''));
      }
    }
  }

  // Plan the breaks before moving nodes. A diagram, its arrows and all its
  // labels are a single row. Repeat the group title after every split.
  function pack(groups,capacity){
    const pages=[[]];
    let room=capacity;
    function next(){
      pages.push([]);
      room=capacity;
    }
    for(const group of groups){
      const [head,...rows]=group.children;
      const sizes=rows.map(height);
      const total=height(group);
      const base=total-sizes.reduce((a,b)=>a+b,0);
      if(room<capacity && total>room && (total<capacity*.28 || base+sizes[0]>room)) next();
      let block;
      rows.forEach((row,i)=>{
        if(i && sizes[i]>room){
          next();
          block=null;
        }
        if(!block){
          block={head,rows:[]};
          pages[pages.length-1].push(block);
          room-=base;
        }
        block.rows.push(row);
        room-=sizes[i];
      });
    }
    return pages;
  }

  function paginate(root){
    const template=root.querySelector('.cp-page');
    const capacity=height(template.querySelector('.cp-content'))-3;
    expandLongFields(root,capacity);
    const groups=root.querySelectorAll('.cp-section');
    let plan=pack(groups,capacity);
    // Reduce whitespace only when it actually eliminates a sheet.
    if(plan.length>1){
      root.classList.add('cp-tight');
      const tight=pack(groups,capacity);
      if(tight.length<plan.length) plan=tight;
      else root.classList.remove('cp-tight');
    }
    const pages=plan.map(blocks=>{
      const page=template.cloneNode(true);
      const content=page.querySelector('.cp-content');
      for(const block of blocks){
        const section=document.createElement('section');
        section.className='cp-section';
        section.append(block.head.cloneNode(true),...block.rows);
        content.appendChild(section);
      }
      return page;
    });
    root.replaceChildren(...pages);
    pages.forEach((page,i)=>{
      page.querySelector('.cp-number').textContent=num(i)+' / '+num(pages.length-1);
      const box=page.querySelector('.cp-content');
      const free=capacity-Array.from(box.children).reduce((sum,g)=>sum+height(g),0);
      if(free>0){
        const space=Math.min(9,free/(box.children.length+1));
        box.style.rowGap=space+'px';
        const extra=Math.floor((free-space*box.children.length)/28);
        if(extra>0) box.insertAdjacentHTML('beforeend','<div class="cp-extra">'+
          '<div></div>'.repeat(extra)+'</div>');
      }
    });
  }

  return {build,paginate};
})();

