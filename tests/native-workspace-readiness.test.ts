import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nativeWorkspaceRequestAllowed} from '../src/lib/command-center-contract';
test('native workspace grants admit only the read-only company readiness check',()=>{
 assert.equal(nativeWorkspaceRequestAllowed('/api/providers/company-readiness','GET'),true);
 for(const method of ['POST','PUT','PATCH','DELETE','HEAD'])assert.equal(nativeWorkspaceRequestAllowed('/api/providers/company-readiness',method),false);
 for(const path of ['/api/campaigns','/api/replies/example/conversation','/api/integrations/tiktok-report','/api/providers/company-readiness/extra','/marketing/workspace/api/providers/company-readiness','/company-setup'])for(const method of ['GET','POST'])assert.equal(nativeWorkspaceRequestAllowed(path,method),false);
});
