'use client';
import dynamic from 'next/dynamic';
import {useState} from 'react';
import {suiteFetch} from '@/lib/suite-url';
import {emailRasterType} from '@/lib/email-raster';
import type {ProviderEmailMessage} from '@/lib/providers/inbox';
const EmailRichBody=dynamic(()=>import('./email-rich-body'),{ssr:false});
export default function ConversationEmailBody({message,endpoint}:{message:ProviderEmailMessage;endpoint:string}){
 const [images,setImages]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const missing=message.attachments.filter(a=>a.contentId&&!images[a.contentId]).slice(0,20);
 async function load(){setBusy(true);setError('');try{const next:Record<string,string>={};for(const a of missing){if(a.size&&a.size>4*1024*1024)continue;const response=await suiteFetch(endpoint+'?messageId='+encodeURIComponent(message.id)+'&attachmentIndex='+a.index,{cache:'no-store'});if(!response.ok)throw Error('An embedded image could not load.');const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length>4*1024*1024)continue;const type=emailRasterType(bytes);if(!type)continue;next[a.contentId!]=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(new Blob([bytes],{type}));});}setImages(old=>({...old,...next}));}catch(e){setError(e instanceof Error?e.message:'Embedded images unavailable.');}finally{setBusy(false);}}
 return <>{message.html?<EmailRichBody html={message.html} text={message.text||'Plain text was not supplied by the provider.'} embeddedImages={images}/>:<p className="whitespace-pre-wrap break-words">{message.text||'No message body was supplied by the provider.'}</p>}{missing.length>0&&<button type="button" className="my-2 underline" disabled={busy} onClick={()=>void load()}>{busy?'Loading embedded images…':'Load embedded images'}</button>}{error&&<p role="alert">{error}</p>}</>;
}
