import { solve, proposeInBrowser } from "./browserSolver";
import { applyEdit } from "./browserDomain";
import { affectedAt, failureCommand, tablesFor, type Failure, type Risk } from "./rehearsal";
import type { EventView } from "./types";

// Nothing in this worker can write to the event store or replace an approvable draft.
self.onmessage=async ({data}:{data:{ev:EventView; failure?:Failure}})=>{
  try {
    const {ev,failure}=data;
    if(failure){
      const baseline=await solve(ev,3);
      self.postMessage({baseline:baseline.status,baselineMoves:baseline.moveCount});
      for(const t of tablesFor(ev,failure)){
        const trial=applyEdit(ev,failureCommand(failure,t));
        const plan=await solve(trial,1.2);
        const row:Risk={id:t.id,affected:affectedAt(ev,t,failure),status:plan.status,
          moves:plan.moveCount,first:plan.counts?.firstAssignments};
        self.postMessage({row});
      }
      self.postMessage({complete:true});
    }else{
      const plan=await proposeInBrowser(ev);
      // A rehearsal is never a ticket to approve a proposal.
      self.postMessage({plan:{...plan,proposalId:null}});
    }
  }catch(e){self.postMessage({error:e instanceof Error?e.message:"Could not complete the trial."});}
};
