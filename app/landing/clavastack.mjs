// Build the standalone domain from the same ClavaStack page, translations and assets.
// Read a pinned revision directly, leaving the website checkout untouched.
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import {readFile,writeFile,mkdtemp,rm,cp} from "node:fs/promises";
import {tmpdir} from "node:os";

const revision="294bf37d1d52c72d2ded5dbe5c614776bc31d186";
const folder="src/app/[locale]/landing-inheritance-planner/";
const assets="landing-inheritance-planner";
const store="https://zapstore.dev/apps/com.clavastack.inheritanceplanner";

export async function buildLanding({site,root,version,hash,cert,repo,file}){
  const web=resolve(process.env.CLAVASTACK_SOURCE||join(root,"../../../next-clavastack"));
  const git=(...args)=>execFileSync("git",["-C",web,...args],{maxBuffer:24*1024*1024});
  const read=path=>git("show",revision+":"+path).toString("utf8").replaceAll("\r\n","\n");
  const scratch=await mkdtemp(join(tmpdir(),"inheritance-web-"));
  try {
    const tar=git("archive","--format=tar",revision+":public",assets,
      ...["app","pdf","og-*.jpg"].map(path=>":(exclude)"+assets+"/"+path));
    execFileSync("tar",["-xf","-","-C",site],{input:tar});
    await writeFile(join(site,"planner.svg"),await readFile(join(root,"../../assets/app-logo.svg")));
    await writeFile(join(site,"planner.png"),await readFile(join(root,"../../assets/planner-512.png")));
    // Use real screenshots from the same app version as the direct download.
    await cp(join(root,"media","screens"),join(site,assets,"app"),{
      recursive:true,filter:file=>/([\\/]screens|[\\/](de|en)|[\\/][a-z-]+\.png)$/.test(file)
    });
    for (const lang of ["en","de"]) {
      const examples=join(root,"media","examples",lang);
      await cp(join(examples,"preview.jpg"),join(site,assets,"og-"+lang+".jpg"));
      for (const page of ["page-01.png","page-03.png","page-06.png"]) {
        await cp(join(examples,page),join(site,assets,"pdf",lang,page));
      }
    }
    const base=read("public/css/style.css").split(".container {")[0];
    const css=base+"\n"+read(folder+"landing.module.css")+"\n"+await readFile(join(root,"standalone.css"),"utf8");
    await writeFile(join(site,"style.css"),css);
    const release={version,apkUrl:"/"+file,sha256:hash,sizeLabel:"9.4 MB",repoUrl:repo,
      releaseUrl:repo+"/releases/tag/app-v"+version,sumsUrl:"/SHA256SUMS.txt"};
    const copy=read(folder+"copy.ts")
      .replace(/export const RELEASE = \{[\s\S]*?\} as const;/,"export const RELEASE = "+JSON.stringify(release)+" as const;")
      .replaceAll("app-release.apk",file)
      .replaceAll("Erstgespräch","Sicherheitsgespräch")
      .replaceAll("free first consultation","free security call")
      .replaceAll('platformValue: "Android"','platformValue: "Android 7.0+"')
      .replace(/There is no recovery, by design\.[^"]+/, "Only your app password can unlock your saved plans. If you confirm “Delete all data” in the app, it permanently erases the planner’s local data. Your phone’s other data stays intact. Before you reset the app, check that you have a backup of each plan you need and the password for any encrypted backup.")
      .replace(/Es gibt keine Wiederherstellung, mit Absicht\.[^"]+/, "Nur mit deinem App-Passwort kannst du deine gespeicherten Pläne öffnen. Wenn du „Alle Daten löschen“ in der App bestätigst, löschst du die lokalen Daten des Planers unwiderruflich. Die übrigen Daten auf deinem Handy bleiben erhalten. Prüfe vorher, ob du für jeden benötigten Plan ein Backup und bei verschlüsselten Backups auch das zugehörige Passwort hast.")
      .replace("Scan to open the release","Scan to open this page on your phone")
      .replace("Scannen, um das Release zu öffnen","Scannen und auf dem Handy öffnen");
    await writeFile(join(scratch,"copy.ts"),copy);

    let component=read(folder+"LandingClient.tsx");
    function change(search, replacement){
      const updated=component.replace(search,replacement);
      if(updated===component) throw new Error("ClavaStack template changed at "+search);
      component=updated;
    }
    change('import { Link } from "@/i18n/routing";','const Link="a";');
    // Keep the original module selectors intact. This is the only page on this host.
    change('import styles from "./landing.module.css";','const styles=new Proxy({}, {get:(_,key)=>String(key)});');
    change(/function track\([\s\S]*?\n\}/,'function track() {}');
    change(/  const \[release, setRelease\][\s\S]*?  const apkMeta =/,'  const release = RELEASE;\n  const apkMeta =');
    change('const webHref = "/inheritance-planner";',`
      const home="https://clavastack.com"+(lang==="de"?"/de":"");
      const webHref=home+"/inheritance-planner";
      const film=lang==="de"?"/trailer-de.mp4":"/trailer.mp4";
      const storeBtn=<a href="${store}" className={styles.btn+" "+styles.btnGhost}>
         <svg width="17" height="19" viewBox="0 0 18 20" fill="currentColor" aria-hidden="true"><path d="M11 0 1 11h6L6 20l11-12h-7z"/></svg>Zapstore</a>;
    `);
    change(/<Link className=\{[^\n]*href=\{webHref\}>[\s\S]*?<\/Link>/g,'{storeBtn}');
    change('/app/${lang}/${name}.webp','/app/${lang}/${name}.png');
    change('/pdf/page-03.webp','/pdf/${lang}/page-03.png');
    change('/pdf/page-${n}.webp','/pdf/${lang}/page-${n}.png');
    change('src={`${BASE}/icon.webp`}', 'src="/planner.png"');
    // Keep the original headline and interactive preview. Show one phone, no floating labels.
    change(/<p className=\{styles.eyebrow\}[^>]*>[\s\S]*?<\/p>/, "");
    change('{t.hero.sub}',`{lang==="de"
      ?"Erstelle eine druckbare Anleitung, mit der deine Familie im Ernstfall Zugang zu deinen Bitcoin findet."
      :"Create a printable guide so your family knows how to access your bitcoin when it matters."}`);
    change('t.download.primary : t.hero.primary','t.download.primary : (lang==="de"?"Android-APK":"Android APK")');
    change(/<p className=\{styles.apkMeta\}[\s\S]*?<\/ul>/,`
      <p className={styles.apkMeta} data-reveal="up" style={delay(300)}>
        <a href="#trailer"><svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="9" stroke="currentColor" fill="none" strokeWidth="1.5"/>
        <path d="M8 6.5 14 10l-6 3.5Z" fill="currentColor"/></svg>
        {lang==="de"?"Film ansehen":"Watch film"} · 0:50</a>
      </p>`);
    change(/<span className=\{styles.ring\}[\s\S]*?(?=<Phone\s+lang=\{lang\}\s+shots=\{HERO_SHOTS\})/,"");
    change(/<div className=\{\x60\$\{styles.chip\}[\s\S]*?<div className=\{styles.dots\} aria-hidden="true">/,'<div className={styles.dots}>');
    change('tabIndex={-1}', 'aria-label={(lang==="de"?"App-Ansicht ":"App preview ")+(i+1)} aria-pressed={i===heroIdx}');
    change(/\/\* Hero screen carousel \*\/[\s\S]*?(?=\/\* Showcase:)/, "");
    change(/\{\/\* =+ MARQUEE =+ \*\/\}[\s\S]*?(?=\{\/\* =+ PROBLEM)/, "");
    change('{t.download.soon}','<a href={webHref}>{t.download.web} ↗</a>');
    change('href="/security-talk?utm_source=landing-inheritance-planner"','href={home+"/security-talk?utm_source=bitcoininheritance.app"}');
    change(/href=\{release.apkUrl\}/g,'href={release.apkUrl} download');
    change('src={`${BASE}/qr-release.svg`}', 'src="/qr.png"');
    change('<div className={styles.verify}>','<div className={styles.verify} id="verify">');
    change('{t.download.verifyHelp}</span>',`{t.download.verifyHelp}</span>
      <details className="certificate"><summary>{lang==="de"?"Signaturzertifikat":"Signing certificate"} · SHA-256</summary>
      <code>${cert}</code><a href="/SHA256SUMS.txt">SHA256SUMS.txt</a></details>`);
    change('{/* ============ PROBLEM ============ */}',`
      <section id="trailer" aria-label="Bitcoin Inheritance Planner" className="releaseFilm">
        <video playsInline controls preload="none" poster={lang==="de"?"/trailer-de.jpg":"/trailer.jpg"} width="1920" height="1080"
          aria-label={lang==="de"?"Bitcoin Inheritance Planner auf Deutsch":"Bitcoin Inheritance Planner in English"} src={film}>
          <a href={film}>MP4</a>
        </video>
      </section>
    `);
    await writeFile(join(scratch,"LandingClient.tsx"),component);
    const esbuild=createRequire(join(web,"package.json"))("esbuild");
    const options={bundle:true,jsx:"automatic",nodePaths:[join(web,"node_modules")],
      define:{"process.env.NODE_ENV":'"production"'},minify:true,legalComments:"inline"};
    const bundle=(code,outfile,platform)=>esbuild.buildSync({...options,
      stdin:{contents:code,resolveDir:scratch,loader:"tsx"},outfile,platform});
    bundle('import Landing from "./LandingClient"; import {hydrateRoot} from "react-dom/client"; hydrateRoot(document.getElementById("app"),<Landing locale={document.documentElement.lang}/>);',join(site,"app.js"),"browser");
    bundle('import Landing from "./LandingClient"; import {renderToString} from "react-dom/server"; export {copy} from "./copy"; export const render=locale=>renderToString(<Landing locale={locale}/>);',join(scratch,"render.cjs"),"node");
    const ssr=createRequire(import.meta.url)(join(scratch,"render.cjs"));
    for(const lang of ["en","de"]){
      const de=lang==="de", t=ssr.copy[lang], url="https://bitcoininheritance.app"+(de?"/de/":"/");
      const home="https://clavastack.com"+(de?"/de":"");
      const html=`<!doctype html>
<html lang="${lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bitcoin Inheritance Planner · ${de?"Android und Web":"Android and web"}</title>
<meta name="description" content="${t.meta.description}"><meta name="theme-color" content="#04070b">
<link rel="canonical" href="${url}"><link rel="alternate" hreflang="de" href="https://bitcoininheritance.app/de/"><link rel="alternate" hreflang="en" href="https://bitcoininheritance.app/"><link rel="alternate" hreflang="x-default" href="https://bitcoininheritance.app/">
<meta property="og:title" content="${t.meta.title}"><meta property="og:description" content="${t.meta.description}"><meta property="og:image" content="https://bitcoininheritance.app/${assets}/og-${lang}.jpg"><meta property="og:url" content="${url}"><meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/planner.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/planner.png"><link rel="stylesheet" href="/style.css"><script defer src="/app.js"></script>
</head><body>
<header class="domainBar"><div class="wrap">
  <a class="domainBrand" href="${de?"/de/":"/"}"><img width="34" height="38" src="/planner.svg" alt=""><span>Bitcoin <span>Inheritance Planner</span></span></a>
  <nav aria-label="${de?"Hauptnavigation":"Main navigation"}">
    <a class="browserLink" href="${home}/inheritance-planner"><span>${de?"Im Browser":"Open in browser"}</span>${de?'<span class="longLabel"> nutzen</span>':""}<span aria-hidden="true"> ↗</span></a>
    <a class="language" lang="${de?"en":"de"}" href="${de?"/":"/de/"}" aria-label="${de?"English":"Deutsch"}">${de?"EN":"DE"}</a>
  </nav>
</div></header>
<main id="app">${ssr.render(lang)}</main>
<footer class="domainFoot"><div class="wrap">
  <div class="footGrid">
    <div class="identity">
      <div class="domainBrand"><img width="32" height="36" src="/planner.svg" alt=""><span>Bitcoin Inheritance Planner</span></div>
      <p>${de?"Von den Machern von":"From the makers of"} <a href="${home}">ClavaStack</a></p>
    </div>
    <div><h2>${de?"Weitere Tools":"More tools"}</h2>
      <a href="${home}/tools">${de?"Alle Bitcoin-Tools":"All Bitcoin tools"} ↗</a>
      <a href="https://try.clavastack.com/">Specter DIY Simulator</a>
      <a href="${home}/uncle-jim-generator">Uncle Jim Generator</a>
      <a href="https://proof.clavastack.com/">Proof of Packaging</a>
      <a href="https://verify.clavastack.com/">Verify Specter Firmware</a>
    </div>
    <div><h2>ClavaStack</h2>
      <a href="${home}/products">Shop ↗</a>
      <a href="${home}/security-talk">${de?"Kostenloses Sicherheitsgespräch buchen":"Book a free security call"}</a>
      <a href="${home}">ClavaStack.com</a>
    </div>
    <div><h2>${de?"Planer":"Planner"}</h2>
      <a href="${home}/inheritance-planner">${de?"Im Browser nutzen":"Open in browser"}</a>
      <a href="#download">Android</a><a href="${store}">Zapstore</a><a href="${repo}">GitHub</a>
    </div>
  </div>
  <div class="footBase"><span>© ClavaStack</span><a href="https://clavastack.com/impressum">${de?"Impressum":"Imprint"}</a><a href="https://clavastack.com/datenschutz">${de?"Datenschutz":"Privacy"}</a></div>
</div></footer>
</body></html>`;
      await writeFile(join(site,de?"de/index.html":"index.html"),html);
    }
  } finally { await rm(scratch,{recursive:true,force:true}); }
}
