import {metaOrganicSchema} from "./meta-organic";
import {publicMetaState} from "./meta-reporting";

/** This read path accepts metadata and secret-free JSON only; it never opens the provider vault. */
export function metaOrganicView(entityId:string,source:{revision:number}|null,row:{sourceRevision:number;expiresAt:Date;report:unknown}|null,now=new Date()){
 if(!source)return {automaticRefreshEnabled:false,report:null,detail:"This company needs its own verified Meta read connection."};
 const report=row?metaOrganicSchema.parse(row.report):null;
 if(report&&report.entityId!==entityId)throw Error("Company report mismatch");
 const enabled=!!row&&row.sourceRevision===source.revision&&row.expiresAt>now;
 if(report)for(const section of [report.facebook,report.facebookScheduled,report.instagram]){
  if(!enabled){section.state="needs_access";section.detail="Meta access expired or changed since this report. These are dated saved records; wait for a verified native check.";}
  else if(section.state==="verified"&&(!section.lastSuccessfulAt||now.getTime()-Date.parse(section.lastSuccessfulAt)>45*60_000)){section.state="stale";section.detail="The provider check is overdue. Last successful records are retained; check background monitoring.";}
 }
 return {automaticRefreshEnabled:row?enabled:true,report,detail:!row||enabled?"Direct Meta reads run in the existing 15-minute native connection check. The embedded service runs no background worker.":"This company's Meta access changed or expired. A successful native check must confirm current access before automatic reports resume."};
}

/** Saved account/ad reports use the same company binding and revision as organic evidence. */
export function sharedMetaConnectionView(entityId:string,source:{revision:number}|null,row:{sourceRevision:number;expiresAt:Date;report:unknown}|null,now=new Date()){
 const view=metaOrganicView(entityId,source,row,now),connection=view.report?.connection;
 if(!connection)return {...publicMetaState(null,source?.revision??0,now),binding:undefined,state:source?"needs_attention":"not_connected",isAdmin:false,vaultConfigured:false,sharedReport:true};
 if(connection.binding.pageId!==view.report!.pageId||connection.snapshot.page.id!==view.report!.pageId||(connection.snapshot.instagram?.id??null)!==view.report!.instagramId)throw Error("Company report binding mismatch");
 const state=publicMetaState(connection,source!.revision,now);
 if(!view.automaticRefreshEnabled)state.state=row&&row.expiresAt<=now?"expired":"needs_attention";
 else if(now.getTime()-Date.parse(connection.snapshot.checkedAt)>45*60_000)state.state="stale";
 return {...state,binding:connection.binding,isAdmin:false,vaultConfigured:false,sharedReport:true};
}
