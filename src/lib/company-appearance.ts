import {companyThemes} from './company-palettes';

const brands:Record<string,{palette:string,logo:string,wordmark?:boolean}>={
 abstract:{palette:'abstract-capital-group',logo:'abstract-wordmark.png',wordmark:true},
 ahava:{palette:'ahava-capital-group',logo:'ahava-capital-group.jpg'},
 takemore:{palette:'take-more-funding',logo:'take-more-funding.svg'},
 venture:{palette:'venture-business-capital',logo:'venture-business-capital.svg',wordmark:true},
 'bankable-credit':{palette:'bankable-credit',logo:'bankable-wordmark.svg',wordmark:true},
 'imagination-orthodontics':{palette:'imagination-orthodontics',logo:'imagination-orthodontics.jpg'},
 tyh:{palette:'tyh-marketing',logo:'tyh-marketing.svg'},
};
export type AppearanceSession={role:string,allowedEntityIds:string[],workspace?:{entityId:string|null}};
/** A visual projection of existing session scope; never used to authorize data. */
export function companyAppearance(candidate:string|null|undefined,user:AppearanceSession|null,authRequired=true){
 const id=user?.workspace?user.workspace.entityId:candidate;
 if(!id||!Object.hasOwn(brands,id)||(!user&&authRequired)||user&&user.role!=='admin'&&!user.allowedEntityIds.includes(id))return null;
 const brand=brands[id],palette=companyThemes[brand.palette];
 return {id,paletteId:brand.palette,...palette,logo:'/email-assets/company-logos/'+brand.logo,wordmark:brand.wordmark||false};
}
export const companyAwareRoutes=new Set(['/inbox','/campaigns','/campaigns/new','/campaigns/calendar','/social','/social/studio','/creatives','/calendar','/reports','/setup','/company-setup','/marketing-workflows']);
export function companyRouteHint(pathname:string,entity:string|null){
 const detail=/\/brands\/([^/]+)$/.exec(pathname);
 return detail?detail[1]:companyAwareRoutes.has(pathname)?entity:null;
}
export function companyHref(path:string,id:string|undefined){
 if(!id||!companyAwareRoutes.has(path))return path;
 return path+'?'+new URLSearchParams({entity:id,brandId:id});
}
