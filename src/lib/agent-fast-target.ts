export type FastAgentTarget={companyId:'igf-ventures'|'abstract-capital-group';rootId:string};
const pattern=/^\/api\/agent-runtime\/wake\/(igf-ventures|abstract-capital-group)\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/;
export function parseAgentWakePath(path:string):FastAgentTarget|null{const m=pattern.exec(path);return m?{companyId:m[1] as FastAgentTarget['companyId'],rootId:m[2]}:null;}
export function agentWakePath(target:FastAgentTarget){const path='/api/agent-runtime/wake/'+target.companyId+'/'+target.rootId;if(!parseAgentWakePath(path))throw Error('Choose an existing company chat request.');return path;}
