import {mkdir,copyFile,readFile,writeFile,mkdtemp,rename,rm} from "node:fs/promises";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {buildLanding} from "./clavastack.mjs";
const root=fileURLToPath(new URL(".",import.meta.url));
const base=join(root,".cloudflare");
const version="1.0.4";
const hash="a050fd828d8ebbd213ec3147b0143b0f832a1f159e65e5e84569a012a7228787";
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
  name:"bitcoin-inheritance",compatibilityDate:"2026-07-01",domains:["bitcoininheritance.app","www.bitcoininheritance.app"],
  assets:{runWorkerFirst:["/trailer.mp4","/trailer-de.mp4"]},env:{ASSETS:{type:"assets"}},
  manifest:{type:"complete",mainModule:"video.mjs",modules:{"video.mjs":{type:"esm"}}}
}));
const videoSizes={};
for(const [name,digest] of [
  ["trailer.mp4","213eacbcce88c63fc8b53755c6faf0b0acb6fd1384730b229af50b2e1f2e8efb"],
  ["trailer-de.mp4","b7aa6e7979c493b656f289a3da92fa8c16c38c06c399718b58ee65b095bf87c0"]
]){
  const trailer=await readFile(join(root,"media",name)).catch(async err=>{
    if(err.code!=="ENOENT") throw err;
    const res=await fetch("https://bitcoininheritance.app/"+name);
    if(!res.ok) throw Error("Trailer unavailable, place the master in media/"+name);
    return res.bytes();
  });
  if(createHash("sha256").update(trailer).digest("hex")!==digest) throw Error("Unexpected checksum for "+name);
  await writeFile(join(site,name),trailer);
  videoSizes["/"+name]=trailer.byteLength;
}
await mkdir(join(worker,"bundle"));
await writeFile(join(worker,"bundle","video.mjs"),await readFile(join(root,"video.mjs"),"utf8")+
  "\nexport default videoHandler("+JSON.stringify(videoSizes)+");\n");
for(const name of ["qr.png","trailer.jpg","trailer-de.jpg"]) await copyFile(join(root,"media",name),join(site,name));
for(const name of ["_headers","_redirects","robots.txt","sitemap.xml"]) await copyFile(join(root,name),join(site,name));
await buildLanding({site,root,version,hash,cert,repo,file});
await writeFile(join(site,file),source);
await writeFile(join(site,"SHA256SUMS.txt"),hash+"  "+file+"\n");
await rm(join(base,"output"),{recursive:true,force:true,maxRetries:3});
await mkdir(join(base,"output"),{recursive:true});
await rename(tmp,join(base,"output","v0"));
console.log("Verified APK and built static site for "+version);
