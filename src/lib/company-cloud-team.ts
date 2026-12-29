import {z} from 'zod';
import roster from './company-cloud-roster.json';
const companyAgents=roster;

export const teamAgentId=z.enum(companyAgents.map(a=>a.id) as [string,...string[]]);
export const initialCloudAgents=['abstract-marketing','igf-chief-of-staff'];
export function cloudAgent(id:string){const agent=companyAgents.find(a=>a.id===id);if(!agent)throw Error('Unknown company agent.');return agent;}
export function stageAgentId(stage:string){return stage==='ava'?'abstract-marketing':stage==='emma'?'igf-chief-of-staff':stage;}
/** Fixed, acyclic summary routes. The model cannot select a recipient or delegate. */
export function teamRoute(id:string):string[]{
 const a=cloudAgent(id);
 if(id==='igf-chief-of-staff')return [id];
 if(a.companyId==='igf-ventures')return [id,'igf-chief-of-staff'];
 if(a.managerId==='abstract-marketing')return [id,'abstract-marketing','igf-cmo','igf-chief-of-staff'];
 if(a.functionalManagerId)return [id,a.functionalManagerId,'igf-chief-of-staff'];
 if(id==='abstract-ceo')return [id,'igf-ceo','igf-chief-of-staff'];
 return [id,'abstract-ceo','igf-ceo','igf-chief-of-staff'];
}
export function cloudAssignmentBrief(id:string,brief:string){
 const a=cloudAgent(id);
 if(brief.length>1600)throw Error('Use at most 1,600 characters for a cloud task.');
 return `Act as ${a.name}, ${a.role}, for ${a.companyId} only. Responsibilities: ${a.responsibilities.slice(0,500)}\nAccountable manager: ${a.managerId==='owner'?'Issac':cloudAgent(a.managerId).name}.${a.functionalManagerId?' Functional standards: '+cloudAgent(a.functionalManagerId).name+'.':''} Company management and functional oversight do not grant access or authorize external actions.\nOwner-selected task:\n${brief}\nReturn a draft/review, never an external action. Missing company records are unavailable, not checked or healthy. Legal work is a checklist/questions for qualified counsel only; no legal conclusions. Do not request or infer private client, patient, banking or credential data. All business decisions remain with Issac.`;
}
