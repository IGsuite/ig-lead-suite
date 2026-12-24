export function emailRasterType(bytes:Uint8Array){
 if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return 'image/png';
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 const ascii=(from:number,to:number)=>String.fromCharCode(...bytes.slice(from,to));
 if(bytes.length>=6&&['GIF87a','GIF89a'].includes(ascii(0,6)))return 'image/gif';
 if(bytes.length>=12&&ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP')return 'image/webp';
 return null;
}
export function inlineEmailImage(data:string){
 if(data.length>5592408||!/^[A-Za-z0-9_-]+$/.test(data))return null;
 try{const base64=data.replaceAll('-','+').replaceAll('_','/'),raw=atob(base64),bytes=Uint8Array.from(raw.slice(0,16),c=>c.charCodeAt(0)),type=emailRasterType(bytes);return type?'data:'+type+';base64,'+base64:null;}catch{return null;}
}
