/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "../../../auth/authContext";
import {
  getEnrichedTodayPlan,
  getEnrichedWorkMaster,
  getEmployeeDropdown,
  getProjectDropdown,
  getTaskDropdown,
  getProjectScheduleMaster,
  isScheduleCompletedForNextDate,
  clearCaches,
} from "../../TodayPlan/todayplan.api";
import { getDashboardCacheSnapshot } from "../../Dashboard/All.api";
import { fetchLink } from "../../../Components/customFetch";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Box, FormControl, InputLabel } from "@mui/material";
import FilterableTable, {
  type Column,
  type TableRowData,
} from "../../../Components/dataTable";
import DashboardTopFilterBar from "../../../Components/TopFilterBar";
import SearchableSelect from "../../../Components/SearchableSelect";
import {
  type TaskRecord,
  type TaskCounts,
  buildTaskCountsMap,
  getTaskCounts,
} from "./MyListUtils";

// --- CSS matching Employee Daily Task Details HTML ---
const STYLES = `
.mylist-wrapper {
    font-family: Arial, sans-serif;
    background: #eee9df;
    color: #333;
    min-height: 100%;
    box-sizing: border-box;
}

.mylist-wrapper * {
    box-sizing: border-box;
}

.mylist-wrapper .container {
    width: 100%;
    padding: 12px;
}

.mylist-wrapper .page-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 15px;
}

.mylist-wrapper .page-header h2 {
    font-size: 28px;
    margin: 0;
}

.mylist-wrapper .header-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
}

.mylist-wrapper .btn {
    border: none;
    border-radius: 5px;
    padding: 9px 15px;
    cursor: pointer;
    font-size: 16px;
    font-weight: 600;
}

.mylist-wrapper .btn-primary {
    background: #c99f65;
    color: white;
}

.mylist-wrapper .btn-success {
    background: #198754;
    color: white;
}

.mylist-wrapper .btn-danger {
    background: #dc3545;
    color: white;
}

.mylist-wrapper .btn-secondary {
    background: #6c757d;
    color: white;
}

.mylist-wrapper .btn:hover {
    opacity: .9;
}

/* Table */

.mylist-wrapper .table-container {
    background: white;
    border: 1px solid #d1c7b9;
    border-radius: 5px;
    overflow-x: auto;
    width: 100%;
}

.mylist-wrapper table {
    width: 100%;
    min-width: 1150px;
    border-collapse: collapse;
    font-size: 16px;
}

.mylist-wrapper thead tr:first-child th {
    background: #f5f5f5;
    text-align: center;
    font-weight: 700;
    height: 27px;
}

.mylist-wrapper thead tr:first-child th:first-child,
.mylist-wrapper thead tr:first-child th:nth-child(2) {
    text-align: left;
}

.mylist-wrapper thead tr:first-child th:nth-child(3) {
    background: #e3f1fc;
}

.mylist-wrapper thead tr:nth-child(2) th {
    background: #f3f3f3;
    text-align: left;
    font-weight: 600;
    height: 27px;
}

.mylist-wrapper th, .mylist-wrapper td {
    border: 1px solid #d6d6d6;
    padding: 9px 10px;
    white-space: nowrap;
}

.mylist-wrapper tbody tr:nth-child(even) {
    background: #fff;
}

.mylist-wrapper tbody tr:nth-child(odd) {
    background: #f6f6f6;
}

.mylist-wrapper tbody tr:hover {
    background: #f0f4f8;
}

.mylist-wrapper .assigned-heading {
    background: #e3f1fc !important;
}

.mylist-wrapper .assigned-column {
    background: #f8fbfe;
}

.mylist-wrapper .total-column {
    background: #fffaf1;
    text-align: center;
    font-weight: 700;
    color: #795323;
}

.mylist-wrapper .no-data {
    text-align: center;
    padding: 25px;
    color: #777;
}

/* Applied Filter Chips */

.mylist-wrapper .active-filter-section {
    display: flex;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px;
    background: #fff;
    border-bottom: 1px solid #e5e5e5;
    min-height: 45px;
}

.mylist-wrapper .filter-chip-label {
    font-size: 16px;
    font-weight: 700;
    color: #555;
    padding: 6px 0;
}

.mylist-wrapper .active-filter-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 7px;
}

.mylist-wrapper .filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: #f5ead9;
    color: #795323;
    border: 1px solid #dfc49e;
    border-radius: 20px;
    padding: 6px 11px;
    font-size: 15px;
    font-weight: 600;
    max-width: 100%;
    overflow-wrap: anywhere;
}

.mylist-wrapper .filter-chip strong {
    color: #604018;
}

/* Pagination */

.mylist-wrapper .pagination {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 6px;
    padding: 12px;
}

.mylist-wrapper .pagination button {
    border: 1px solid #ccc;
    background: white;
    border-radius: 4px;
    padding: 7px 11px;
    cursor: pointer;
    font-size: 16px;
}

.mylist-wrapper .pagination button.active {
    background: #c99f65;
    color: white;
    border-color: #c99f65;
}

.mylist-wrapper .pagination button:disabled {
    opacity: .45;
    cursor: not-allowed;
}

.mylist-wrapper .page-info {
    font-size: 16px;
    margin-right: 8px;
}

/* Filter modal */

.mylist-wrapper .modal-overlay {
    display: none;
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,.45);
    z-index: 1000;
    justify-content: center;
    align-items: center;
    padding: 15px;
}

.mylist-wrapper .modal-overlay.show {
    display: flex;
}

.mylist-wrapper .filter-modal {
    background: white;
    width: 100%;
    max-width: 550px;
    max-height: 90vh;
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.mylist-wrapper .modal-header {
    background: #c99f65;
    color: white;
    padding: 15px 20px;
    display: flex;
    justify-content: space-between;
    align-items: center;
}

.mylist-wrapper .modal-header h3 {
    font-size: 22px;
    margin: 0;
}

.mylist-wrapper .close-icon {
    background: none;
    border: none;
    color: white;
    font-size: 25px;
    cursor: pointer;
}

.mylist-wrapper .modal-body {
    padding: 20px;
    overflow-y: auto;
}

.mylist-wrapper .filter-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 16px;
}

.mylist-wrapper .filter-group {
    position: relative;
    width: 100%;
}

.mylist-wrapper .filter-group label.main-label {
    display: block;
    font-size: 17px;
    font-weight: 600;
    margin-bottom: 7px;
}

.mylist-wrapper .multi-select {
    position: relative;
    width: 100%;
}

.mylist-wrapper .multi-select-trigger {
    width: 100%;
    height: 42px;
    background: white;
    border: 1px solid #ccc;
    border-radius: 5px;
    padding: 9px 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    cursor: pointer;
    text-align: left;
    font-size: 16px;
}

.mylist-wrapper .multi-select-trigger span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.mylist-wrapper .multi-select-panel {
    display: none;
    position: absolute;
    top: 47px;
    left: 0;
    width: 100%;
    background: white;
    border: 1px solid #ddd;
    border-radius: 5px;
    box-shadow: 0 5px 15px rgba(0,0,0,.15);
    z-index: 50;
    overflow: hidden;
}

.mylist-wrapper .multi-select.open .multi-select-panel {
    display: block;
}

.mylist-wrapper .dropdown-search {
    padding: 9px;
    border-bottom: 1px solid #eee;
}

.mylist-wrapper .dropdown-search input {
    width: 100%;
    height: 38px;
    border: 1px solid #c99f65;
    border-radius: 5px;
    padding: 8px;
    font-size: 16px;
}

.mylist-wrapper .dropdown-options {
    max-height: 180px;
    overflow-y: auto;
}

.mylist-wrapper .dropdown-option {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 9px 12px;
    cursor: pointer;
    font-size: 16px;
}

.mylist-wrapper .dropdown-option:hover {
    background: #edf3fa;
}

.mylist-wrapper .dropdown-option input {
    width: 15px;
    height: 15px;
    accent-color: #1680e8;
}

.mylist-wrapper .all-option {
    border-bottom: 1px solid #eee;
}

/* Modal Footer */

.mylist-wrapper .modal-footer {
    display: flex;
    justify-content: flex-end;
    gap: 9px;
    padding: 14px 20px;
    border-top: 1px solid #eee;
}

/* Responsive */

@media(max-width: 768px) {
    .mylist-wrapper .page-header {
        align-items: flex-start;
    }
}

@media(max-width: 450px) {
    .mylist-wrapper .header-actions {
        width: 100%;
    }

    .mylist-wrapper .header-actions .btn {
        flex: 1;
    }

    .mylist-wrapper .modal-footer {
        padding: 10px;
        gap: 5px;
    }

    .mylist-wrapper .active-filter-section {
        padding: 9px;
    }
}
`;

