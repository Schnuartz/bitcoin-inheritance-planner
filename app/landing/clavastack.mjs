// Build the standalone domain from the same ClavaStack page, translations and assets.
// Read a pinned revision directly, leaving the website checkout untouched.
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import {readFile,writeFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";

const revision="1b3a6887c19c75e7ed9284ddd76b15a11650175f";
const folder="src/app/[locale]/landing-inheritance-planner/";
const assets="landing-inheritance-planner";
const store="https://zapstore.dev/apps/com.clavastack.inheritanceplanner";

export async function buildLanding({site,root,version,hash,cert,repo,file}){
  const web=resolve(process.env.CLAVASTACK_SOURCE||join(root,"../../../next-clavastack"));
  const git=(...args)=>execFileSync("git",["-C",web,...args],{maxBuffer:24*1024*1024});
  const read=path=>git("show",revision+":"+path).toString("utf8").replaceAll("\r\n","\n");
  const scratch=await mkdtemp(join(tmpdir(),"inheritance-web-"));
  try {
    const tar=git("archive","--format=tar",revision+":public",assets);
    execFileSync("tar",["-xf","-","-C",site],{input:tar});
    await writeFile(join(site,"brand.webp"),git("show",revision+":public/images/responsive/635dc05b7d54e732/96.webp"));
    const base=read("public/css/style.css").split(".container {")[0];
    const css=base+"\n"+read(folder+"landing.module.css")+"\n"+await readFile(join(root,"standalone.css"),"utf8");
    await writeFile(join(site,"style.css"),css);
    const release={version,apkUrl:"/"+file,sha256:hash,sizeLabel:"9.4 MB",repoUrl:repo,
      releaseUrl:repo+"/releases/tag/app-v"+version,sumsUrl:"/SHA256SUMS.txt"};
    const copy=read(folder+"copy.ts")
      .replace(/export const RELEASE = \{[\s\S]*?\} as const;/,"export const RELEASE = "+JSON.stringify(release)+" as const;")
      .replaceAll("app-release.apk",file)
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
      const storeBtn=<a href="${store}" className={styles.btn+" "+styles.btnGhost}>
         <Icon name="download" size={20}/><span>Zapstore</span></a>;
    `);
    change(/<Link className=\{[^\n]*href=\{webHref\}>[\s\S]*?<\/Link>/g,'{storeBtn}');
    change('{t.hero.soon}',`<a href={webHref}><Icon name="globe" size={16}/> {t.hero.secondary}</a>
        <a href="#trailer">▶ {lang==="de"?"Film ansehen":"Watch film"} · 0:50</a>`);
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
        <video playsInline controls preload="none" poster="/trailer.jpg" width="1920" height="1080"
          aria-label={lang==="de"?"Release-Film mit deutschen Untertiteln":"Release film in English"} src="/trailer.mp4">
          <track kind="subtitles" srcLang="de" label="Deutsch" src="/de.vtt" default={lang==="de"}/>
          <a href="/trailer.mp4">MP4</a>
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
      const html=`<!doctype html>
<html lang="${lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.meta.title} · ClavaStack</title>
<meta name="description" content="${t.meta.description}"><meta name="theme-color" content="#04070b">
<link rel="canonical" href="${url}"><link rel="alternate" hreflang="de" href="https://bitcoininheritance.app/de/"><link rel="alternate" hreflang="en" href="https://bitcoininheritance.app/"><link rel="alternate" hreflang="x-default" href="https://bitcoininheritance.app/">
<meta property="og:title" content="${t.meta.title}"><meta property="og:description" content="${t.meta.description}"><meta property="og:image" content="https://bitcoininheritance.app/${assets}/og-${lang}.jpg"><meta property="og:url" content="${url}"><meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/${assets}/icon.webp"><link rel="stylesheet" href="/style.css"><script defer src="/app.js"></script>
</head><body>
<header class="domainBar"><div class="wrap"><a class="domainBrand" href="https://clavastack.com"><img width="42" height="42" src="/brand.webp" alt="">ClavaStack</a>
<nav><a href="#trailer">Video</a><a href="#download">Download</a><a href="${repo}">GitHub ↗</a><a lang="${de?"en":"de"}" href="${de?"/":"/de/"}">${de?"English":"Deutsch"}</a></nav></div></header>
<main id="app">${ssr.render(lang)}</main>
<footer class="domainBar"><div class="wrap"><a href="https://clavastack.com">© ClavaStack</a><nav><a href="${repo}">GitHub</a><a href="https://clavastack.com/impressum">${de?"Impressum":"Imprint"}</a><a href="https://clavastack.com/datenschutz">${de?"Datenschutz":"Privacy"}</a></nav></div></footer>
</body></html>`;
      await writeFile(join(site,de?"de/index.html":"index.html"),html);
    }
  } finally { await rm(scratch,{recursive:true,force:true}); }
}
