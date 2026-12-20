import { ApiError, EVENT_ID, type ManualMove } from "./api";
import { manualPlan } from "./manualPlan";
import { parseSheets } from "./browserImport";
import { applyEdit, logEdit, recount } from "./browserDomain";
import { verify } from "./browserChecks";
import { instructionView, reconcileDirections, updateProgress, type StoredWedding as Stored } from "./browserHandoff";
import type { EventView, Command, Proposal, HandoffUpdate } from "./types";
import tables from "../../examples/csv/tables.csv?raw";
import guests from "../../examples/csv/guests.csv?raw";

type Payload = { baseRevision:number; proposalId:string; command:Command; manual?:ManualMove;
  tablesCsv:string; guestsCsv:string; name:string; confirmUnseated:boolean };
const key = (id:string) => "shaadios:browser:v1:" + id;
// Drafts are private to this tab. The chart is shared by same-origin tabs on this browser.
let draft:Proposal | null=null;
function load(id:string):Stored {
  const raw=localStorage.getItem(key(id));
  if(raw){
    const record:Stored=JSON.parse(raw);
    // Upgrade the original device-only checklist once, on the next successful save.
    if(record.progressVersion===undefined){
      record.progressVersion=0;
      try{
        const old=JSON.parse(localStorage.getItem("shaadios-usher-"+id+"-"+record.ev.approvedRevision) ?? "{}");
        for(const step of record.moves)if(old?.[step.order]===true)step.status="done";
      }catch{ /* Invalid legacy progress cannot mark anyone as moved. */ }
    }
    return record;
  }
  if(id!=="winter-wedding-demo")throw new ApiError(404,"missing","This wedding is saved only on the browser where it was created.");
  const sample=parseSheets(tables, guests,"Winter reception, fictional demo wedding",id,false);
  if(!sample.event)throw new Error("Unable to load the demo sheets.");
  return init(sample.event);
}
function init(ev:EventView):Stored {
  recount(ev);
  ev.history=[{revision:1,kind:"seed",at:new Date().toISOString(),
    text:"Wedding loaded: "+ev.counts.confirmed+" confirmed guests at "+ev.tables.length+" tables."}];
  return {ev,moves:[],progressVersion:0};
}
function save(data:Stored){
  try{localStorage.setItem(key(data.ev.eventId),JSON.stringify(data));}
  catch{throw new ApiError(507,"storage","Browser storage is full or disabled. The change was not saved.");}
  return data.ev;
}
function plan(ev:EventView):Promise<Proposal>{
  return new Promise((resolve,reject)=>{
    const worker = new Worker(new URL("./planner.worker.ts",import.meta.url), {type:"module"});
    const timer=window.setTimeout(()=>{worker.terminate();reject(new Error("Calculation took too long. Try again or use the AWS version."));},45000);
    const finish=()=>{worker.terminate();clearTimeout(timer);};
    worker.onmessage=({data})=>{
      finish();
      if(data.problem) reject(new Error("The browser could not solve this chart. "+data.problem));
      else resolve(data.plan);
    };
    worker.onerror=()=>{finish();reject(new Error("Could not load the in-browser solver. Check the connection and reload."));};
    worker.postMessage(ev);
  });
}
export async function browserRequest(method:string,path:string,body:unknown) {
  const input=body as Payload;
  if (path==="/imports/check" || path==="/imports/create"){
    const id="w-"+crypto.randomUUID().replaceAll("-","");
    const {check,event}=parseSheets(input.tablesCsv,input.guestsCsv,path.endsWith("check")?"Preview":input.name,id,input.confirmUnseated??true);
    if(path.endsWith("check"))return check;
    if(!event)throw new ApiError(422,"invalidSheets","Correct the sheets before creating the wedding.",check.problems);
    return save(init(event));
  }
  if(method==="GET"){
    const record=load(EVENT_ID);
    return path==="/handoff"?instructionView(record):record.ev;
  }
  const action=async()=>{
    const record=load(EVENT_ID), ev=record.ev;
    if(path==="/approvals" && input.proposalId && ev.lastApprovalId===input.proposalId)return {...ev,alreadyApplied:true};
    if(input.baseRevision!==ev.revision)throw new ApiError(409,"staleRevision","A newer chart is available.",{currentRevision:ev.revision});
    if(path==="/handoff" && method==="POST"){
      const next=updateProgress(record,body as HandoffUpdate);
      if(!next)throw new ApiError(409,"progressChanged","The instructions changed. Refresh before continuing.");
      save(next);
      return instructionView(next);
    }
    if(method==="PATCH")return save({...record,ev:applyEdit(ev,input.command)});
    if(path==="/proposals"){
      if (method!=="POST" || Object.keys(input).some(k=>!["baseRevision","manual"].includes(k)))
        throw new ApiError(422,"invalidFields","Choose a party and destination or request a new plan.");
      draft=input.manual === undefined ? await plan(ev) : manualPlan(ev, input.manual);
      return draft;
    }
    if(path==="/approvals"){
      if(!draft?.assignments || !draft.proposalId || draft.proposalId!==input.proposalId ||
          draft.baseRevision!==ev.revision || draft.eventId!==ev.eventId ||
          !verify(ev,draft.assignments).every(check=>check.ok))
        throw new ApiError(422,"invalidProposal","Find a fresh plan before approving.");
      const target=draft.assignments;
      if(ev.approvedRevision===ev.revision && ev.guests.every(g=>!g.confirmed || g.table===target[g.id]))
        return {...ev,alreadyApplied:true};
      const directions=reconcileDirections(record,target);
      for(const guest of ev.guests) guest.table=guest.confirmed ? draft.assignments[guest.id] : null;
      ev.lastApprovalId=draft.proposalId;
      ev.approvedRevision=ev.revision+1;
      logEdit(ev,"approve","Approved a plan with "+draft.moveCount+" moves and "+draft.counts?.firstAssignments+" first assignments.");
      return save({...record,ev,...directions});
    }
    throw new ApiError(403,"demoOnly","The browser demo cannot send provider messages.");
  };
  // Never hold the write lock during CP-SAT search. Approval rechecks the revision inside the lock.
  if(path==="/proposals")return action();
  if(!navigator.locks)throw new Error("Open the demo over HTTPS in a modern browser to save changes safely.");
  return navigator.locks.request(key(EVENT_ID),action);
}
