// Static MP4 responses can ignore Range. Limit this handler to the two films.
// Stream the requested bytes without buffering a whole movie in Worker memory.
function interval(value,size) {
  const match=/^bytes=(\d*)-(\d*)$/.exec(value);
  if(!match || (!match[1] && !match[2])) return null;
  const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
  const end=match[1] && match[2]?Math.min(size-1,Number(match[2])):size-1;
  return {start,end};
}

async function copyRange(body,output,start,end){
  const reader=body.getReader();
  const writer=output.getWriter();
  try {
    let pos=0;
    while(pos<=end){
      const {value,done}=await reader.read();
      if(done) throw Error("Incomplete video asset");
      const next=pos+value.byteLength;
      if(next>start) await writer.write(value.subarray(Math.max(0,start-pos),end+1-pos));
      pos=next;
    }
    await writer.close();
  } catch(error) {
    await writer.abort(error).catch(()=>{});
  } finally {
    await reader.cancel().catch(()=>{});
  }
}

export function videoHandler(sizes) {
  return {
    async fetch(request,env,ctx){
      const path=new URL(request.url).pathname;
      const size=sizes[path];
      if(!size || !['GET','HEAD'].includes(request.method)) return env.ASSETS.fetch(request);
      const original=new Request(request);
      original.headers.delete("Range");
      original.headers.delete("If-Range");
      const file=await env.ASSETS.fetch(original);
      if(file.status!==200) return file;
      const headers=new Headers(file.headers);
      headers.set('Accept-Ranges','bytes');
      headers.set('Content-Type','video/mp4');
      if(request.method==='HEAD') return new Response(null,{headers});
      const condition=request.headers.get('If-Range');
      const range=(!condition || condition===headers.get('ETag')) && interval(request.headers.get('Range'),size);
      const {start,end}=range || {start:0,end:size-1};
      if(start>end){
        await file.body.cancel();
        return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
      }
      if(range) headers.set('Content-Range','bytes '+start+'-'+end+'/'+size);
      const stream=new FixedLengthStream(end-start+1);
      ctx.waitUntil(copyRange(file.body,stream.writable,start,end));
      return new Response(stream.readable,{status:range?206:200,headers});
    }
  };
}
