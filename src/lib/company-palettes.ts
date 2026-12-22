/** Shared presentation, never an authorization source. Site colors checked Dec 22, 2026. */
export type CompanyTheme={name:string,deep:string,main:string,bright:string,ice:string,paper:string,accent?:string,onAccent?:string,canvas?:'dark'|'white',source:string,provisional?:boolean};
export const companyThemes:Record<string,CompanyTheme>={
 'abstract-capital-group':{name:'Abstract Capital Group',deep:'#081e37',main:'#0a4b7c',bright:'#116b9b',ice:'#a8d9ee',paper:'#f2f7fb',source:'https://abstractcapitalgroup.com/'},
 'ahava-capital-group':{name:'Ahava Capital Group',deep:'#162d24',main:'#204735',bright:'#54745a',ice:'#d4ddb8',paper:'#f5f2e9',source:'https://www.ahavacapital.com/'},
 'take-more-funding':{name:'Take More Funding',deep:'#080e0b',main:'#10251b',bright:'#183326',ice:'#b0f1bf',paper:'#f2f7f0',accent:'#89dd9b',onAccent:'#080e0b',canvas:'dark',source:'https://takemorefunding.com/'},
 'venture-business-capital':{name:'Venture Business Capital',deep:'#142d24',main:'#194b36',bright:'#3d6d50',ice:'#e1cfaa',paper:'#fafbf7',source:'https://www.venturebusinesscapital.com/'},
 'bankable-credit':{name:'Bankable Credit',deep:'#071c46',main:'#0a3283',bright:'#123d87',ice:'#dbe7fa',paper:'#ffffff',canvas:'white',source:'https://www.bankablecredit.com/'},
 'tyh-marketing':{name:'TYH Marketing',deep:'#0a0a0b',main:'#16161a',bright:'#1e1e23',ice:'#98c200',paper:'#f4f4f0',accent:'#98c200',onAccent:'#0a0a0b',canvas:'dark',source:'https://www.tyhmarketing.com/'},
 'imagination-orthodontics':{name:'Imagination Orthodontics',deep:'#141414',main:'#1b1d19',bright:'#2b2c27',ice:'#f4c29e',paper:'#ffffff',accent:'#ee9256',onAccent:'#141414',source:'https://imaginationorthodontics.com/'},
 'braces-at-brick':{name:'Braces @ Brick',deep:'#141414',main:'#1b1d19',bright:'#2b2c27',ice:'#f4c29e',paper:'#ffffff',accent:'#ee9256',onAccent:'#141414',source:'https://imaginationorthodontics.com/locations/'},
 'colts-neck-center':{name:'Colts Neck Center',deep:'#272624',main:'#35332f',bright:'#504b43',ice:'#e8e2d6',paper:'#f7f4ef',source:'https://coltsneckortho.com/'},
 'igf-ventures':{name:'IGF Ventures',deep:'#20262a',main:'#424647',bright:'#746b50',ice:'#e2d3ac',paper:'#f6f5f0',source:'Existing IGF workspace identity; public site is a holding page.',provisional:true},
 'inspired-management':{name:'Inspired Management',deep:'#292331',main:'#514459',bright:'#786882',ice:'#ddd0e7',paper:'#f6f3f8',source:'Provisional workspace palette; approved brand artwork not supplied.',provisional:true},
};
export function companyThemeProperties(id:string):Record<string,string>{
 const t=companyThemes[id];
 return t?{'--company-deep':t.deep,'--company-main':t.main,'--company-bright':t.bright,'--company-ice':t.ice,'--company-paper':t.paper,'--company-accent':t.accent||t.main,'--company-on-accent':t.onAccent||'#ffffff'}:{};
}

export type CompanyChoice={id:string,name:string};
/** Navigation state may narrow only the catalog already supplied for the user. */
export function companyChoice(id:string|undefined,companies:CompanyChoice[]):CompanyChoice{
 return companies.find(c=>c.id===id)||{id:'all',name:'All assigned companies'};
}
export function companyNavigationChoice(id:string|undefined,companies:CompanyChoice[],destination:string):CompanyChoice{
 return ['Home','Users & Access','Settings','History','Connections','Workflow builder','Overview'].includes(destination)?{id:'all',name:'All assigned companies'}:companyChoice(id,companies);
}
