import test from 'node:test';
import assert from 'node:assert/strict';
import {setupDestination} from '../src/lib/setup-navigation';
test('owner setup leaves the scoped bridge using the same company and section',()=>{
 assert.deepEqual(setupDestination('/company-setup?entity=abstract#website',true,true),{href:'https://www.igleadsuite.com/company-setup?entity=abstract#website',external:true});
});
test('staff never receive a vault or owner-admin destination',()=>{
 assert.equal(setupDestination('/company-setup?entity=abstract#website',true,false),null);
 assert.equal(setupDestination(undefined,true,true),null);
});
test('native administration and permitted workspace screens retain their own routing',()=>{
 for(const [href,embedded,owner]of [['/company-setup?entity=abstract',false,true],['/inbox?entity=abstract',true,false],['/social?entity=abstract',true,true]] as const)assert.deepEqual(setupDestination(href,embedded,owner),{href,external:false});
});
