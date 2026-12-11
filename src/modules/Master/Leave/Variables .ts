// ─── Core Data Types ──────────────────────────────────────────────────────────

export type RequestKind = "Leave" | "Permission";
export type RequestStatus = "Pending" | "Approved" | "Rejected" | "Cancelled";

export type LeaveRecord = {
  Id: number | string;
  Kind?: RequestKind;
  User_Id: number | string;
  FromDate: string;
  ToDate: string;
  Session: string;
  NoOfDays: number;
  FromTime?: string;
  ToTime?: string;
  Minutes?: number;
  LeaveType_Id: number | string | null;
  Department: string;
  InCharge: number | string | null;
  Reason: string;
  Created_By: number | string | null;
  Created_At?: string;
  Approved_By: number | string | null;
  Approved_At?: string | null;
  Approver_Reason: string | null;
  Status: string;
  statusText?: string;

  // Notification & tracking flags
  Seen?: boolean;
  IncSeen?: boolean;
  InChargeNew?: number | string | null;
  EditSeen?: boolean;
  EditNote?: string;

  // Resolved fields (joined in frontend from dropdowns)
  UserName?: string;
  LeaveType?: string;
  InChargeName?: string;
  ApproverName?: string;
};

export type DeletedLeaveNote = {
  Id: number;
  User_Id: number;
  Kind: RequestKind;
  FromDate: string;
};

export type LeaveCreateInput = {
  Kind?: RequestKind;
  User_Id: number;
  FromDate: string;
  ToDate: string;
  Session?: string;
  NoOfDays?: number;
  FromTime?: string;
  ToTime?: string;
  Minutes?: number;
  LeaveType_Id?: number | null;
  Department: string;
  InCharge: number | null;
  Reason: string;
  Created_By: number | null;
  Approved_By?: number | null;
  Status?: string;
  Approver_Reason?: string;
  Seen?: boolean;
  IncSeen?: boolean;
  InChargeNew?: number | null;
};

export type LeaveUpdateInput = Partial<LeaveCreateInput> & {
  Id: number;
  InChargePrev?: number | null;
  EditSeen?: boolean;
  EditNote?: string;
};

// ─── Dropdown Types ───────────────────────────────────────────────────────────

export type EmployeeDropdown = {
  value: number;
  label: string;
  userTypeId?: number;
  dept?: string;
};

export type LeaveTypeDropdown = {
  Id: number;
  LeaveType: string;
  Total?: number;
  TotalDays?: number;
  MaxDays?: number;
};

export type DepartmentDropdown = {
  value: string | number;
  label: string;
};

export function getEmployeeDepartmentOption(
  department: string | undefined,
  departments: DepartmentDropdown[]
): DepartmentDropdown | null {
  const value = department?.trim();
  if (!value) return null;
  const key = value.toLowerCase();
  return departments.find((d) =>
    String(d.value).trim().toLowerCase() === key ||
    String(d.label).trim().toLowerCase() === key
  ) ?? { value, label: value };
}

export type UserDropdown = {
  value: number;
  label: string;
  userTypeId?: number;
  dept?: string;
};

// ─── API Response ─────────────────────────────────────────────────────────────

export interface BasicApiResponse {
  success: boolean;
  message?: string;
  data: unknown;
  totalRecords?: number;
  others?: {
    department?: DepartmentDropdown[];
  };
}

export interface ApproveDataResponse {
  success: boolean;
  message: string;
  data: LeaveRecord[];
  totalRecords: number;
}

// ─── Filter / Form State ──────────────────────────────────────────────────────

export type LeaveFilterState = {
  employeeId: number;
  fromDate: string;
  toDate: string;
  kind: "All" | RequestKind;
  status: "All" | RequestStatus;
};

export type EmployeeApply = {
  EmpId: number | string | null;
  Name: string;
};

export type LeaveFormState = {
  kind: RequestKind;
  employeeApply: EmployeeApply;
  fromDate: string;
  toDate: string;
  session: string;
  noOfDays: number;
  fromTime: string;
  toTime: string;
  leaveType: LeaveTypeDropdown | null;
  selectedDepartment: DepartmentDropdown | null;
  selectedInCharge: UserDropdown | null;
  reason: string;
  status: string;
  approverReason: string;
};

