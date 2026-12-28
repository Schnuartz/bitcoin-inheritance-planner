import {test} from 'node:test';
import assert from 'node:assert/strict';
import {videoHandler} from './video.mjs';

// Workers supply FixedLengthStream. Check the same byte count with Web Streams in Node.
globalThis.FixedLengthStream=class extends TransformStream {
  constructor(expected) {
    let count=0;
    super({transform(chunk,controller){count+=chunk.byteLength;controller.enqueue(chunk);},
      flush(){assert.equal(count,expected);}});
  }
};

test('both trailers support seeking across chunks, including a suffix or an invalid range',async()=>{
  const sizes={'/trailer.mp4':10,'/trailer-de.mp4':10};
  const worker=videoHandler(sizes);
  const env={ASSETS:{fetch(request){
    assert.equal(request.headers.get('Range'),null);
    const body=new ReadableStream({start(controller){
      for(const chunk of ['012','345','6789']) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    }});
    return new Response(body,{headers:{ETag:'"film"'}});
  }}};
  for(const path of Object.keys(sizes)){
    for(const [range,status,text,contentRange] of [
      [null,200,'0123456789',null],
      ['bytes=0-1',206,'01','bytes 0-1/10'],
      ['bytes=2-6',206,'23456','bytes 2-6/10'],
      ['bytes=7-',206,'789','bytes 7-9/10'],
      ['bytes=-2',206,'89','bytes 8-9/10'],
      ['bytes=5-30',206,'56789','bytes 5-9/10'],
      ['bytes=25-',416,'','bytes */10'],
      ['bytes=7-4',416,'','bytes */10'],
      ['bytes=-0',416,'','bytes */10']
    ]) {
      let pending;
      const request=new Request('https://bitcoininheritance.app'+path,{headers:range?{Range:range}:{}});
      const response=await worker.fetch(request,env,{waitUntil(p){pending=p;}});
      assert.equal(response.status,status);
      assert.equal(response.headers.get('Content-Range'),contentRange);
      assert.equal(await response.text(),text);
      await pending;
    }
  }
});