// --- Helper Functions ---
const getDateOnly = (dateInput: string | Date | null | undefined): string => {
  if (!dateInput) return "";
  if (typeof dateInput === "string") {
    const s = dateInput.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    if (/^\d{2}[-/]\d{2}[-/]\d{4}/.test(s)) {
      const parts = s.slice(0, 10).split(/[-/]/);
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    if (/^\d{4}\/\d{2}\/\d{2}/.test(s)) {
      const parts = s.slice(0, 10).split("/");
      return `${parts[0]}-${parts[1]}-${parts[2]}`;
    }
  }
  try {
    const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    if (isNaN(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  } catch {
    return "";
  }
};

const removeDuplicates = <T extends Record<string, any>>(
  arr: T[],
  type: "assigned" | "executed"
): T[] => {
  if (!Array.isArray(arr)) return [];
  if (type === "executed") {
    const seen = new Map<string, T>();
    arr.forEach((item, idx) => {
      const wId = item.Work_Id;
      const dateStr = getDateOnly(item.Work_Dt || item.workDate || item.Work_Date);
      const key = wId
        ? `${wId}_${dateStr}`
        : `${item.Task_Id || ""}_${item.Sch_Id || ""}_${item.Emp_Id || ""}_${item.Start_Time || ""}_${dateStr}_${idx}`;
      if (!seen.has(key)) seen.set(key, item);
    });
    return Array.from(seen.values());
  }

  const seen = new Map<string, T>();
  arr.forEach((item) => {
    const empId = item.Emp_Id || item.emp_id || "";
    const taskId = item.Task_Id || item.task_id || "";
    const schId = item.Sch_Id || item.sch_id || "";
    const dateStr = getDateOnly(
      item.Task_Assign_dt ||
        item.Schedule_Sch_Date ||
        item.Sch_Date ||
        item.Schedule_Sch_Start_Date
    );
    const sTime = String(item.Sch_Time || item.Sch_Est_Start_Time || "").trim();
    const eTime = String(item.EN_Time || item.Sch_Est_End_Time || "").trim();
    const idFallback = item.Id || item.AN_No || "";
    const key = schId
      ? `${empId}_${taskId}_${schId}_${dateStr}_${sTime}_${eTime}`
      : `${empId}_${taskId}_${dateStr}_${sTime}_${eTime}_${idFallback}`;
    if (!seen.has(key)) seen.set(key, item);
  });
  return Array.from(seen.values());
};

const extractSentinelTime = (
  dateStr: string | null | undefined
): { hours: number; minutes: number } | null => {
  if (!dateStr || typeof dateStr !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const match = dateStr.match(/T(\d{2}):(\d{2})/);
    if (match) return { hours: parseInt(match[1], 10), minutes: parseInt(match[2], 10) };
    if (dateStr.endsWith("Z") || dateStr.includes("+")) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) return { hours: d.getHours(), minutes: d.getMinutes() };
    }
  }
  return null;
};

const formatTime = (timeStr: any): string => {
  if (!timeStr) return "-";
  try {
    const t = extractSentinelTime(timeStr);
    if (t) {
      const ampm = t.hours >= 12 ? "PM" : "AM";
      const h12 = t.hours % 12 || 12;
      return `${h12}:${String(t.minutes).padStart(2, "0")} ${ampm}`;
    }
    if (typeof timeStr === "string" && timeStr.includes(":")) {
      const [h, m] = timeStr.split(":");
      const hours = parseInt(h, 10);
      const ampm = hours >= 12 ? "PM" : "AM";
      return `${hours % 12 || 12}:${m.slice(0, 2)} ${ampm}`;
    }
    const d = new Date(timeStr);
    if (!isNaN(d.getTime())) {
      const hours = d.getHours();
      const ampm = hours >= 12 ? "PM" : "AM";
      return `${hours % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${ampm}`;
    }
    return "-";
  } catch {
    return "-";
  }
};

const extractTime = (
  timeStr: string | null | undefined
): { hours: number; minutes: number } | null => {
  if (!timeStr || timeStr === "-" || timeStr === "--:--" || timeStr === "—") return null;
  try {
    const s = String(timeStr).trim();
    const match12 = s.match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(AM|PM)$/i);
    if (match12) {
      let h = parseInt(match12[1], 10);
      const m = match12[2] ? parseInt(match12[2], 10) : 0;
      const period = match12[3].toUpperCase();
      if (period === "PM" && h < 12) h += 12;
      if (period === "AM" && h === 12) h = 0;
      return { hours: h, minutes: m };
    }
    const sentinel = extractSentinelTime(s);
    if (sentinel) return sentinel;
    const match24 = s.match(/^(\d{1,2}):(\d{2})/);
    if (match24) {
      return { hours: parseInt(match24[1], 10), minutes: parseInt(match24[2], 10) };
    }
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      return { hours: d.getHours(), minutes: d.getMinutes() };
    }
    return null;
  } catch {
    return null;
  }
};

const getDurationMinutes = (
  startTime: string | null | undefined,
  endTime: string | null | undefined
): number => {
  const start = extractTime(startTime);
  const end = extractTime(endTime);
  if (!start || !end) return 0;
  const startMins = start.hours * 60 + start.minutes;
  let endMins = end.hours * 60 + end.minutes;
  if (endMins < startMins) endMins += 24 * 60;
  if (endMins <= startMins) return 0;
  return endMins - startMins;
};

const calculateDuration = (
  startTime: string | null | undefined,
  endTime: string | null | undefined
): string => {
  if (
    !startTime ||
    !endTime ||
    startTime === "-" ||
    endTime === "-" ||
    startTime === "--:--" ||
    endTime === "--:--" ||
    startTime === "—" ||
    endTime === "—"
  ) {
    return "-";
  }
  try {
    const diff = getDurationMinutes(startTime, endTime);
    if (diff === 0) return "-";
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    if (h > 0) return `${h}h ${m > 0 ? `${m}m` : ""}`.trim();
    return `${m}m`;
  } catch {
    return "-";
  }
};

const assignedStatusConfig: Record<number, { label: string }> = {
  0: { label: "New" },
  1: { label: "New" },
  2: { label: "In Progress" },
  3: { label: "Completed" },
};

const getExecutedBadge = (status: any): { label: string } => {
  const s = String(status ?? "").toLowerCase();
  if (s === "3" || s === "completed") return { label: "Completed" };
  if (s === "2" || s === "pending") return { label: "Pending" };
  if (s === "1" || s === "in progress" || s === "inprocess") return { label: "In Progress" };
  return { label: String(status ?? "-") || "-" };
};

const parseWorkDone = (raw: string | null | undefined): string => {
  if (!raw) return "-";
  let text = raw;
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === "string") text = parsed;
    } catch {
      /* ignore error */
    }
  }
  const cleaned = text.replace(/\\n/g, "\n").trim();
  return cleaned || "-";
};

