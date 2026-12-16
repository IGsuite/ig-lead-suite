import {z} from 'zod';
const hosts={facebook:['facebook.com','www.facebook.com'],instagram:['instagram.com','www.instagram.com'],tiktok:['tiktok.com','www.tiktok.com'],linkedin:['linkedin.com','www.linkedin.com'],youtube:['youtube.com','www.youtube.com','youtu.be'],x:['x.com','www.x.com','twitter.com','www.twitter.com']} as const;
export type CompanySocialPlatform=keyof typeof hosts;
export const companySocialPlatforms=Object.keys(hosts) as CompanySocialPlatform[];
const profile=(platform:CompanySocialPlatform)=>z.string().trim().max(500).refine(value=>{if(!value)return true;try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&(hosts[platform] as readonly string[]).includes(url.hostname)&&url.pathname!=='/';}catch{return false;}},'Use the company’s HTTPS profile URL on the selected social platform.');
export const companySocialLinksInput=z.object({facebook:profile('facebook'),instagram:profile('instagram'),tiktok:profile('tiktok'),linkedin:profile('linkedin'),youtube:profile('youtube'),x:profile('x')}).strict();
