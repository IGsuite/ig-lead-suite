import {test} from 'node:test';
import assert from 'node:assert/strict';
import {companyAppearance,companyHref,companyRouteHint} from '../src/lib/company-appearance';
import {companyThemes} from '../src/lib/company-palettes';

test('company appearance uses approved Command Center palettes for both owner and assigned staff',()=>{
 const owner={role:'admin',allowedEntityIds:[]};
 for(const id of ['abstract','ahava','takemore','venture','bankable-credit','imagination-orthodontics','tyh']){
  const ownerBrand=companyAppearance(id,owner),staffBrand=companyAppearance(id,{role:'member',allowedEntityIds:[id]});
  assert.ok(ownerBrand);assert.deepEqual(ownerBrand,staffBrand);
  assert.equal(ownerBrand.main,companyThemes[ownerBrand.paletteId].main);
  assert.ok(ownerBrand.logo.startsWith('/email-assets/company-logos/'));
 }
 assert.equal(companyAppearance('tyh',owner)?.accent,'#98c200');
 assert.equal(companyAppearance('takemore',owner)?.canvas,'dark');
 assert.equal(companyAppearance('bankable-credit',owner)?.canvas,'white');
});
test('visual company context follows existing session scope and never substitutes another brand',()=>{
 const user={role:'member',allowedEntityIds:['abstract']};
 assert.equal(companyAppearance('tyh',user),null);
 assert.equal(companyAppearance('abstract',null),null);
 assert.equal(companyAppearance('abstract',null,false)?.id,'abstract');
 assert.equal(companyAppearance('tyh',{...user,workspace:{entityId:'abstract'}})?.id,'abstract');
 assert.equal(companyAppearance('abstract',{role:'admin',allowedEntityIds:[],workspace:{entityId:null}}),null);
 for(const id of ['all','shared','unknown','__proto__','toString'])assert.equal(companyAppearance(id,{role:'admin',allowedEntityIds:[]}),null);
});
test('company-aware navigation carries matching query inputs while aggregate destinations stay neutral',()=>{
 for(const path of ['/inbox','/campaigns','/social','/reports','/setup','/creatives','/calendar']){
  const url=new URL(companyHref(path,'tyh'),'https://example.invalid');
  assert.equal(url.searchParams.get('entity'),'tyh');assert.equal(url.searchParams.get('brandId'),'tyh');
  assert.equal(companyRouteHint(path,'tyh'),'tyh');
 }
 for(const path of ['/dashboard','/leads','/users','/settings','/brands']){
  assert.equal(companyHref(path,'tyh'),path);assert.equal(companyRouteHint(path,'tyh'),null);
 }
 assert.equal(companyRouteHint('/brands/abstract',null),'abstract');
});