const EMPTY_LIST: any[] = [];

interface MyListCachedState {
  assignedTasks: any[];
  executedTasks: any[];
  scheduleData: any[];
  projectsList: any[];
  masterTasks: any[];
  employeesList: any[];
  mappedEmpId: number | null;
}

const myListCache = new Map<string, MyListCachedState>();

const normalizeArrayResponse = (res: any): any[] => {
  if (Array.isArray(res)) return res;
  if (res?.data?.items && Array.isArray(res.data.items)) return res.data.items;
  if (res?.data?.data && Array.isArray(res.data.data)) return res.data.data;
  if (res?.data && Array.isArray(res.data)) return res.data;
  if (res?.items && Array.isArray(res.items)) return res.items;
  return [];
};

const processLoadedDatasets = (
  todayItems: any[],
  workItems: any[],
  scheduleItems: any[],
  empList: any[],
  projectsList: any[],
  masterTasks: any[],
  mappedEmpId: number | null
): MyListCachedState => {
  const allowedEmpIds = new Set<number>(empList.map((e: any) => Number(e.Emp_Id)));

  const scopedToday =
    allowedEmpIds.size > 0
      ? todayItems.filter((t: any) => allowedEmpIds.has(Number(t.Emp_Id)))
      : todayItems;
  const scopedA = removeDuplicates(scopedToday, "assigned");

  const scopedWork =
    allowedEmpIds.size > 0
      ? workItems.filter((t: any) => allowedEmpIds.has(Number(t.Emp_Id)))
      : workItems;
  const processedWork = scopedWork.map((task: any) => {
    const resolvedName = task.taskDetails?.Task_Name || task.Task_Name || `Task ${task.Task_Id}`;
    return task.Task_Name === resolvedName ? task : { ...task, Task_Name: resolvedName };
  });
  const scopedE = removeDuplicates(processedWork, "executed");

  return {
    assignedTasks: scopedA,
    executedTasks: scopedE,
    scheduleData: scheduleItems,
    projectsList,
    masterTasks,
    employeesList: empList,
    mappedEmpId,
  };
};

interface InitialCacheResult {
  state: Partial<MyListCachedState>;
  hasFullData: boolean;
}

const getInitialCachedState = (
  token: string | null | undefined,
  companyId: number | null | undefined
): InitialCacheResult | null => {
  if (!token) return null;
  const cacheKey = `${token}::${companyId ?? "default"}`;
  const cached = myListCache.get(cacheKey);
  if (cached) return { state: cached, hasFullData: true };

  const snap = getDashboardCacheSnapshot();
  if (
    snap.projectEmpSchedules.length > 0 &&
    snap.workData.length > 0 &&
    snap.projects.length > 0 &&
    snap.tasks.length > 0 &&
    snap.employees.length > 0
  ) {
    const empMap = new Map(snap.employees.map((e: any) => [String(e.Emp_Id), e.Emp_Name]));
    const projMap = new Map(snap.projects.map((p: any) => [String(p.Project_Id), p.Project_Name]));
    const enrichedToday = snap.projectEmpSchedules.map((item: any) => ({
      ...item,
      Emp_Name: item.Emp_Name || empMap.get(String(item.Emp_Id)) || `Employee ${item.Emp_Id}`,
      Project_Name:
        item.Project_Name || projMap.get(String(item.Project_Id || "")) || `Project ${item.Project_Id || ""}`,
    }));
    return {
      state: processLoadedDatasets(
        enrichedToday,
        snap.workData,
        snap.projectSchedules,
        snap.employees,
        snap.projects,
        snap.tasks,
        null
      ),
      hasFullData: true,
    };
  }

  if (snap.employees.length > 0 || snap.projects.length > 0 || snap.tasks.length > 0) {
    return {
      state: {
        employeesList: snap.employees,
        projectsList: snap.projects,
        masterTasks: snap.tasks,
      },
      hasFullData: false,
    };
  }
  return null;
};

type FilterType = "employee" | "task" | "status";

const STATUS_OPTIONS = ["New", "In Progress", "Completed", "Pending"];

