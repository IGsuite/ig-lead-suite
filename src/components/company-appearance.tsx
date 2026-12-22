'use client';
import {createContext,useCallback,useContext,useEffect,useId,useState} from 'react';
import {usePathname,useSearchParams} from 'next/navigation';
import {suiteFetch,suiteUrl} from '@/lib/suite-url';
import {companyAppearance,companyRouteHint,type AppearanceSession} from '@/lib/company-appearance';
import {companyThemeProperties} from '@/lib/company-palettes';

type Brand=ReturnType<typeof companyAppearance>;
const Context=createContext<{company:Brand,register:(key:string,id:string|null)=>void,setRoute:(id:string|null)=>void}>({company:null,register:()=>{},setRoute:()=>{}});
export const useCompanyAppearance=()=>useContext(Context);
export function CompanyAppearanceProvider({children}:{children:React.ReactNode}){
 const [user,setUser]=useState<AppearanceSession|null>(null),[authRequired,setAuthRequired]=useState(true),[route,setRoute]=useState<string|null>(null),[entries,setEntries]=useState<{key:string,id:string}[]>([]);
 const register=useCallback((key:string,id:string|null)=>setEntries(previous=>[...previous.filter(e=>e.key!==key),...(id!==null?[{key,id}]:[])]),[]);
 useEffect(()=>{const controller=new AbortController();void suiteFetch('/api/auth/session',{cache:'no-store',signal:controller.signal}).then(r=>r.json()).then(v=>{if(!controller.signal.aborted){setUser(v.user||null);setAuthRequired(v.authRequired!==false)}}).catch(()=>{});return()=>controller.abort()},[]);
 const company=companyAppearance(entries.at(-1)?.id??route,user,authRequired);
 const id=company?.id,paletteId=company?.paletteId;
 useEffect(()=>{
  const root=document.documentElement,properties=companyThemeProperties(paletteId||'');
  if(id)root.dataset.company=id;else delete root.dataset.company;
  if(company?.canvas)root.dataset.companyCanvas=company.canvas;else delete root.dataset.companyCanvas;
  for(const [key,value] of Object.entries(properties))root.style.setProperty(key,value);
  return()=>{delete root.dataset.company;delete root.dataset.companyCanvas;for(const key of Object.keys(properties))root.style.removeProperty(key)};
 },[id,paletteId,company?.canvas]);
 return <Context.Provider value={{company,register,setRoute}}>{children}</Context.Provider>;
}
/** Suspended separately so query changes never suspend the whole application shell. */
export function CompanyRouteObserver(){
 const pathname=usePathname(),params=useSearchParams(),{setRoute}=useCompanyAppearance(),entity=params.get('entity')||params.get('brandId');
 useEffect(()=>{setRoute(companyRouteHint(pathname,entity));return()=>setRoute(null)},[pathname,entity,setRoute]);
 return null;
}
export function useCompanyIdentity(id:string){
 const {register}=useCompanyAppearance(),key=useId();
 useEffect(()=>{register(key,id);return()=>register(key,null)},[id,key,register]);
}
export function CompanyLogo({className=''}:{className?:string}){
 const {company}=useCompanyAppearance();
 return company?<img className={'company-logo '+(company.wordmark?'company-wordmark ':'')+className} src={suiteUrl(company.logo)} alt="" aria-hidden="true"/>:null;
}
export function CompanyWorkspaceBanner(){const {company}=useCompanyAppearance();return company?<section className="company-workspace-banner" aria-label="Selected company workspace"><CompanyLogo/><div><strong>{company.name}</strong><span>Marketing workspace · IG Lead Suite</span></div></section>:null;}
export function CompanyLoadingMark(){const {company}=useCompanyAppearance();return company?<div className="company-loading-mark" role="img" aria-label={company.name+' loading'}><CompanyLogo/></div>:<div className="mx-auto mb-3 size-8 animate-pulse rounded-full bg-[color:var(--accent-soft)]"/>;}
