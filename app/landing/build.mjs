import {mkdir,copyFile,readFile,writeFile,mkdtemp,rename,rm} from "node:fs/promises";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {buildLanding} from "./clavastack.mjs";
const root=fileURLToPath(new URL(".",import.meta.url));
const base=join(root,".cloudflare");
const version="1.0.3";
const hash="c08a0f658b1e8a5ea761a6c6b4fba48076d6b8def84e5d3a14dca2be2758187d";
const cert="cfe1eb4494099a4bea164858e24e06c5485aa6c3dbeae2a62266cc87397bb0f0";
const repo="https://github.com/Schnuartz/bitcoin-inheritance-planner";
const file="bitcoin-inheritance-planner-"+version+".apk";
const source=process.argv[2] ? await readFile(process.argv[2]) :
    await fetch(repo+"/releases/download/app-v"+version+"/app-release.apk").then(r=>{if(!r.ok)throw Error(r.status);return r.bytes()});
if(createHash("sha256").update(source).digest("hex")!==hash) throw Error("Unexpected APK checksum");
await mkdir(base,{recursive:true});
const tmp=await mkdtemp(join(base,"build-"));
const worker=join(tmp,"workers","default"), site=join(worker,"assets");
await mkdir(join(site,"de"),{recursive:true});
await writeFile(join(tmp,"config.json"),JSON.stringify({buildContext:{isPreview:false}}));
await writeFile(join(worker,"worker.config.json"),JSON.stringify({
  name:"bitcoin-inheritance",compatibilityDate:"2026-07-01",assets:{},domains:["bitcoininheritance.app","www.bitcoininheritance.app"]
}));
const trailer=await readFile(join(root,"media","trailer.mp4")).catch(async err=>{
  if(err.code!=="ENOENT") throw err;
  const res=await fetch("https://bitcoininheritance.app/trailer.mp4");
  if(!res.ok) throw Error("Trailer unavailable, place the V3 master in media/trailer.mp4");
  return res.bytes();
});
if(createHash("sha256").update(trailer).digest("hex")!=="213eacbcce88c63fc8b53755c6faf0b0acb6fd1384730b229af50b2e1f2e8efb") throw Error("Unexpected trailer checksum");
await writeFile(join(site,"trailer.mp4"),trailer);
for(const name of ["qr.png","trailer.jpg"]) await copyFile(join(root,"media",name),join(site,name));
for(const name of ["_headers","_redirects","robots.txt","sitemap.xml","de.vtt"]) await copyFile(join(root,name),join(site,name));
await buildLanding({site,root,version,hash,cert,repo,file});
await writeFile(join(site,file),source);
await writeFile(join(site,"SHA256SUMS.txt"),hash+"  "+file+"\n");
await rm(join(base,"output"),{recursive:true,force:true,maxRetries:3});
await mkdir(join(base,"output"),{recursive:true});
await rename(tmp,join(base,"output","v0"));
console.log("Verified APK and built static site for "+version);