export type LeaveDialogMode = "form" | "confirm" | "delete";

export type ConfirmActionState = {
  id: number;
  status: "Approved" | "Rejected";
  record: LeaveRecord;
  comment: string;
};

// ─── Page Props ───────────────────────────────────────────────────────────────

export interface PageProps {
  loadingOn?: () => void;
  loadingOff?: () => void;
}

// ─── Constants & Helpers ──────────────────────────────────────────────────────

export const PERM_MAX_MINUTES = 120;
export const PERM_MAX_PER_MONTH = 3;

export const SESSION_OPTIONS = ["FN", "AN", "Full"] as const;
export type SessionType = (typeof SESSION_OPTIONS)[number];

export const KIND_OPTIONS: RequestKind[] = ["Leave", "Permission"];

export const STATUS_OPTIONS: { value: RequestStatus; label: RequestStatus }[] = [
  { value: "Pending", label: "Pending" },
  { value: "Approved", label: "Approved" },
  { value: "Rejected", label: "Rejected" },
];

export const getLocalIsoDate = (date: Date = new Date()): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

export const dateForInput = (date?: string | null): string =>
  date?.match(/^\d{4}-\d{2}-\d{2}(?=$|[T ])/u)?.[0] ?? "";

export const fmtDate = (date?: string | null): string => {
  const d = dateForInput(date);
  return d ? d.split("-").reverse().join("-") : "--";
};

export const fmtMin = (m?: number | null): string => {
  const mins = Number(m) || 0;
  if (mins <= 0) return "0 min";
  const hr = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hr > 0 ? `${hr} hr ` : ""}${rem > 0 ? `${rem} min` : ""}`.trim();
};

export const minutesBetween = (a?: string, b?: string): number => {
  if (!a || !b) return 0;
  const [h1, m1] = a.split(":").map(Number);
  const [h2, m2] = b.split(":").map(Number);
  if ([h1, m1, h2, m2].some((v) => Number.isNaN(v))) return 0;
  return h2 * 60 + m2 - (h1 * 60 + m1);
};

export const getLeaveTypeTotal = (lt: LeaveTypeDropdown): number => {
  const apiVal = Number(lt.Total ?? lt.TotalDays ?? lt.MaxDays);
  if (apiVal > 0) return apiVal;
  const name = (lt.LeaveType || "").toLowerCase();
  if (name.includes("casual")) return 12;
  if (name.includes("sick")) return 10;
  if (name.includes("paid") || name.includes("earned") || name.includes("annual")) return 15;
  return 12;
};

export const getRecordKind = (r: Pick<LeaveRecord, "Kind" | "FromTime" | "ToTime" | "Session">): RequestKind => {
  if (r.Kind === "Permission" || r.Kind === "Leave") return r.Kind;
  if (r.Session === "Permission" || (Boolean(r.FromTime) && Boolean(r.ToTime))) return "Permission";
  return "Leave";
};

export const spanText = (r: LeaveRecord): string => {
  const kind = getRecordKind(r);
  if (kind === "Permission") {
    const mins = Number(r.Minutes) || minutesBetween(r.FromTime, r.ToTime);
    return `${r.FromTime || "--"} – ${r.ToTime || "--"}${mins > 0 ? ` (${fmtMin(mins)})` : ""}`;
  }
  return `${r.NoOfDays ?? 0} day(s) · ${r.Session || "Full"}`;
};

const today = getLocalIsoDate();

export const emptyLeaveForm: LeaveFormState = {
  kind: "Leave",
  employeeApply: { EmpId: null, Name: "" },
  fromDate: today,
  toDate: today,
  session: "Full",
  noOfDays: 1,
  fromTime: "10:00",
  toTime: "11:00",
  leaveType: null,
  selectedDepartment: null,
  selectedInCharge: null,
  reason: "",
  status: "Pending",
  approverReason: "",
};
