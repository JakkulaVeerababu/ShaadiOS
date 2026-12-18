import { proposeInBrowser } from "./browserSolver";
self.onmessage=async ({data})=>{
  try {self.postMessage({plan:await proposeInBrowser(data)});}
  catch(error){self.postMessage({problem:String(error)});}
};