const MyList = () => {
  const { token, user, currentCompany, isSwitchingCompany } = useAuth();
  const effectiveCompanyId = currentCompany?.companyId ?? user?.Company_Id ?? null;
  const isAdmin =
    [0, 1].includes(Number(currentCompany?.UserTypeId ?? user?.UserTypeId ?? user?.userType ?? NaN));

  const initialCacheKey = token ? `${token}::${effectiveCompanyId ?? "default"}` : null;
  const initialCache = useMemo(
    () => getInitialCachedState(token, effectiveCompanyId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [loading, setLoading] = useState(!(initialCache?.hasFullData));
  const [assignedTasks, setAssignedTasks] = useState<any[]>(() => initialCache?.state.assignedTasks ?? []);
  const [executedTasks, setExecutedTasks] = useState<any[]>(() => initialCache?.state.executedTasks ?? []);
  const [scheduleData, setScheduleData] = useState<any[]>(() => initialCache?.state.scheduleData ?? []);
  const [projectsList, setProjectsList] = useState<any[]>(() => initialCache?.state.projectsList ?? []);
  const [masterTasks, setMasterTasks] = useState<any[]>(() => initialCache?.state.masterTasks ?? []);
  const [employeesList, setEmployeesList] = useState<any[]>(() => initialCache?.state.employeesList ?? []);
  const [mappedEmpId, setMappedEmpId] = useState<number | null>(() => initialCache?.state.mappedEmpId ?? null);
  const loadVersionRef = useRef(0);
  const hydratedKeyRef = useRef<string | null>(initialCache?.hasFullData ? initialCacheKey : null);

  // Filter Modal state
  const [filterModalOpen, setFilterModalOpen] = useState(false);

  // Draft selections in modal
  const [selections, setSelections] = useState<{
    employee: Set<string>;
    task: Set<string>;
    status: Set<string>;
  }>({
    employee: new Set(),
    task: new Set(),
    status: new Set(),
  });

  // Applied selections for table & chips
  const [appliedSelections, setAppliedSelections] = useState<{
    employee: Set<string>;
    task: Set<string>;
    status: Set<string>;
  }>({
    employee: new Set(),
    task: new Set(),
    status: new Set(),
  });

  const [tableResetKey, setTableResetKey] = useState(0);

  const projectLookup = useMemo(() => {
    const byId = new Map<number, any>();
    const byName = new Map<string, any>();
    for (const p of projectsList) {
      if (p?.Project_Id != null && !byId.has(Number(p.Project_Id))) {
        byId.set(Number(p.Project_Id), p);
      }
      if (p?.Project_Name) {
        const clean = String(p.Project_Name).trim().toLowerCase();
        if (clean && !byName.has(clean)) {
          byName.set(clean, p);
        }
      }
    }
    return { byId, byName };
  }, [projectsList]);

  const isProjectActive = useCallback(
    (item: any) => {
      if (!projectsList || projectsList.length === 0) return true;
      const projId =
        item?.Project_Id ??
        item?.project_id ??
        item?.Project_ID ??
        item?.Sch_Project_Id ??
        item?.sch_project_id ??
        item?.taskDetails?.Project_Id ??
        item?.projectDetails?.Project_Id;
      if (projId != null && projId !== 0 && projId !== "" && projId !== "0") {
        const proj = projectLookup.byId.get(Number(projId));
        if (proj) {
          const projStatus =
            proj.Project_Status !== undefined ? proj.Project_Status : proj.IsActive;
          if (projStatus !== undefined && projStatus !== null) {
            return Number(projStatus) === 1;
          }
        }
      }
      const projName =
        item?.Project_Name ??
        item?.project_name ??
        item?.Project_NAME ??
        item?.Sch_Project_Name ??
        item?.sch_project_name ??
        item?.taskDetails?.Project_Name ??
        item?.projectDetails?.Project_Name;
      if (projName) {
        const cleanName = String(projName).trim().toLowerCase();
        const proj = projectLookup.byName.get(cleanName);
        if (proj) {
          const projStatus =
            proj.Project_Status !== undefined ? proj.Project_Status : proj.IsActive;
          if (projStatus !== undefined && projStatus !== null) {
            return Number(projStatus) === 1;
          }
        }
      }
      if (item?.Project_Status !== undefined && item?.Project_Status !== null) {
        return Number(item.Project_Status) === 1;
      }
      if (item?.Project_IsActive !== undefined && item?.Project_IsActive !== null) {
        return Number(item.Project_IsActive) === 1;
      }
      if (item?.IsActive !== undefined && item?.IsActive !== null) {
        return Number(item.IsActive) === 1;
      }
      return true;
    },
    [projectsList, projectLookup]
  );

  // Load ALL available backend data (all dates) so overall counts and full listing work
  const loadData = useCallback(async (silent: boolean = false) => {
    if (!token) {
      setLoading(false);
      return;
    }

    const version = ++loadVersionRef.current;
    try {
      clearCaches(effectiveCompanyId);
      if (!silent) {
        setLoading(true);
      }

      const hasExplicitUserEmpId =
        (user as any)?.Emp_Id != null || (user as any)?.empId != null;
      const userIdForEmp = !hasExplicitUserEmpId
        ? user?.Global_User_ID ?? user?.id ?? null
        : null;

      // Start fast master dropdowns and progressively populate dialog inputs without waiting for heavy task/work lists
      const empPromise = getEmployeeDropdown(effectiveCompanyId).then((res) => {
        if (loadVersionRef.current === version) {
          const empList = normalizeArrayResponse(res);
          if (empList.length > 0) setEmployeesList(empList);
        }
        return res;
      });
      const projectsPromise = getProjectDropdown(effectiveCompanyId, undefined, undefined, silent)
        .then((res) => {
          if (loadVersionRef.current === version && Array.isArray(res) && res.length > 0) {
            setProjectsList(res);
          }
          return res;
        })
        .catch(() => []);
      const tasksMasterPromise = getTaskDropdown(effectiveCompanyId, undefined, undefined, silent)
        .then((res) => {
          if (loadVersionRef.current === version && Array.isArray(res) && res.length > 0) {
            setMasterTasks(res);
          }
          return res;
        })
        .catch(() => []);
      const empMappingPromise = userIdForEmp
        ? fetchLink({
            address: `masters/ticketTasks/getEmpId/${userIdForEmp}`,
            method: "GET",
          })
            .then((res) => {
              if (loadVersionRef.current === version) {
                const empMapData = (res as any)?.data;
                const resolved = Array.isArray(empMapData)
                  ? empMapData[0]?.Emp_Id ?? empMapData[0]?.emp_id
                  : empMapData?.Emp_Id ?? empMapData?.emp_id;
                if (resolved) setMappedEmpId(Number(resolved));
              }
              return res;
            })
            .catch(() => null)
        : Promise.resolve(null);

      const [todayRes, workRes, scheduleRes, empRes, projectsRes, tasksMasterRes, empMappingRes] = await Promise.all([
        getEnrichedTodayPlan({}, effectiveCompanyId),
        getEnrichedWorkMaster({}, effectiveCompanyId),
        getProjectScheduleMaster().catch(() => []),
        empPromise,
        projectsPromise,
        tasksMasterPromise,
        empMappingPromise,
      ]);

      if (loadVersionRef.current !== version) return;

      const todayItems = normalizeArrayResponse(todayRes);
      const workItems = normalizeArrayResponse(workRes);
      const scheduleItems = normalizeArrayResponse(scheduleRes);
      const empList = normalizeArrayResponse(empRes);
      const projectsArr = Array.isArray(projectsRes) ? projectsRes : [];
      const tasksArr = Array.isArray(tasksMasterRes) ? tasksMasterRes : [];

      const empMapData = (empMappingRes as any)?.data;
      const resolvedMappedId = Array.isArray(empMapData)
        ? empMapData[0]?.Emp_Id ?? empMapData[0]?.emp_id
        : empMapData?.Emp_Id ?? empMapData?.emp_id;
      const nextMappedEmpId = resolvedMappedId ? Number(resolvedMappedId) : null;

      const processed = processLoadedDatasets(
        todayItems,
        workItems,
        scheduleItems,
        empList,
        projectsArr,
        tasksArr,
        nextMappedEmpId
      );

      myListCache.set(`${token}::${effectiveCompanyId ?? "default"}`, processed);

      setMappedEmpId(processed.mappedEmpId);
      setAssignedTasks(processed.assignedTasks);
      setExecutedTasks(processed.executedTasks);
      setScheduleData(processed.scheduleData);
      setProjectsList(processed.projectsList);
      setMasterTasks(processed.masterTasks);
      setEmployeesList(processed.employeesList);
    } catch (error) {
      console.error("Error loading employee daily task details:", error);
    } finally {
      if (loadVersionRef.current === version) {
        setLoading(false);
      }
    }
  }, [token, effectiveCompanyId, user]);

  useEffect(() => {
    if (!isSwitchingCompany) {
      const currentKey = token ? `${token}::${effectiveCompanyId ?? "default"}` : null;
      if (currentKey && hydratedKeyRef.current === currentKey) {
        loadData(true);
        return;
      }
      const cached = getInitialCachedState(token, effectiveCompanyId);
      if (cached && currentKey) {
        if (cached.state.employeesList) setEmployeesList(cached.state.employeesList);
        if (cached.state.projectsList) setProjectsList(cached.state.projectsList);
        if (cached.state.masterTasks) setMasterTasks(cached.state.masterTasks);
        if (cached.hasFullData) {
          hydratedKeyRef.current = currentKey;
          setMappedEmpId(cached.state.mappedEmpId ?? null);
          setAssignedTasks(cached.state.assignedTasks ?? []);
          setExecutedTasks(cached.state.executedTasks ?? []);
          setScheduleData(cached.state.scheduleData ?? []);
          setLoading(false);
          loadData(true);
        } else {
          hydratedKeyRef.current = null;
          loadData(false);
        }
      } else {
        hydratedKeyRef.current = null;
        loadData(false);
      }
    }
  }, [loadData, isSwitchingCompany, token, effectiveCompanyId]);

  // Resolve logged-in employee (Emp_Id & Emp_Name) for both admin and non-admin users
  const loggedInEmployee = useMemo(() => {
    if (!user) return { empId: null as number | null, empName: "", hasMatchedEmployee: false };
    const explicitEmpId = (user as any)?.Emp_Id ?? (user as any)?.empId;
    const candidateUserIds = [
      currentCompany?.Local_User_ID ?? user.Local_User_ID,
      user.Global_User_ID,
    ]
      .filter((v) => v != null && v !== 0)
      .map((v) => Number(v));
    const userNameLower = String(user.Name || user.name || user.UserName || "")
      .trim()
      .toLowerCase();

    let matched: any = null;

    if (explicitEmpId != null) {
      matched = employeesList.find(
        (e: any) => Number(e.Emp_Id) === Number(explicitEmpId)
      );
    }

    if (!matched && candidateUserIds.length > 0) {
      const matches = employeesList.filter(
        (e: any) =>
          (e.User_Mgt_Id != null && candidateUserIds.includes(Number(e.User_Mgt_Id))) ||
          (e.UserId != null && candidateUserIds.includes(Number(e.UserId))) ||
          (e.userId != null && candidateUserIds.includes(Number(e.userId)))
      );
      matched = matches.length === 1 ? matches[0] : null;
    }

    if (!matched && mappedEmpId != null) {
      matched = employeesList.find((e: any) => Number(e.Emp_Id) === mappedEmpId);
    }
    if (!matched && isAdmin && userNameLower) {
      matched = employeesList.find(
        (e: any) => String(e.Emp_Name || "").trim().toLowerCase() === userNameLower
      );
    }

    return {
      empId:
        matched?.Emp_Id != null
          ? Number(matched.Emp_Id)
          : explicitEmpId != null
          ? Number(explicitEmpId)
          : mappedEmpId,
      empName: String(
        matched?.Emp_Name || (!isAdmin ? user.Name || user.name || user.UserName || "" : "")
      ).trim(),
      hasMatchedEmployee: Boolean(matched || explicitEmpId != null),
    };
  }, [currentCompany, isAdmin, user, employeesList, mappedEmpId]);

  const loggedInEmpName = loggedInEmployee.empName;
  const loggedInEmpId = loggedInEmployee.empId;

  // Initialize non-admin employee filter to logged-in employee
  useEffect(() => {
    if (!isAdmin && loggedInEmpName) {
      setSelections((prev) => ({
        ...prev,
        employee: new Set([loggedInEmpName]),
      }));
      setAppliedSelections((prev) => ({
        ...prev,
        employee: new Set([loggedInEmpName]),
      }));
    }
  }, [isAdmin, loggedInEmpName]);

  // All available employee names for filter dropdown (populated immediately from employeesList + task records)
  const allEmployeeNames = useMemo(() => {
    if (!isAdmin && loggedInEmpName) {
      return [loggedInEmpName];
    }
    const empSet = new Set<string>();
    for (const e of employeesList) {
      const name = String(e?.Emp_Name || "").trim();
      if (name) empSet.add(name);
    }
    for (const t of assignedTasks) {
      const name = String(t?.Emp_Name || "").trim();
      if (name) empSet.add(name);
    }
    for (const t of executedTasks) {
      const name = String(t?.Emp_Name || "").trim();
      if (name) empSet.add(name);
    }
    return Array.from(empSet).sort();
  }, [isAdmin, loggedInEmpName, employeesList, assignedTasks, executedTasks]);

  // Active individual employee filter set (defaults to logged-in admin/non-admin employee; selecting employee(s) or task(s) filters accordingly)
  const hasExplicitEmployeeFilter = useMemo(() => {
    return isAdmin && appliedSelections.employee.size > 0;
  }, [isAdmin, appliedSelections.employee.size]);

  const showAllEmployeesForAdminTaskFilter = useMemo(() => {
    return isAdmin && appliedSelections.employee.size === 0 && appliedSelections.task.size > 0;
  }, [isAdmin, appliedSelections.employee.size, appliedSelections.task.size]);

  const activeEmployeeFilterSet = useMemo(() => {
    if (hasExplicitEmployeeFilter) {
      return appliedSelections.employee;
    }
    if (showAllEmployeesForAdminTaskFilter) {
      return new Set<string>();
    }
    if (loggedInEmpName) {
      return new Set<string>([loggedInEmpName]);
    }
    return new Set<string>();
  }, [hasExplicitEmployeeFilter, showAllEmployeesForAdminTaskFilter, appliedSelections.employee, loggedInEmpName]);

  // Build TaskRecord[] from masters/tasks API; lists only logged-in user's employee data by default, or selected employee(s)
  const tasks = useMemo<TaskRecord[]>(() => {
    if (
      !hasExplicitEmployeeFilter &&
      !showAllEmployeesForAdminTaskFilter &&
      loggedInEmpId == null &&
      !loggedInEmpName
    ) {
      return [];
    }

    const selectedEmpNamesLower = new Set(
      Array.from(activeEmployeeFilterSet).map((n) => n.trim().toLowerCase())
    );
    const selectedEmpIds = new Set<number>();
    for (const e of employeesList) {
      const nameLower = String(e?.Emp_Name || "").trim().toLowerCase();
      if (nameLower && selectedEmpNamesLower.has(nameLower) && e?.Emp_Id != null) {
        selectedEmpIds.add(Number(e.Emp_Id));
      }
    }
    if (!hasExplicitEmployeeFilter && !showAllEmployeesForAdminTaskFilter && loggedInEmpId != null) {
      selectedEmpIds.add(loggedInEmpId);
    }

    const matchesEmployeeFilter = (item: any) => {
      if (!isAdmin) return Number(loggedInEmpId) > 0 && Number(item?.Emp_Id ?? item?.emp_id) === loggedInEmpId;
      if (showAllEmployeesForAdminTaskFilter) return true;
      if (item?.Emp_Id != null && selectedEmpIds.has(Number(item.Emp_Id))) {
        return true;
      }
      const itemName = String(item?.Emp_Name || "").trim().toLowerCase();
      return Boolean(itemName && selectedEmpNamesLower.has(itemName));
    };

    const scheduleBySchId = new Map<string, any>();
    const scheduleByTaskId = new Map<number, any>();
    for (const s of scheduleData || EMPTY_LIST) {
      const sId = String(s?.schId ?? s?.Sch_Id ?? s?.id ?? "").trim();
      if (sId && !scheduleBySchId.has(sId)) {
        scheduleBySchId.set(sId, s);
      }
      const tid = Number(s?.Task_Id ?? s?.taskId);
      if (tid && !scheduleByTaskId.has(tid)) {
        scheduleByTaskId.set(tid, s);
      }
    }

    const assignedByTaskId = new Map<number, any[]>();
    for (const plan of assignedTasks) {
      if (!matchesEmployeeFilter(plan)) continue;
      if (!isProjectActive(plan)) continue;

      const taskDate = getDateOnly(
        plan.Task_Assign_dt ||
          plan.Schedule_Sch_Date ||
          plan.Sch_Date ||
          plan.Schedule_Sch_Start_Date
      );
      const rawSchId = plan.Sch_Id ?? plan.schId ?? plan.Schedule_Sch_Id;
      const schId =
        rawSchId != null &&
        rawSchId !== "" &&
        rawSchId !== "0" &&
        rawSchId !== "null" &&
        rawSchId !== "undefined"
          ? String(rawSchId).trim()
          : "";
      const masterSch = schId ? scheduleBySchId.get(schId) : undefined;
      const schListForPlan = masterSch ? [masterSch] : EMPTY_LIST;
      if (isScheduleCompletedForNextDate(plan, schListForPlan, taskDate)) continue;

      const tid = Number(plan?.Task_Id);
      if (!tid) continue;
      let list = assignedByTaskId.get(tid);
      if (!list) {
        list = [];
        assignedByTaskId.set(tid, list);
      }
      list.push(plan);
    }

    const executedByTaskId = new Map<number, any[]>();
    for (const exTask of executedTasks) {
      if (!matchesEmployeeFilter(exTask)) continue;
      if (!isProjectActive(exTask)) continue;

      const tid = Number(exTask?.Task_Id);
      if (!tid) continue;
      let list = executedByTaskId.get(tid);
      if (!list) {
        list = [];
        executedByTaskId.set(tid, list);
      }
      list.push(exTask);
    }

    const projectMap = new Map<number, string>();
    for (const p of projectsList) {
      if (p?.Project_Id != null && p?.Project_Name) {
        projectMap.set(Number(p.Project_Id), String(p.Project_Name));
      }
    }

    const result: TaskRecord[] = [];
    for (let idx = 0; idx < masterTasks.length; idx++) {
      const mt = masterTasks[idx];
      const taskId = Number(mt?.Task_Id);
      if (!taskId) continue;

      const matchedAssigned = assignedByTaskId.get(taskId) || EMPTY_LIST;
      const matchedExecuted = executedByTaskId.get(taskId) || EMPTY_LIST;
      if (matchedAssigned.length === 0 && matchedExecuted.length === 0) continue;
      if (!isProjectActive(mt)) continue;

      const taskName = mt?.Task_Name || `Task ${mt?.Task_Id ?? idx + 1}`;
      const masterSch = scheduleByTaskId.get(taskId);

      const projId =
        mt?.Project_Id ??
        matchedAssigned[0]?.Project_Id ??
        matchedExecuted[0]?.Project_Id;
      const projectName =
        mt?.Project_Name ||
        (projId != null && projId !== "" ? projectMap.get(Number(projId)) : undefined) ||
        matchedAssigned[0]?.Project_Name ||
        matchedExecuted[0]?.Project_Name ||
        "-";

      // Multiple employees assigned to the same task displayed in the same Employee column
      const employeeSet = new Set<string>();
      for (const a of matchedAssigned) {
        const name = String(a?.Emp_Name || "").trim();
        if (name) employeeSet.add(name);
      }
      for (const e of matchedExecuted) {
        const name = String(e?.Emp_Name || "").trim();
        if (name) employeeSet.add(name);
      }
      const taskEmployees = Array.from(employeeSet);
      const employeeDisplay = taskEmployees.length > 0 ? taskEmployees.join(", ") : "-";

      // Assigned time details
      const firstAssigned = matchedAssigned[0];
      const startTimeRaw =
        firstAssigned?.Sch_Time ||
        firstAssigned?.Sch_Est_Start_Time ||
        firstAssigned?.Schedule_Sch_Est_Start_Time ||
        masterSch?.schEstStartTime ||
        masterSch?.Sch_Est_Start_Time ||
        null;
      const endTimeRaw =
        firstAssigned?.EN_Time ||
        firstAssigned?.Sch_Est_End_Time ||
        firstAssigned?.Schedule_Sch_Est_End_Time ||
        masterSch?.schEstEndTime ||
        masterSch?.Sch_Est_End_Time ||
        null;

      const assignedStart = formatTime(startTimeRaw);
      const assignedEnd = formatTime(endTimeRaw);
      const assignedDuration = calculateDuration(startTimeRaw, endTimeRaw);

      // Overall Total Assigned Dates & Total Working Days for this task
      const assignedDates = new Set<string>();
      const statusSet = new Set<string>();
      for (const a of matchedAssigned) {
        const d = getDateOnly(
          a.Task_Assign_dt ||
            a.Schedule_Sch_Date ||
            a.Sch_Date ||
            a.Schedule_Sch_Start_Date
        );
        if (d) assignedDates.add(d);
        const stat =
          assignedStatusConfig[Number(a.Invovled_Stat ?? 0)] ?? assignedStatusConfig[0];
        if (stat?.label) statusSet.add(stat.label);
      }

      const workingDates = new Set<string>();
      for (const ex of matchedExecuted) {
        const d = getDateOnly(ex.Work_Dt || ex.workDate || ex.Work_Date);
        const exStat = getExecutedBadge(ex.Work_Status);
        if (exStat?.label && exStat.label !== "-") statusSet.add(exStat.label);
        const hasWork =
          Boolean(ex.Start_Time || ex.Sch_Est_Start_Time) ||
          Boolean(ex.End_Time || ex.Sch_Est_End_Time) ||
          (exStat?.label && exStat.label !== "-") ||
          parseWorkDone(ex.Work_Done) !== "-";
        if (d && hasWork) workingDates.add(d);
      }

      const firstDate =
        assignedDates.values().next().value || workingDates.values().next().value || "";
      const statuses = Array.from(statusSet);

      result.push({
        key: `task_${taskId}`,
        date: firstDate,
        project: projectName,
        task: taskName,
        employee: employeeDisplay,
        employees: taskEmployees,
        statuses,
        totalAssignedDates: assignedDates.size,
        totalWorkingDays: workingDates.size,
        assignedStart,
        assignedEnd,
        assignedDuration,
        assignedStatus: statuses[0] || "-",
        executedStart: "-",
        executedEnd: "-",
        executedDuration: "-",
        executedStatus: "-",
        workDetails: "-",
      });
    }

    return result;
  }, [assignedTasks, executedTasks, scheduleData, isProjectActive, masterTasks, projectsList, activeEmployeeFilterSet, employeesList, hasExplicitEmployeeFilter, showAllEmployeesForAdminTaskFilter, loggedInEmpId, loggedInEmpName, isAdmin]);

  // Precomputed OVERALL counts for each Employee + Task (independent of filters & pagination)
  const taskCountsMap = useMemo(() => buildTaskCountsMap(tasks), [tasks]);

  const getCountsForTask = useCallback(
    (task: TaskRecord): TaskCounts => {
      return taskCountsMap.get(`${task.employee}::${task.task}`) ?? getTaskCounts(task, tasks);
    },
    [taskCountsMap, tasks]
  );

  const getTaskNameSetForEmployee = useCallback(
    (empName: string): Set<string> => {
      const targetEmpNameLower = empName.trim().toLowerCase();
      let targetEmpId: number | null = null;
      if (targetEmpNameLower) {
        const matched = employeesList.find(
          (e: any) =>
            String(e?.Emp_Name || "").trim().toLowerCase() === targetEmpNameLower
        );
        if (matched?.Emp_Id != null) targetEmpId = Number(matched.Emp_Id);
      } else if (!isAdmin && loggedInEmpId != null) {
        targetEmpId = loggedInEmpId;
      }

      if (targetEmpId == null && !targetEmpNameLower) {
        return new Set();
      }

      const matchesDraftEmp = (item: any) => {
        if (targetEmpId != null && item?.Emp_Id != null && Number(item.Emp_Id) === targetEmpId) {
          return true;
        }
        const itemName = String(item?.Emp_Name || "").trim().toLowerCase();
        return Boolean(targetEmpNameLower && itemName === targetEmpNameLower);
      };

      const empTaskIds = new Set<number>();
      for (const a of assignedTasks) {
        if (a?.Task_Id != null && matchesDraftEmp(a) && isProjectActive(a)) {
          empTaskIds.add(Number(a.Task_Id));
        }
      }
      for (const e of executedTasks) {
        if (e?.Task_Id != null && matchesDraftEmp(e) && isProjectActive(e)) {
          empTaskIds.add(Number(e.Task_Id));
        }
      }

      const taskNameSet = new Set<string>();
      for (const mt of masterTasks) {
        if (mt?.Task_Id != null && empTaskIds.has(Number(mt.Task_Id)) && isProjectActive(mt) && mt.Task_Name) {
          taskNameSet.add(mt.Task_Name);
        }
      }
      return taskNameSet;
    },
    [employeesList, isAdmin, loggedInEmpId, assignedTasks, executedTasks, masterTasks, isProjectActive]
  );

  // Employee dropdown options in dialog:
  // - Initial / no task selected: all employees
  // - When task(s) are selected: only employees related to the selected task(s)
  const dialogEmployeeOptions = useMemo(() => {
    if (!isAdmin && loggedInEmpName) {
      return [loggedInEmpName];
    }
    if (selections.task.size === 0) {
      return allEmployeeNames;
    }

    const selectedTaskNamesLower = new Set(
      Array.from(selections.task).map((t) => t.trim().toLowerCase())
    );
    const selectedTaskIds = new Set<number>();
    for (const mt of masterTasks) {
      const tName = String(mt?.Task_Name || "").trim().toLowerCase();
      if (mt?.Task_Id != null && tName && selectedTaskNamesLower.has(tName) && isProjectActive(mt)) {
        selectedTaskIds.add(Number(mt.Task_Id));
      }
    }

    const empNameById = new Map<number, string>();
    for (const e of employeesList) {
      if (e?.Emp_Id != null && e?.Emp_Name) {
        empNameById.set(Number(e.Emp_Id), String(e.Emp_Name).trim());
      }
    }

    const relatedEmpSet = new Set<string>();
    const collectEmpFromRecord = (item: any) => {
      const tid = item?.Task_Id != null ? Number(item.Task_Id) : null;
      const tName = String(item?.Task_Name || item?.taskDetails?.Task_Name || "").trim().toLowerCase();
      const matchesTask =
        (tid != null && selectedTaskIds.has(tid)) ||
        (tName !== "" && selectedTaskNamesLower.has(tName));
      if (!matchesTask || !isProjectActive(item)) return;

      const name = String(
        item?.Emp_Name || (item?.Emp_Id != null ? empNameById.get(Number(item.Emp_Id)) : "") || ""
      ).trim();
      if (name) relatedEmpSet.add(name);
    };

    for (const a of assignedTasks) collectEmpFromRecord(a);
    for (const e of executedTasks) collectEmpFromRecord(e);

    if (relatedEmpSet.size === 0 && loading && assignedTasks.length === 0 && executedTasks.length === 0) {
      return allEmployeeNames;
    }

    return Array.from(relatedEmpSet).sort();
  }, [
    isAdmin,
    loggedInEmpName,
    selections.task,
    allEmployeeNames,
    masterTasks,
    employeesList,
    assignedTasks,
    executedTasks,
    isProjectActive,
    loading,
  ]);

  // Task dropdown options in dialog:
  // - Initial / "All Employees" (admin): all active tasks from masterTasks
  // - When an employee is selected (or non-admin): only tasks related to that employee
  const dialogTaskOptions = useMemo(() => {
    const selectedEmp = [...selections.employee][0] || "";
    const targetEmpName = selectedEmp || (!isAdmin ? loggedInEmpName : "");

    if (!targetEmpName && isAdmin) {
      const allTaskSet = new Set<string>();
      for (const mt of masterTasks) {
        if (mt?.Task_Name && isProjectActive(mt)) {
          allTaskSet.add(mt.Task_Name);
        }
      }
      return Array.from(allTaskSet).sort();
    }

    return Array.from(getTaskNameSetForEmployee(targetEmpName)).sort();
  }, [
    selections.employee,
    isAdmin,
    loggedInEmpName,
    masterTasks,
    isProjectActive,
    getTaskNameSetForEmployee,
  ]);

  const options = useMemo<Record<FilterType, string[]>>(() => {
    return {
      employee: dialogEmployeeOptions,
      task: dialogTaskOptions,
      status: STATUS_OPTIONS,
    };
  }, [dialogEmployeeOptions, dialogTaskOptions]);

  // Filtered tasks based on appliedSelections
  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      const employeeMatch =
        appliedSelections.employee.size === 0 ||
        (task.employees || []).some((emp) => appliedSelections.employee.has(emp));

      const taskMatch =
        appliedSelections.task.size === 0 ||
        appliedSelections.task.has(task.task);

      const statusMatch =
        appliedSelections.status.size === 0 ||
        (task.statuses || []).some((st) => appliedSelections.status.has(st));

      return employeeMatch && taskMatch && statusMatch;
    });
  }, [tasks, appliedSelections]);

  // Table rows and columns for FilterableTable (src/Components/dataTable.tsx)
  const tableData = useMemo<TableRowData[]>(() => {
    if (loading) return [];
    return filteredTasks.map((task) => {
      const counts = getCountsForTask(task);
      return {
        project: task.project || "-",
        task: task.task,
        employee: task.employee,
        assignedStart: task.assignedStart,
        assignedEnd: task.assignedEnd,
        assignedDuration: task.assignedDuration,
        totalAssignedDates: counts.totalAssignedDates,
        totalWorkingDays: counts.totalWorkingDays,
      };
    });
  }, [loading, filteredTasks, getCountsForTask]);

  const tableColumns = useMemo<Column[]>(
    () => [
      {
        Field_Name: "project",
        ColumnHeader: "Project",
        Field_Data: "string",
        isVisible: 1,
        align: "left",
      },
      {
        Field_Name: "task",
        ColumnHeader: "Task Name",
        Field_Data: "string",
        isVisible: 1,
        align: "left",
      },
      {
        Field_Name: "employee",
        ColumnHeader: "Employee",
        Field_Data: "string",
        isVisible: 1,
        align: "left",
      },
      {
        Field_Name: "assignedStart",
        ColumnHeader: "Start Time",
        Field_Data: "string",
        isVisible: 1,
        align: "left",
        tdClass: () => "assigned-column",
      },
      {
        Field_Name: "assignedEnd",
        ColumnHeader: "End Time",
        Field_Data: "string",
        isVisible: 1,
        align: "left",
        tdClass: () => "assigned-column",
      },
      {
        Field_Name: "assignedDuration",
        ColumnHeader: "Duration",
        Field_Data: "string",
        isVisible: 1,
        align: "left",
        tdClass: () => "assigned-column",
      },
      {
        Field_Name: "totalAssignedDates",
        ColumnHeader: "Total Assigned Dates",
        Field_Data: "number",
        isVisible: 1,
        align: "center",
        tdClass: () => "total-column",
      },
      {
        Field_Name: "totalWorkingDays",
        ColumnHeader: "Total Working Days",
        Field_Data: "number",
        isVisible: 1,
        align: "center",
        tdClass: () => "total-column",
      },
    ],
    []
  );

  // Modal actions
  const openFilter = () => {
    setSelections({
      employee: new Set(appliedSelections.employee),
      task: new Set(appliedSelections.task),
      status: new Set(appliedSelections.status),
    });
    setFilterModalOpen(true);
  };

  const closeFilter = () => {
    setSelections({
      employee: new Set(appliedSelections.employee),
      task: new Set(appliedSelections.task),
      status: new Set(appliedSelections.status),
    });
    setFilterModalOpen(false);
  };

  const applyFilters = () => {
    setAppliedSelections({
      employee: new Set(selections.employee),
      task: new Set(selections.task),
      status: new Set(selections.status),
    });
    setTableResetKey((k) => k + 1);
    setFilterModalOpen(false);
  };

  const resetFilters = () => {
    const empSet = !isAdmin && loggedInEmpName ? new Set<string>([loggedInEmpName]) : new Set<string>();
    setSelections({
      employee: new Set(empSet),
      task: new Set<string>(),
      status: new Set<string>(),
    });
    setAppliedSelections({
      employee: new Set(empSet),
      task: new Set<string>(),
      status: new Set<string>(),
    });
    setTableResetKey((k) => k + 1);
    setFilterModalOpen(false);
  };

  // Applied filter chips
  const activeChips = useMemo(() => {
    const chips: { prefix: string; value: string }[] = [];

    const employeeSelected = [...appliedSelections.employee];
    if (
      employeeSelected.length > 0 &&
      (!isAdmin || employeeSelected.length !== options.employee.length)
    ) {
      employeeSelected.forEach((emp) =>
        chips.push({ prefix: "Employee:", value: emp })
      );
    }

    const taskSelected = [...appliedSelections.task];
    if (taskSelected.length > 0 && taskSelected.length !== options.task.length) {
      taskSelected.forEach((t) => chips.push({ prefix: "Task:", value: t }));
    }

    const statusSelected = [...appliedSelections.status];
    if (
      statusSelected.length > 0 &&
      statusSelected.length !== options.status.length
    ) {
      statusSelected.forEach((st) =>
        chips.push({ prefix: "Status:", value: st })
      );
    }

    return chips;
  }, [appliedSelections, options, isAdmin]);

  // Export Excel-compatible CSV (exact match to HTML exportExcel)
  const exportExcel = () => {
    if (filteredTasks.length === 0) {
      alert("No task records available to export.");
      return;
    }

    const headers = [
      "Project",
      "Task Name",
      "Employee",
      "Assigned Start Time",
      "Assigned End Time",
      "Assigned Duration",
      "Total Assigned Dates",
      "Total Working Days",
    ];

    const rows = filteredTasks.map((task) => {
      const counts = getCountsForTask(task);
      return [
        task.project || "-",
        task.task,
        task.employee,
        task.assignedStart,
        task.assignedEnd,
        task.assignedDuration,
        counts.totalAssignedDates,
        counts.totalWorkingDays,
      ];
    });

    const csvEscape = (value: unknown) =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csv = [headers, ...rows]
      .map((row) => row.map(csvEscape).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "Employee_Daily_Task_Details.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  // Multi-page PDF export (exact match to HTML exportPDF)
  const exportPDF = () => {
    if (filteredTasks.length === 0) {
      alert("No task records available to export.");
      return;
    }

    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });

    const employeeNames = [
      ...new Set(
        filteredTasks.flatMap((t) =>
          t.employees && t.employees.length > 0
            ? t.employees
            : t.employee && t.employee !== "-"
            ? [t.employee]
            : []
        )
      ),
    ];

    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("Employee Daily Task Details", 10, 13);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("Employees: " + employeeNames.join(", "), 10, 20);
    doc.text("Total Tasks: " + filteredTasks.length, 10, 26);

    const head = [
      [
        "Project",
        "Task Name",
        "Employee",
        "Assigned Start Time",
        "Assigned End Time",
        "Assigned Duration",
        "Total Assigned Dates",
        "Total Working Days",
      ],
    ];

    const body = filteredTasks.map((task) => {
      const counts = getCountsForTask(task);
      return [
        task.project || "-",
        task.task,
        task.employee,
        task.assignedStart,
        task.assignedEnd,
        task.assignedDuration,
        counts.totalAssignedDates,
        counts.totalWorkingDays,
      ];
    });

    autoTable(doc, {
      head,
      body,
      startY: 31,
      theme: "grid",
      showHead: "everyPage",
      pageBreak: "auto",
      rowPageBreak: "avoid",
      styles: {
        font: "helvetica",
        fontSize: 7,
        cellPadding: 2,
        overflow: "linebreak",
        valign: "middle",
      },
      headStyles: {
        fillColor: [229, 229, 229],
        textColor: [40, 40, 40],
        fontStyle: "bold",
        halign: "center",
      },
      columnStyles: {
        0: { cellWidth: 32 },
        1: { cellWidth: 36 },
        2: { cellWidth: 28 },
        3: { cellWidth: 22 },
        4: { cellWidth: 22 },
        5: { cellWidth: 20 },
        6: { cellWidth: 25 },
        7: { cellWidth: 25 },
      },
      margin: {
        top: 10,
        right: 8,
        bottom: 14,
        left: 8,
      },
    });

    const totalPdfPages =
      typeof (doc as any).getNumberOfPages === "function"
        ? (doc as any).getNumberOfPages()
        : (doc as any).internal?.getNumberOfPages?.() ?? 1;

    for (let page = 1; page <= totalPdfPages; page++) {
      doc.setPage(page);
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100);
      doc.text(`Page ${page} of ${totalPdfPages}`, pageWidth - 10, pageHeight - 6, {
        align: "right",
      });
    }

    doc.save("Employee_Daily_Task_Details.pdf");
  };

  return (
    <div className="mylist-wrapper">
      <style>{STYLES}</style>

      <div className="container">
        <div className="page-header">
          <h2>Employee Daily Task Details</h2>

          <div className="header-actions">
            <DashboardTopFilterBar
              dialogOpen={filterModalOpen}
              onOpenDialog={openFilter}
              onCloseDialog={closeFilter}
              onSearch={applyFilters}
              onReset={resetFilters}
            >
              <Box display="flex" flexDirection="column" gap={2} sx={{ pt: 0.5 }}>
                <FormControl size="small" fullWidth>
                  <InputLabel id="mylist-employee-filter-label">Employee Name</InputLabel>
                  <SearchableSelect
                    labelId="mylist-employee-filter-label"
                    label="Employee Name"
                    allOptionLabel="All Employees"
                    allOptionValue=""
                    searchPlaceholder="Search employees..."
                    value={[...selections.employee][0] || ""}
                    onChange={(e) => {
                      const val = String(e.target.value ?? "").trim();
                      setSelections((prev) => {
                        if (!val) {
                          return {
                            ...prev,
                            employee: new Set(),
                          };
                        }
                        const validTasks = getTaskNameSetForEmployee(val);
                        const nextTasks = new Set<string>();
                        prev.task.forEach((t) => {
                          if (validTasks.has(t)) nextTasks.add(t);
                        });
                        return {
                          ...prev,
                          employee: new Set([val]),
                          task: nextTasks,
                        };
                      });
                    }}
                    options={options.employee.map((emp) => ({ label: emp, value: emp }))}
                    sx={{ backgroundColor: "#fff" }}
                  />
                </FormControl>

                <FormControl size="small" fullWidth>
                  <InputLabel id="mylist-task-filter-label">Task Name</InputLabel>
                  <SearchableSelect
                    labelId="mylist-task-filter-label"
                    label="Task Name"
                    multiple
                    selectAllByDefault={false}
                    allOptionLabel="All Tasks"
                    searchPlaceholder="Search tasks..."
                    value={[...selections.task]}
                    onChange={(e) => {
                      const val = Array.isArray(e.target.value) ? e.target.value : [];
                      setSelections((prev) => ({
                        ...prev,
                        task: new Set(val.map(String)),
                      }));
                    }}
                    options={options.task.map((t) => ({ label: t, value: t }))}
                    sx={{ backgroundColor: "#fff" }}
                  />
                </FormControl>

                <FormControl size="small" fullWidth>
                  <InputLabel id="mylist-status-filter-label">Task Status</InputLabel>
                  <SearchableSelect
                    labelId="mylist-status-filter-label"
                    label="Task Status"
                    multiple
                    selectAllByDefault={false}
                    allOptionLabel="All Statuses"
                    searchPlaceholder="Search statuses..."
                    value={[...selections.status]}
                    onChange={(e) => {
                      const val = Array.isArray(e.target.value) ? e.target.value : [];
                      setSelections((prev) => ({
                        ...prev,
                        status: new Set(val.map(String)),
                      }));
                    }}
                    options={options.status.map((st) => ({ label: st, value: st }))}
                    sx={{ backgroundColor: "#fff" }}
                  />
                </FormControl>
              </Box>
            </DashboardTopFilterBar>

            <button type="button" className="btn btn-success" onClick={exportExcel}>
              Export Excel
            </button>

            <button type="button" className="btn btn-danger" onClick={exportPDF}>
              Export PDF
            </button>
          </div>
        </div>

        {/* TABLE */}
        <div className="table-container">
          {/* APPLIED FILTER CHIPS */}
          <div className="active-filter-section">
            <span className="filter-chip-label">Applied Filters:</span>
            <div className="active-filter-chips" id="activeFilterChips">
              {activeChips.length === 0 ? (
                <span className="filter-chip">All Tasks</span>
              ) : (
                activeChips.map((chip, idx) => (
                  <span key={`${chip.prefix}_${chip.value}_${idx}`} className="filter-chip">
                    <strong>{chip.prefix}</strong> {chip.value}
                  </span>
                ))
              )}
            </div>
          </div>

          <FilterableTable
            dataArray={tableData}
            columns={tableColumns}
            initialPageCount={10}
            rowsPerPageOptions={[10, 20, 50, 100]}
            bodyFontSizePx={16}
            headerFontSizePx={16}
            resetKey={tableResetKey}
            emptyMessage={
              loading ? "Loading..." : "No task records found for the selected filters."
            }
            paginationProps={{
              sx: {
                "& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows, & .MuiTablePagination-select": {
                  fontSize: "16px",
                },
              },
            }}
          />
        </div>
      </div>
    </div>
  );
};

export default MyList;
