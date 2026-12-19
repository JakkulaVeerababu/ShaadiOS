export type Warmth = "warm" | "sheltered" | "draughty";

export interface Table {
  id: string;
  capacity: number;
  wheelchairSpaces: number;
  warmth: Warmth;
  x: number;
  y: number;
}

export interface Guest {
  id: string;
  label: string;
  groupId: string;
  locked: boolean;
  needsWarmth: boolean;
  needsWheelchair: boolean;
  prefersWarmth: boolean;
  confirmed: boolean;
  table: string | null;
}

export interface Counts {
  confirmed: number;
  assigned: number;
  waiting: number;
  locked: number;
  pending: number;
  places: number;
}

export interface EventView {
  eventId: string;
  name: string;
  revision: number;
  counts: Counts;
  tables: Table[];
  guests: Guest[];
  separationCount: number;
  separatePairs?: string[][];
  waitingIds: string[];
  lastApprovalId: string | null;
  approvedRevision: number | null;
  alreadyApplied?: boolean;
  storage?: string;
  messagingEnabled?: boolean;
  groupNames?: Record<string, string>;
  attention?: Attention[];
  history?: HistoryEntry[];
}

export interface Move {
  order: number;
  groupId: string;
  title: string;
  guestIds: string[];
  labels: string[];
  from: string | null;
  to: string;
  count: number;
  firstAssignment: boolean;
  reason: string;
  coordinated: boolean;
}

export interface Remedy {
  kind: "splitGroup" | "unlockGroups";
  groupId: string;
  groupIds?: string[];
  parts?: string[][];
  question: string;
  outcome: string;
  movesIfApplied: number;
}

export interface Reason {
  kind: string;
  message: string;
}

export type SolverStatus = "OPTIMAL" | "FEASIBLE" | "INFEASIBLE" | "UNKNOWN" | "MODEL_INVALID";

export interface Proposal {
  eventId: string;
  baseRevision: number;
  status: SolverStatus;
  message: string;
  seconds: number;
  proposalId: string | null;
  provenMinimum?: boolean;
  moveCount?: number;
  unmetPreferences?: number;
  moves?: Move[];
  changedTables?: string[];
  evidence?: Evidence;
  counts?: {
    confirmed: number;
    previouslyAssigned: number;
    moved: number;
    unchanged: number;
    firstAssignments: number;
    assignedAfter: number;
    waitingAfter: number;
  };
  assignments?: Record<string, string>;
  explanation?: { reasons: Reason[]; remedies: Remedy[] };
  diagnosticRef?: string;
}

export type StepStatus = "pending" | "acknowledged" | "done";
export interface HandoffUpdate {
  baseRevision: number;
  progressVersion: number;
  order: number;
  status: StepStatus;
}
export interface Handoff {
  revision?: number;
  progressVersion?: number;
  revised?: boolean;
  paused?: boolean;
  eventId: string;
  approvedRevision: number | null;
  instructions: {
    order: number; labels: string[]; from: string | null; to: string; coordinated: boolean;
    status?: StepStatus; settled?: boolean;
  }[];
}

export type Command =
  | { type: "confirmGroup"; groupId: string }
  | { type: "lockGroup"; groupId: string }
  | { type: "unlockGroup"; groupId: string }
  | { type: "splitGroup"; groupId: string; parts: string[][]; consentConfirmed: boolean }
  | { type: "cancelGroup"; groupId: string }
  | { type: "updateTable"; tableId: string; warmth?: Table["warmth"]; capacity?: number; wheelchairSpaces?: number }
  | { type: "updateGuest"; guestId: string; label?: string; needsWarmth?: boolean; needsWheelchair?: boolean; prefersWarmth?: boolean }
  | { type: "addGuest"; label: string; groupId?: string; newGroupName?: string; needsWarmth?: boolean; needsWheelchair?: boolean; prefersWarmth?: boolean }
  | { type: "addSeparation"; guestIds: string[] }
  | { type: "removeSeparation"; guestIds: string[] };

export interface Attention {
  table: string;
  kind: "warmth" | "capacity" | "wheelchair" | "group" | "separation";
  guestIds: string[];
  locked: boolean;
  message: string;
}

export interface ImportProblem {
  file: string;
  row: number | null;
  column: string | null;
  message: string;
  fix: string;
}

export interface ImportCheck {
  ok: boolean;
  saved: false;
  problems: ImportProblem[];
  problemCount: number;
  summary?: { tables: number; places: number; guests: number; groups: number; seated: number; waiting: number; separations: number };
}

export interface HistoryEntry {
  revision: number;
  kind: "seed" | "confirm" | "lock" | "unlock" | "split" | "cancel" | "venue" | "approve" | "guest" | "addGuest" | "separation";
  text: string;
  at: string;
  table?: string;
  proposalId?: string;
}

export interface EvidenceCheck {
  rule: string;
  label: string;
  checked: number;
  ok: boolean;
}

export interface Evidence {
  groups: number;
  lockedGroups: number;
  movableGroups: number;
  movableGuests: number;
  tables: number;
  decisions: number;
  ruledOut: number;
  constraints: number;
  lowerBound: number | null;
  workers: number;
  seconds: number;
  checks: EvidenceCheck[];
}
