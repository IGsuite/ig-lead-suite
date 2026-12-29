import {promotionMedia} from '@/lib/approved-promotion-service';
export async function GET(request:Request){
 const proof=new URL(request.url).searchParams.get('proof');if(!proof||proof.length>4000)return new Response('Unavailable',{status:404});
 try{const photo=await promotionMedia(proof);return new Response(new Uint8Array(photo),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer'}});}catch{return new Response('Unavailable',{status:404});}
}
