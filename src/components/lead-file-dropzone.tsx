"use client";
import { useRef, useState, type DragEvent } from "react";
import { FileSpreadsheet, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LEAD_FILE_ACCEPT, leadFileError } from "@/lib/lead-upload-form";

export function LeadFileDropzone({file,disabled,onSelect}:{file:File|null;disabled:boolean;onSelect:(file:File|null)=>void}) {
  const input=useRef<HTMLInputElement>(null),dragDepth=useRef(0);
  const [active,setActive]=useState(false),[error,setError]=useState("");
  function choose(files:File[]) {
    if(disabled)return;
    const message=leadFileError(files);setError(message);onSelect(message?null:files[0]);
  }
  function enter(event:DragEvent) {event.preventDefault();if(disabled)return;dragDepth.current++;setActive(true);}
  function leave(event:DragEvent) {event.preventDefault();dragDepth.current=Math.max(0,dragDepth.current-1);if(!dragDepth.current)setActive(false);}
  function drop(event:DragEvent) {event.preventDefault();dragDepth.current=0;setActive(false);choose(Array.from(event.dataTransfer.files));}
  return <section aria-label="Lead file upload" onDragEnter={enter} onDragLeave={leave} onDragOver={event=>event.preventDefault()} onDrop={drop}
    className={`rounded-2xl border-2 border-dashed p-6 transition-colors sm:p-9 ${active&&!disabled?'border-[color:var(--ink)] bg-[color:var(--panel-soft)]':'border-[color:var(--ink-border)] bg-[color:var(--panel-soft)]/40'}`}>
    <input ref={input} id="lead-file-picker" aria-label="Choose CSV or Excel lead file" type="file" accept={LEAD_FILE_ACCEPT} disabled={disabled} className="sr-only" tabIndex={-1} onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';if(files.length)choose(files);}}/>
    <div className="flex flex-col items-center gap-4 text-center">
      {file?<FileSpreadsheet className="size-9 text-[color:var(--ink-soft)]" aria-hidden/>:<UploadCloud className="size-9 text-[color:var(--ink-soft)]" aria-hidden/>}
      <div><p className="break-all text-base font-semibold">{file?file.name:'Drag your lead file here'}</p><p className="mt-2 text-sm text-[color:var(--ink-muted)]">{file?`${(file.size/1024/1024).toFixed(2)} MB · ready to review`:'CSV up to 200 MB · Excel up to 20 MB · one file at a time'}</p></div>
      <div className="flex flex-wrap justify-center gap-3"><Button type="button" variant="outline" disabled={disabled} onClick={()=>input.current?.click()}>{file?'Choose another file':'Choose file'}</Button>{file?<Button type="button" variant="ghost" disabled={disabled} onClick={()=>{setError('');onSelect(null);}}><X aria-hidden className="size-4"/>Remove file</Button>:null}</div>
    </div>
    {error?<p role="alert" className="mt-4 text-center text-sm text-red-700">{error}</p>:null}
    <p className="mt-5 text-center text-xs text-[color:var(--ink-muted)]">Selecting a file does not import leads or start a campaign.</p>
  </section>;
}
