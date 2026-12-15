/** Owner administration stays outside the company-scoped Command Center bridge. */
export function setupDestination(href:string|undefined,embedded:boolean,owner:boolean){
 if(!href)return null;
 if(!embedded||!/^\/company-setup(?:[?#]|$)/.test(href))return {href,external:false};
 if(!owner)return null;
 return {href:'https://www.igleadsuite.com'+href,external:true};
}
