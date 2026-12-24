'use client';
import {useEffect,useRef,useState} from 'react';
import type {PDFDocumentProxy,RenderTask} from 'pdfjs-dist';

/** Render validated, authorized bytes locally: native browser PDF plugins fail in sandboxed frames. */
export default function ConversationPdf({bytes,filename}:{bytes:ArrayBuffer;filename:string}){
 const canvas=useRef<HTMLCanvasElement>(null),container=useRef<HTMLDivElement>(null);
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[page,setPage]=useState(1),[width,setWidth]=useState(700),[error,setError]=useState(''),[ready,setReady]=useState(false);
 useEffect(()=>{let active=true,dispose:(()=>void)|undefined;
  void(async()=>{const renderer=await import('pdfjs-dist');if(!active)return;
   // HQ serves this identical pinned worker at its root; native Suite prepares the same local assets.
   renderer.GlobalWorkerOptions.workerSrc=`/pdfjs/pdf.worker.${renderer.version}.min.mjs`;
   const task=renderer.getDocument({data:new Uint8Array(bytes.slice(0)),standardFontDataUrl:'/pdfjs/standard_fonts/',cMapUrl:'/pdfjs/cmaps/',cMapPacked:true,disableFontFace:true,useSystemFonts:false,useWasm:false});
   dispose=()=>{void task.destroy().catch(()=>{});};const doc=await task.promise;if(active){setPage(1);setPdf(doc);}
  })().catch(()=>{if(active)setError('This PDF could not be displayed. It may be damaged or password protected. Download the original to open it.');});
  return()=>{active=false;dispose?.();};
 },[bytes]);
 useEffect(()=>{if(!container.current)return;const observer=new ResizeObserver(entries=>{const w=entries[0]?.contentRect.width;if(w)setWidth(Math.max(180,Math.min(1000,w)));});observer.observe(container.current);return()=>observer.disconnect();},[]);
 useEffect(()=>{if(!pdf||!canvas.current)return;let active=true,render:RenderTask|undefined;setReady(false);
  void(async()=>{const sheet=await pdf.getPage(page);if(!active||!canvas.current)return;const viewport=sheet.getViewport({scale:width/sheet.getViewport({scale:1}).width}),density=Math.min(window.devicePixelRatio||1,2,Math.sqrt(8000000/(viewport.width*viewport.height))),element=canvas.current,context=element.getContext('2d');if(!context)throw Error('Canvas unavailable');
   element.width=Math.ceil(viewport.width*density);element.height=Math.ceil(viewport.height*density);element.style.width=`${Math.ceil(viewport.width)}px`;element.style.height=`${Math.ceil(viewport.height)}px`;
   render=sheet.render({canvas:element,canvasContext:context,viewport,transform:density===1?undefined:[density,0,0,density,0,0]});await render.promise;if(active){setReady(true);setError('');}
  })().catch(e=>{if(active&&e?.name!=='RenderingCancelledException')setError('This PDF page could not be rendered. Download the original to open it.');});return()=>{active=false;render?.cancel();};
 },[pdf,page,width]);
 return <div ref={container} className="mt-3 overflow-auto rounded-md border bg-white p-3 text-slate-900" aria-label={'PDF preview '+filename}>
  {pdf&&<div className="mb-3 flex items-center gap-3"><button type="button" disabled={page<=1} onClick={()=>setPage(n=>n-1)}>Previous page</button><span>Page {page} of {pdf.numPages}</span><button type="button" disabled={page>=pdf.numPages} onClick={()=>setPage(n=>n+1)}>Next page</button></div>}
  {error?<p role="alert">{error}</p>:<p role="status">{ready?'PDF page ready':'Loading PDF preview…'}</p>}
  <canvas ref={canvas} role="img" aria-label={`Page ${page}${pdf?' of '+pdf.numPages:''} · ${filename}`}/>
 </div>;
}
