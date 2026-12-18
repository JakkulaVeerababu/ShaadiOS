export interface DispatchRequest {
  baseRevision: number;
  vendor: "catering" | "venue" | "ushers";
  channel: "sms" | "whatsapp";
  consentConfirmed: boolean;
  sendConfirmed: boolean;
}

export interface DispatchResult {
  status: "accepted" | "pending" | "unknown" | "rejected";
  duplicate: boolean;
}
