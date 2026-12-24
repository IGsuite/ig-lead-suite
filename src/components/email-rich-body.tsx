'use client';
import createDOMPurify from 'dompurify';
import {useMemo,useState} from 'react';

/** Render email in a separate, scriptless origin. Never inject it into HQ's DOM. */
export default function EmailRichBody({html,text,embeddedImages={}}:{html:string;text:string;embeddedImages?:Record<string,string>}){
 const [remote,setRemote]=useState(false),[plain,setPlain]=useState(false);
 const document=useMemo(()=>{
  const purifier=createDOMPurify(window);
  purifier.addHook('uponSanitizeAttribute',(node,data)=>{
   if(data.attrName==='src'&&node.nodeName==='IMG'){
    if(/^cid:/i.test(data.attrValue)){
     let cid=data.attrValue.slice(4);try{cid=decodeURIComponent(cid);}catch{}
     const image=embeddedImages[cid.replace(/^<|>$/g,'')];
     if(image&&/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/.test(image))data.attrValue=image;
     else data.keepAttr=false;
    }else if(!/^https:\/\//i.test(data.attrValue)&&!/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/.test(data.attrValue))data.keepAttr=false;
   }
  });
  purifier.addHook('afterSanitizeAttributes',node=>{
   if(node.nodeName==='A'){node.setAttribute('target','_blank');node.setAttribute('rel','noopener noreferrer');node.setAttribute('referrerpolicy','no-referrer');}
  });
  const clean=purifier.sanitize(html,{USE_PROFILES:{html:true},FORBID_TAGS:['style','form','input','button','textarea','select','iframe','object','embed','video','audio','source','link','meta','base'],FORBID_ATTR:['srcset','background','action','formaction'],SANITIZE_NAMED_PROPS:true});
  const csp=`default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:${remote?' https:':''}; font-src 'none'; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'`;
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+csp+'"><meta name="referrer" content="no-referrer"><style>body{margin:16px;color:#17212b;background:white;font:16px/1.6 Arial,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}a{color:#1557b0}</style></head><body>'+clean+'</body></html>';
 },[html,remote,embeddedImages]);
 return <section aria-label="Formatted email"><div style={{display:'flex',flexWrap:'wrap',gap:12,margin:'12px 0'}}><button type="button" className="btn small" aria-pressed={plain} onClick={()=>setPlain(v=>!v)}>{plain?'Show formatted message':'Show plain text'}</button><button type="button" className="btn small" aria-pressed={remote} onClick={()=>setRemote(v=>!v)}>{remote?'Hide external images':'Show external images'}</button></div><p style={{fontSize:13}}>Embedded images stay with this message. External images are {remote?'enabled':'blocked'}; loading them can tell the sender you opened the email.</p>{plain?<div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{text}</div>:<iframe title="Original email content" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={document} style={{width:'100%',height:620,border:'1px solid #d9dfe5',borderRadius:12,background:'#fff'}}/>}</section>;
}
