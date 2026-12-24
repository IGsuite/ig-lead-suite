'use client';
import {useEffect,useState} from 'react';
import {suiteFetch} from '@/lib/suite-url';
import ConversationPdf from './conversation-pdf';
export default function ConversationAttachment({href,filename}:{href:string;filename:string}){
 const [file,setFile]=useState<{url:string;type:string;bytes:ArrayBuffer}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>()=>{if(file)URL.revokeObjectURL(file.url);},[file]);
 async function open(){setBusy(true);setError('');try{
  const response=await suiteFetch(href,{cache:'no-store'});if(!response.ok)throw Error('The original attachment could not load.');
  const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length>15*1024*1024)throw Error('Attachment exceeds 15 MB.');
  const head=new TextDecoder().decode(bytes.slice(0,8));
  const type=head.startsWith('%PDF-')?'application/pdf':[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)?'image/png':bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':/\.(txt|csv)$/i.test(filename)&&!bytes.slice(0,4096).includes(0)?'text/plain':'application/octet-stream';
  setFile({url:URL.createObjectURL(new Blob([bytes],{type})),type,bytes:bytes.buffer});
 }catch(e){setError(e instanceof Error?e.message:'Attachment unavailable.');}finally{setBusy(false);}}
 return <section className="my-3 rounded-lg border p-3" aria-label={'Attachment '+filename}><strong>{filename}</strong>{!file?<button type="button" className="ml-3 underline" disabled={busy} onClick={()=>void open()}>{busy?'Loading…':'Open attachment'}</button>:<><a className="ml-3 underline" href={file.url} download={filename}>Download</a><button type="button" className="ml-3 underline" onClick={()=>setFile(null)}>Close preview</button>{file.type.startsWith('image/')?<img alt={filename} src={file.url} className="mt-3 max-h-[600px] max-w-full"/>:file.type==='application/pdf'?<ConversationPdf bytes={file.bytes} filename={filename}/>:file.type==='text/plain'?<pre className="mt-3 max-h-[600px] overflow-auto whitespace-pre-wrap rounded-md border bg-white p-3 text-slate-900">{new TextDecoder().decode(file.bytes.slice(0,512000))}{file.bytes.byteLength>512000?'\nPreview limited to the first 512,000 bytes. Download for the complete file.':''}</pre>:<p className="mt-2">Download this file to open its format.</p>}</>}{error&&<p role="alert">{error} Open the original mailbox for unsupported files.</p>}</section>;
}
