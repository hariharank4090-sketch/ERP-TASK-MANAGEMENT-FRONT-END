/* eslint-disable @typescript-eslint/no-explicit-any */
import { getScheduleTickets, matchesAssignmentSchedule, scheduleTicketId } from "../../TodayPlan/scheduleTickets";
import { getTaskAssignmentKey } from "../../TodayPlan/taskAssignmentKey";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";

import {
  Box,
  Paper,
  IconButton,
  CircularProgress,
  Alert,
  Stack,
  FormControl,

  Tooltip,
  Divider,
  Chip,
  Grid,
  Typography,
  useTheme,
  useMediaQuery,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";

import TodayIcon from "@mui/icons-material/Today";
import RefreshIcon from "@mui/icons-material/Refresh";
import AssignmentIcon from "@mui/icons-material/Assignment";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";

import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import listPlugin from "@fullcalendar/list";
import dayGridPlugin from "@fullcalendar/daygrid";
import type { EventInput, DatesSetArg } from "@fullcalendar/core";

import {
  getEnrichedTodayPlan,
  getEmployeeDropdown,
  getProjectDropdown,
  getEnrichedWorkMaster,
  getWorkMaster,
  getProjectScheduleMaster,
  isScheduleCompletedForNextDate,
  clearCaches,
  clearAllCaches,
} from "../../TodayPlan/todayplan.api";
import { clearFetchCache } from "../../../Components/customFetch";
import { getDashboardCacheSnapshot, clearDashboardCaches } from "../../Dashboard/All.api";

import type { projectData } from "../../Master/Projects/Projects.variables";

import TodayTaskDialog from "../../workMaster/TodayTaskDialog";
import { useAuth } from "../../../auth/authContext";
import SearchableSelect from "../../../Components/SearchableSelect";

/* ================================================================
   DATE / TIME HELPERS
================================================================ */

const getDateOnly = (dateInput?: string | Date | null): string => {
  if (!dateInput) return "";
  if (typeof dateInput === "string") {
    const s = dateInput.trim();
    if (s.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  }
  try {
    const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    if (isNaN(date.getTime())) return "";
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, "0");
    const day = String(date.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  } catch {
    return "";
  }
};

const getCurrentDateFormatted = (): string => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const extractSentinelTime = (
  dateStr: any
): { hours: number; minutes: number; seconds: number } | null => {
  if (!dateStr || typeof dateStr !== "string") return null;
  try {
    if (
      dateStr.includes("1970-01-01") ||
      dateStr.includes("1900-01-01")
    ) {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return null;
      return {
        hours: d.getUTCHours(),
        minutes: d.getUTCMinutes(),
        seconds: d.getUTCSeconds(),
      };
    }
  } catch (e) {
    console.error("extractSentinelTime:", e);
  }
  return null;
};

const combineDateWithTime = (
  datePart: any,
  timePart: any,
  matchDisplayedTime = false,
): string | null => {
  if (!datePart || !timePart) return null;
  try {
    const dateOnly = getDateOnly(datePart);
    if (!dateOnly) return null;
    if (matchDisplayedTime) {
      const time = getTimeInSeconds(timePart);
      if (time === Number.MAX_SAFE_INTEGER) return null;
      const clock = [Math.floor(time / 3600), Math.floor(time / 60) % 60, time % 60]
        .map((part) => String(part).padStart(2, "0"))
        .join(":");
      return `${dateOnly}T${clock}`;
    }
    const t = extractSentinelTime(timePart);
    if (t) {
      const hh = String(t.hours).padStart(2, "0");
      const mm = String(t.minutes).padStart(2, "0");
      const ss = String(t.seconds).padStart(2, "0");
      return `${dateOnly}T${hh}:${mm}:${ss}`;
    }
    const clock = String(timePart).match(/(?:T|\s)?(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (clock) {
      const hh = String(clock[1]).padStart(2, "0");
      const mm = String(clock[2]).padStart(2, "0");
      const ss = String(clock[3] || "00").padStart(2, "0");
      return `${dateOnly}T${hh}:${mm}:${ss}`;
    }
    return `${dateOnly}T00:00:00`;
  } catch (e) {
    console.error("combineDateWithTime:", e);
  }
  return null;
};

const formatTime = (timeStr: any): string => {
  if (!timeStr) return "--:--";
  try {
    const t = extractSentinelTime(timeStr);
    if (t) {
      const ampm = t.hours >= 12 ? "PM" : "AM";
      const h12 = t.hours % 12 || 12;
      return `${h12}:${String(t.minutes).padStart(2, "0")} ${ampm}`;
    }

    const trimmed = String(timeStr).trim();
    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
      const [h, m] = trimmed.split(":");
      const hours = parseInt(h, 10);
      const ampm = hours >= 12 ? "PM" : "AM";
      return `${hours % 12 || 12}:${(m ?? "00").padStart(2, "0")} ${ampm}`;
    }

    let normalized = trimmed;
    if (normalized.includes(" ") && !normalized.includes("T")) {
      normalized = normalized.replace(" ", "T");
    }
    const d = new Date(normalized);
    if (!isNaN(d.getTime())) {
      return d.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    }
  } catch (e) {
    console.error("formatTime:", e);
  }
  return "--:--";
};

const getTimeInSeconds = (timeStr: any): number => {
  if (!timeStr) return Number.MAX_SAFE_INTEGER;
  try {
    const t = extractSentinelTime(timeStr);
    if (t) {
      return t.hours * 3600 + t.minutes * 60 + t.seconds;
    }

    const trimmed = String(timeStr).trim();
    const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
    if (ampmMatch) {
      let hours = parseInt(ampmMatch[1], 10);
      const minutes = parseInt(ampmMatch[2], 10);
      const seconds = parseInt(ampmMatch[3] || "0", 10);
      const period = ampmMatch[4].toUpperCase();
      if (period === "PM" && hours < 12) hours += 12;
      if (period === "AM" && hours === 12) hours = 0;
      return hours * 3600 + minutes * 60 + seconds;
    }

    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
      const [h, m, s] = trimmed.split(":");
      const hours = parseInt(h, 10);
      const minutes = parseInt(m || "0", 10);
      const seconds = parseInt(s || "0", 10);
      return hours * 3600 + minutes * 60 + seconds;
    }

    let normalized = trimmed;
    if (normalized.includes(" ") && !normalized.includes("T")) {
      normalized = normalized.replace(" ", "T");
    }
    const d = new Date(normalized);
    if (!isNaN(d.getTime())) {
      return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
    }
  } catch (e) {
    console.error("getTimeInSeconds:", e);
  }
  return Number.MAX_SAFE_INTEGER;
};

const formatDate = (dateStr: any): string => {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().split("T")[0];
};

const removeDuplicates = <
  T extends {
    Id?: string;
    Work_Id?: number;
    Sch_Id?: string | number;
    Task_Id?: string | number;
    Emp_Id?: number;
    Task_Assign_dt?: string;
    _calendarDate?: string;
    AN_No?: number;
    Work_Dt?: string;
  }
>(
  items: T[],
  type: "assigned" | "executed"
): T[] => {
  const seen = new Map<string, T>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let key = "";
    if (type === "assigned") {
      const assignDate = item._calendarDate || getDateOnly(
        item.Task_Assign_dt ||
        (item as any).Schedule_Sch_Date ||
        (item as any).Sch_Date ||
        (item as any).Schedule_Sch_Start_Date
      );
      const empId = String(item.Emp_Id ?? (item as any).emp_id ?? "").trim();
      const taskId = String(item.Task_Id ?? (item as any).task_id ?? "").trim();
      const schId = String(item.Sch_Id ?? (item as any).sch_id ?? "").trim();
      const assignmentKey = getTaskAssignmentKey(item, assignDate);
      key = assignmentKey ?? (schId && schId !== "0" && schId !== "null"
        ? `${empId}_${taskId}_${schId}_${assignDate}`
        : `${empId}_${taskId}_${assignDate}`);
      if (!assignmentKey && !empId && !taskId && !schId) {
        key = (item as any).Id || String(i);
      }
    } else {
      const workDate = getDateOnly((item as any).Work_Dt || (item as any).workDate || (item as any).Work_Date);
      const wId = (item as any).Work_Id;
      key = wId
        ? `${wId}_${workDate}`
        : `${item.Task_Id ?? ""}_${item.Sch_Id ?? ""}_${item.Emp_Id ?? ""}_${(item as any).Start_Time || ""}_${workDate}_${i}`;
    }
    if (!seen.has(key)) seen.set(key, item);
  }
  return Array.from(seen.values());
};

/* ================================================================
   WORK_DONE PARSER
================================================================ */

const parseWorkDone = (raw: string | null | undefined): string[] => {
  if (!raw) return [];
  let text = raw;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string") text = parsed;
  } catch {
    // not JSON — use raw as-is
  }
  text = text.replace(/\\n/g, "\n");
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return lines
    .map((l) => l.replace(/^[*\-–•]\s*/, "").trim())
    .filter(Boolean);
};

/* ================================================================
   INTERFACES
================================================================ */

interface Employee {
  Emp_Id: number;
  Emp_Name: string;
  [key: string]: any;
}

interface AssignedTask {
  Ticket_Id?: string | number | null;
  Ticket_Status?: string | null;
  Ticket_Subject?: string | null;

  Id: string;
  AN_No: number;
  Project_Id: string;
  Sch_Id: string;
  Task_Levl_Id: string | null;
  Task_Id: string;
  Assigned_Emp_Id: string | null;
  Emp_Id: number;
  Task_Assign_dt: string;
  _calendarDate?: string;
  Sch_Period: string | null;
  Sch_Time: string;
  EN_Time: string;
  Ord_By: string | null;
  Invovled_Stat: number;
  Schedule_Task_Sch_Timer_Based: number;
  Schedule_Sch_No?: string;
  Schedule_Sch_Date?: string;
  Sch_Date?: string;
  Schedule_Task_Type_Id?: number;
  Schedule_Sch_Plan_Id?: number;
  Schedule_Sch_Start_Date?: string;
  Schedule_Sch_End_Date?: string;
  Schedule_Task_Sch_Duaration?: string;
  Schedule_Sch_Status?: number;
  Task_Name?: string;
  Emp_Name?: string;
  Project_Name?: string;
}

interface ExecutedTask {
  Ticket_Id?: string | number | null;
  Ticket_Status?: string | null;
  Ticket_Subject?: string | null;

  Work_Id: number;
  Sch_Id: number;
  Task_Id: number;
  Emp_Id: number;
  Work_Dt: string;
  Start_Time: string | null;
  End_Time: string | null;
  Work_Status: string;
  Work_Done?: string | null;
  Task_Name?: string;
  Project_Name?: string;
  Emp_Name?: string;
  Sch_No?: string;
  Sch_Est_Start_Time?: string | null;
  Sch_Est_End_Time?: string | null;
  taskDetails?: {
    Task_Name: string;
    Project_Id: number;
    Project_Name: string;
  };
  [key: string]: any;
}

/* ================================================================
   STATUS CONFIG HELPERS
================================================================ */

const assignedStatusConfig: Record<
  number,
  { bg: string; label: string; color: string }
> = {
  0: { bg: "#ffc107", label: "New", color: "#000" },
  1: { bg: "#ffc107", label: "New", color: "#000" },
  2: { bg: "#1976d2", label: "In Progress", color: "#fff" },
  3: { bg: "#4caf50", label: "Completed", color: "#fff" },
};

const getExecutedBadge = (
  status: any
): { bg: string; label: string; color: string } => {
  const s = String(status ?? "").toLowerCase();
  if (s === "3" || s === "completed")
    return { bg: "#4caf50", label: "Completed", color: "#fff" };
  if (s === "2" || s === "pending")
    return { bg: "#ff9800", label: "Pending", color: "#fff" };
  if (s === "in progress")
    return { bg: "#1976d2", label: "In Progress", color: "#fff" };
  return { bg: "#9e9e9e", label: String(status ?? ""), color: "#fff" };
};

/* ================================================================
   ASSIGNED TASK ROW KEY HELPER
================================================================ */
const getAssignedTaskKey = (task: AssignedTask): string => {
  const schId = task.Sch_Id != null && task.Sch_Id !== "" && task.Sch_Id !== "0" && task.Sch_Id !== "null"
    ? String(task.Sch_Id).trim()
    : "";
  const d = task._calendarDate || getDateOnly(
    task.Task_Assign_dt ||
    task.Schedule_Sch_Date ||
    task.Sch_Date ||
    task.Schedule_Sch_Start_Date
  );
  return getTaskAssignmentKey(task, d) ?? (schId
    ? `${task.Emp_Id}_${task.Task_Id}_${schId}_${d}`
    : `${task.Emp_Id}_${task.Task_Id}_${d}`);
};

/* ================================================================
   MAIN PAGE
================================================================ */

const WorkDoneBox = ({ lines, isMobile, isCompactView }: { lines: string[]; islistDay?: boolean; isMobile?: boolean; isCompactView?: boolean }) => {
  const [expanded, setExpanded] = useState(false);

  const flatText = lines.join(" ");
  const isLong = lines.length > 2 || flatText.length > 60;

  return (
    <div
      onClick={(e) => {
        if (isLong) {
          e.stopPropagation();
          setExpanded(!expanded);
        }
      }}
      style={{
        fontSize: isCompactView
          ? "0.6rem"
          : (isMobile ? "0.63rem" : "0.95rem"),
        opacity: 0.9,
        marginTop: "3px",
        background: "rgba(0,0,0,0.15)",
        borderRadius: "4px",
        padding: isCompactView ? "2px 4px" : "4px 6px",
        overflow: expanded ? "visible" : "hidden",
        lineHeight: 1.4,
        cursor: isLong ? "pointer" : "inherit"
      }}
    >
      <div style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
        {expanded ? (
          lines.map((line: string, i: number) => (
            <span key={i} style={{ display: 'block' }}>{line}</span>
          ))
        ) : (
          <span>
            {isLong ? flatText.substring(0, 55).trim() + "..." : flatText}
          </span>
        )}
        {isLong && !expanded && (
          <span style={{ color: "#0056b3", fontWeight: 700, marginLeft: "4px" }}>
            Read more
          </span>
        )}
        {isLong && expanded && (
          <span style={{ color: "#0056b3", fontWeight: 700, marginTop: "4px", display: "inline-block" }}>
            Show less
          </span>
        )}
      </div>
    </div>
  );
};

const EMPTY_ARR: any[] = [];

interface TodayTaskCompanyCache {
  employees: Employee[];
  projectsList: projectData[];
  projectSchedules: any[];
  assignedByRange: Map<string, AssignedTask[]>;
  executedByRange: Map<string, ExecutedTask[]>;
  workStatusByRange: Map<string, { hasWorkKeys: Set<string>; dbRunningKeys: Set<string> }>;
}

const todayTaskCache = new Map<string, TodayTaskCompanyCache>();

const getOrCreateCompanyCache = (cacheKey: string): TodayTaskCompanyCache => {
  let entry = todayTaskCache.get(cacheKey);
  if (!entry) {
    entry = {
      employees: [],
      projectsList: [],
      projectSchedules: [],
      assignedByRange: new Map(),
      executedByRange: new Map(),
      workStatusByRange: new Map(),
    };
    todayTaskCache.set(cacheKey, entry);
  }
  return entry;
};

const normalizeArrayRes = <T = any>(res: any): T[] => {
  if (Array.isArray(res)) return res as T[];
  if (res?.data?.items && Array.isArray(res.data.items)) return res.data.items as T[];
  if (res?.data?.data && Array.isArray(res.data.data)) return res.data.data as T[];
  if (res?.data && Array.isArray(res.data)) return res.data as T[];
  if (res?.items && Array.isArray(res.items)) return res.items as T[];
  return [];
};

const loadAssignedCalendarDays = async (
  start: string,
  end: string,
  companyId: number | null | undefined,
): Promise<AssignedTask[]> => {
  if (start === end) {
    const response = await getEnrichedTodayPlan({
      from_Task_Assign_dt: start,
      to_Task_Assign_dt: end,
    }, companyId);
    return normalizeArrayRes<AssignedTask>(response);
  }

  const days: string[] = [];
  const date = new Date(`${start}T00:00:00Z`);
  for (let day = getDateOnly(date); day && day <= end; day = getDateOnly(date)) {
    days.push(day);
    date.setUTCDate(date.getUTCDate() + 1);
  }

  const tasks: AssignedTask[] = [];
  // Use the same single-day query as List view so recurring schedules appear on each returned day.
  for (let offset = 0; offset < days.length; offset += 7) {
    const batch = await Promise.all(days.slice(offset, offset + 7).map(async (day) => {
      const response = await getEnrichedTodayPlan({
        from_Task_Assign_dt: day,
        to_Task_Assign_dt: day,
      }, companyId);
      return normalizeArrayRes<AssignedTask>(response).map((task) => ({
        ...task,
        _calendarDate: day,
      }));
    }));
    tasks.push(...batch.flat());
  }
  return tasks;
};

const computeWorkStatusesFast = (
  tasks: AssignedTask[],
  workList: any[]
): { hasWorkKeys: Set<string>; dbRunningKeys: Set<string> } => {
  const hasWorkKeysSet = new Set<string>();
  const dbRunningKeysSet = new Set<string>();
  if (!tasks || tasks.length === 0 || !workList || workList.length === 0) {
    return { hasWorkKeys: hasWorkKeysSet, dbRunningKeys: dbRunningKeysSet };
  }

  const bySchEmpDate = new Map<string, any[]>();
  const byTaskEmpDate = new Map<string, any[]>();
  for (const work of workList) {
    const workDate = work.Work_Dt ? getDateOnly(work.Work_Dt) : "";
    if (!workDate) continue;
    const empStr = String(work.Emp_Id);
    if (work.Sch_Id) {
      const k = `${String(work.Sch_Id)}_${empStr}_${workDate}`;
      let list = bySchEmpDate.get(k);
      if (!list) {
        list = [];
        bySchEmpDate.set(k, list);
      }
      list.push(work);
    }
    const tk = `${String(work.Task_Id)}_${empStr}_${workDate}`;
    let tList = byTaskEmpDate.get(tk);
    if (!tList) {
      tList = [];
      byTaskEmpDate.set(tk, tList);
    }
    tList.push(work);
  }

  for (const plan of tasks) {
    const planRowKey = getAssignedTaskKey(plan);
    const planDate = plan._calendarDate || getDateOnly(
      plan.Task_Assign_dt ||
      plan.Schedule_Sch_Date ||
      plan.Sch_Date ||
      plan.Schedule_Sch_Start_Date
    );
    if (!planDate) continue;
    const empStr = String(plan.Emp_Id);
    const schMatches = plan.Sch_Id
      ? bySchEmpDate.get(`${String(plan.Sch_Id)}_${empStr}_${planDate}`)
      : undefined;
    const taskMatches = byTaskEmpDate.get(`${String(plan.Task_Id)}_${empStr}_${planDate}`);
    const matched = scheduleTicketId(plan) && Number(plan.Sch_Id) > 0
      ? schMatches
      : schMatches && taskMatches
        ? [...new Set([...schMatches, ...taskMatches])]
        : schMatches || taskMatches;
    if (!matched) continue;

    for (const work of matched) {
      if (!matchesAssignmentSchedule(plan, work)) continue;
      const isCompleted = work.Work_Status === "Completed" || String(work.Work_Status) === "3";
      const isInProgress =
        work.Work_Status === "In Progress" ||
        String(work.Work_Status) === "2" ||
        (work.Start_Time && !work.End_Time);

      if (isCompleted || work.Tot_Minutes > 0 || work.End_Time) {
        hasWorkKeysSet.add(planRowKey);
      } else if (isInProgress || work.Start_Time) {
        dbRunningKeysSet.add(planRowKey);
      }
    }
  }

  return { hasWorkKeys: hasWorkKeysSet, dbRunningKeys: dbRunningKeysSet };
};

interface InitialTodayTaskHydration {
  employees: Employee[];
  projectsList: projectData[];
  projectSchedules: any[];
  scopedAssigned: AssignedTask[];
  scopedExecuted: ExecutedTask[];
  hasWorkKeys: Set<string>;
  dbRunningKeys: Set<string>;
  hasFullData: boolean;
}

const getSnapshotRangeData = (
  aStart: string,
  aEnd: string,
  eStart: string,
  eEnd: string
): {
  scopedA: AssignedTask[];
  scopedE: ExecutedTask[];
  hasWorkKeys: Set<string>;
  dbRunningKeys: Set<string>;
} | null => {
  const snap = getDashboardCacheSnapshot();
  if (
    snap.employees.length === 0 ||
    snap.projects.length === 0 ||
    snap.projectEmpSchedules.length === 0 ||
    snap.workData.length === 0
  ) {
    return null;
  }

  const empList = snap.employees as Employee[];
  const allowedEmpIds = new Set<number>(empList.map((e) => Number(e.Emp_Id)));
  const empMap = new Map(empList.map((e) => [String(e.Emp_Id), e.Emp_Name]));
  const projMap = new Map(snap.projects.map((p: any) => [String(p.Project_Id), p.Project_Name]));

  const aEndMax = getInclusiveEndDate(aStart, aEnd || aStart);
  const eEndMax = getInclusiveEndDate(eStart, eEnd || eStart);

  const rangeAssignedRaw: AssignedTask[] = [];
  for (const item of snap.projectEmpSchedules) {
    const d = getDateOnly(
      item.Task_Assign_dt ||
      item.Schedule_Sch_Date ||
      item.Sch_Date ||
      item.Schedule_Sch_Start_Date
    );
    if (
      d &&
      d >= aStart &&
      d <= aEndMax &&
      (allowedEmpIds.size === 0 || allowedEmpIds.has(Number(item.Emp_Id)))
    ) {
      rangeAssignedRaw.push({
        ...item,
        Emp_Name: item.Emp_Name || empMap.get(String(item.Emp_Id)) || `Employee ${item.Emp_Id}`,
        Project_Name: item.Project_Name || projMap.get(String(item.Project_Id || "")) || `Project ${item.Project_Id || ""}`,
      });
    }
  }
  const scopedA = removeDuplicates(rangeAssignedRaw, "assigned");

  const rangeWorkRaw: ExecutedTask[] = [];
  const statusWorkRaw: ExecutedTask[] = [];
  for (const w of snap.workData as any[]) {
    const d = getDateOnly(w.Work_Dt);
    if (!d || (allowedEmpIds.size > 0 && !allowedEmpIds.has(Number(w.Emp_Id)))) continue;
    const normalized = {
      ...w,
      Task_Name: w.Ticket_Subject || w.Task_Name || w.taskDetails?.Task_Name || `Task ${w.Task_Id}`,
    };
    if (d >= eStart && d <= eEndMax) rangeWorkRaw.push(normalized);
    if (d >= aStart && d <= aEndMax) statusWorkRaw.push(normalized);
  }
  const scopedE = removeDuplicates(rangeWorkRaw, "executed");
  const statuses = computeWorkStatusesFast(scopedA, statusWorkRaw);

  return {
    scopedA,
    scopedE,
    hasWorkKeys: statuses.hasWorkKeys,
    dbRunningKeys: statuses.dbRunningKeys,
  };
};

const getInitialTodayTaskState = (
  token: string | null | undefined,
  companyId: number | null | undefined,
  todayStr: string
): InitialTodayTaskHydration | null => {
  if (!token) return null;
  const cacheKey = `${token}::${companyId ?? "default"}`;
  const rangeKey = `${todayStr}..${todayStr}`;
  const cached = todayTaskCache.get(cacheKey);
  if (cached) {
    const cachedAssigned = cached.assignedByRange.get(rangeKey);
    const cachedExecuted = cached.executedByRange.get(rangeKey);
    const cachedStatuses = cached.workStatusByRange.get(rangeKey);
    if (cachedAssigned && cachedExecuted) {
      return {
        employees: cached.employees,
        projectsList: cached.projectsList,
        projectSchedules: cached.projectSchedules,
        scopedAssigned: cachedAssigned,
        scopedExecuted: cachedExecuted,
        hasWorkKeys: cachedStatuses?.hasWorkKeys ?? new Set(),
        dbRunningKeys: cachedStatuses?.dbRunningKeys ?? new Set(),
        hasFullData: true,
      };
    }
    if (cached.employees.length > 0 || cached.projectsList.length > 0 || cached.projectSchedules.length > 0) {
      return {
        employees: cached.employees,
        projectsList: cached.projectsList,
        projectSchedules: cached.projectSchedules,
        scopedAssigned: [],
        scopedExecuted: [],
        hasWorkKeys: new Set(),
        dbRunningKeys: new Set(),
        hasFullData: false,
      };
    }
  }

  const snap = getDashboardCacheSnapshot();
  const rangeSnap =
    snap.projectSchedules.length > 0
      ? getSnapshotRangeData(todayStr, todayStr, todayStr, todayStr)
      : null;
  if (rangeSnap) {
    return {
      employees: snap.employees as Employee[],
      projectsList: snap.projects as unknown as projectData[],
      projectSchedules: snap.projectSchedules,
      scopedAssigned: rangeSnap.scopedA,
      scopedExecuted: rangeSnap.scopedE,
      hasWorkKeys: rangeSnap.hasWorkKeys,
      dbRunningKeys: rangeSnap.dbRunningKeys,
      hasFullData: true,
    };
  }

  if (snap.employees.length > 0 || snap.projects.length > 0 || snap.projectSchedules.length > 0) {
    return {
      employees: snap.employees as Employee[],
      projectsList: snap.projects as unknown as projectData[],
      projectSchedules: snap.projectSchedules,
      scopedAssigned: [],
      scopedExecuted: [],
      hasWorkKeys: new Set(),
      dbRunningKeys: new Set(),
      hasFullData: false,
    };
  }

  return null;
};

// Helper to get inclusive end date string for FullCalendar exclusive endStr (e.g. Day view has endStr = next day)
const getInclusiveEndDate = (start: string, end: string): string => {
  if (!end || end <= start) return start;
  // Calendar bounds are date-only strings. Subtract a calendar day without
  // shifting local midnight across a date boundary when formatting in UTC.
  const inclusiveEnd = new Date(`${end}T00:00:00Z`);
  inclusiveEnd.setUTCDate(inclusiveEnd.getUTCDate() - 1);
  return getDateOnly(inclusiveEnd);
};

const CreditListPage = () => {
  const { user, token, currentCompany, isSwitchingCompany } = useAuth();
  const effectiveCompanyId = currentCompany?.companyId ?? user?.Company_Id ?? null;
  const isAdmin =
    [0, 1].includes(Number(currentCompany?.UserTypeId ?? user?.UserTypeId ?? user?.userType ?? NaN));

  const initialTodayStr = useMemo(() => getCurrentDateFormatted(), []);
  const initialHydration = useMemo(
    () => getInitialTodayTaskState(token, effectiveCompanyId, initialTodayStr),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [loading, setLoading] = useState(!(initialHydration?.hasFullData));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [, setAllAssigned] = useState<AssignedTask[]>(() => initialHydration?.scopedAssigned ?? []);
  const [, setAllExecuted] = useState<ExecutedTask[]>(() => initialHydration?.scopedExecuted ?? []);

  const [scopedAssigned, setScopedAssigned] = useState<AssignedTask[]>(() => initialHydration?.scopedAssigned ?? []);
  const [scopedExecuted, setScopedExecuted] = useState<ExecutedTask[]>(() => initialHydration?.scopedExecuted ?? []);

  const [hasWorkKeys, setHasWorkKeys] = useState<Set<string>>(() => initialHydration?.hasWorkKeys ?? new Set());
  const [dbRunningKeys, setDbRunningKeys] = useState<Set<string>>(() => initialHydration?.dbRunningKeys ?? new Set());

  const [employees, setEmployees] = useState<Employee[]>(() => initialHydration?.employees ?? []);
  const [projectsList, setProjectsList] = useState<projectData[]>(() => initialHydration?.projectsList ?? []);
  const [projectSchedules, setProjectSchedules] = useState<any[]>(() => initialHydration?.projectSchedules ?? []);
  const [selectedEmployee, setSelectedEmployee] = useState<string>("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<any>(null);
  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);

  // ✅ timerRunningKeys drives event color change in-place — NO FullCalendar remount
  const [timerRunningKeys, setTimerRunningKeys] = useState<Set<string>>(new Set());

  // ✅ Track the date range currently visible in each calendar so the chip
  //    count always reflects what is actually shown on screen, including when
  //    the user navigates to a different date with prev/next.
  const [assignedViewStart, setAssignedViewStart] = useState<string>(initialTodayStr);
  const [assignedDayGrid, setAssignedDayGrid] = useState(false);
  const [assignedViewEnd, setAssignedViewEnd] = useState<string>(initialTodayStr);
  const [executedViewStart, setExecutedViewStart] = useState<string>(initialTodayStr);
  const [executedDayGrid, setExecutedDayGrid] = useState(false);
  const [executedViewEnd, setExecutedViewEnd] = useState<string>(initialTodayStr);

  const viewDatesRef = useRef({
    aStart: initialTodayStr,
    aEnd: initialTodayStr,
    eStart: initialTodayStr,
    eEnd: initialTodayStr,
  });
  viewDatesRef.current = {
    aStart: assignedViewStart,
    aEnd: assignedViewEnd,
    eStart: executedViewStart,
    eEnd: executedViewEnd,
  };

  const [mobileTab, setMobileTab] = useState<"assigned" | "executed">("assigned");
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  const lastFetchedCompanyId = useRef<number | null | undefined>(undefined);
  const isMounted = useRef(true);
  const requestVersionRef = useRef(0);
  const initialMountHydratedRef = useRef(Boolean(initialHydration?.hasFullData));

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const computeWorkStatusesFromList = useCallback(
    (tasks: AssignedTask[], workList: any[]) => computeWorkStatusesFast(tasks, workList),
    []
  );

  const loadData = useCallback(
    async (
      isRefresh = false,
      companyId?: number | null,
      options?: {
        forceMasterRefresh?: boolean;
        aStart?: string;
        aEnd?: string;
        eStart?: string;
        eEnd?: string;
        silent?: boolean;
      }
    ) => {
      if (!token) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const cid = companyId !== undefined ? companyId : effectiveCompanyId;
      const version = ++requestVersionRef.current;

      try {
        if (isRefresh) {
          clearFetchCache();
          clearAllCaches();
          clearDashboardCaches();
          todayTaskCache.clear();
        } else {
          clearCaches(cid);
        }
        if (!options?.silent) {
          if (isRefresh) setRefreshing(true);
          else if (scopedAssigned.length === 0 && scopedExecuted.length === 0) setLoading(true);
        }
        if (isMounted.current) setError(null);

        const todayStr = getCurrentDateFormatted();
        const rawAStart = options?.aStart || viewDatesRef.current.aStart || todayStr;
        const rawAEnd = options?.aEnd || viewDatesRef.current.aEnd || rawAStart;
        const rawEStart = options?.eStart || viewDatesRef.current.eStart || todayStr;
        const rawEEnd = options?.eEnd || viewDatesRef.current.eEnd || rawEStart;

        // Convert exclusive FullCalendar boundaries to inclusive dates for backend APIs
        const aStart = rawAStart;
        const aEnd = getInclusiveEndDate(rawAStart, rawAEnd);
        const eStart = rawEStart;
        const eEnd = getInclusiveEndDate(rawEStart, rawEEnd);

        const cacheKey = `${token}::${cid ?? "default"}`;
        const companyCache = getOrCreateCompanyCache(cacheKey);
        const forceMaster = Boolean(options?.forceMasterRefresh);

        const empPromise = getEmployeeDropdown(cid ?? undefined, undefined, undefined, forceMaster).then((res) => {
          if (isMounted.current && requestVersionRef.current === version) {
            const list = normalizeArrayRes<Employee>(res);
            if (list.length > 0) setEmployees(list);
          }
          return res;
        });

        const projPromise = getProjectDropdown(cid ?? undefined, undefined, undefined, forceMaster)
          .then((res) => {
            if (isMounted.current && requestVersionRef.current === version && Array.isArray(res) && res.length > 0) {
              setProjectsList(res as unknown as projectData[]);
            }
            return res;
          })
          .catch(() => []);

        const schedulePromise =
          !forceMaster && companyCache.projectSchedules.length > 0
            ? Promise.resolve(companyCache.projectSchedules)
            : getProjectScheduleMaster()
              .then((res) => {
                const list = normalizeArrayRes(res);
                if (isMounted.current && requestVersionRef.current === version && list.length > 0) {
                  setProjectSchedules(list);
                }
                return list;
              })
              .catch(() => []);

        const needExtraWorkStatusFetch = !(aStart >= eStart && aEnd <= eEnd);
        const assignedWorkStatusPromise = needExtraWorkStatusFetch
          ? getWorkMaster({ fromDate: aStart, toDate: aEnd }).catch(() => ({
            success: false,
            message: "",
            data: [],
          }))
          : Promise.resolve(null);

        const [empRes, todayItems, workRes, projectsRes, schedulesRes, extraWorkRes] = await Promise.all([
          empPromise,
          loadAssignedCalendarDays(aStart, aEnd, cid),
          getEnrichedWorkMaster({ fromDate: eStart, toDate: eEnd }, cid),
          projPromise,
          schedulePromise,
          assignedWorkStatusPromise,
        ]);

        if (!isMounted.current || requestVersionRef.current !== version) return;

        const projectsArr = Array.isArray(projectsRes) ? (projectsRes as unknown as projectData[]) : [];
        const schedulesArr = normalizeArrayRes(schedulesRes);
        const empList = normalizeArrayRes<Employee>(empRes);

        setProjectsList(projectsArr);
        setProjectSchedules(schedulesArr);
        setEmployees(empList);

        const allowedEmpIds = new Set<number>(empList.map((e) => Number(e.Emp_Id)));

        const scopedToday =
          allowedEmpIds.size > 0
            ? todayItems.filter((t) => allowedEmpIds.has(Number(t.Emp_Id)))
            : todayItems;

        const workItems = normalizeArrayRes<ExecutedTask>(workRes);
        const scopedWork =
          allowedEmpIds.size > 0
            ? workItems.filter((t) => allowedEmpIds.has(Number(t.Emp_Id)))
            : workItems;
        const normalizedWork = scopedWork.map((task: ExecutedTask) => {
          const resolvedName =
            task.Ticket_Subject || task.Task_Name || task.taskDetails?.Task_Name || `Task ${task.Task_Id}`;
          return task.Task_Name === resolvedName ? task : { ...task, Task_Name: resolvedName };
        });
        const { assigned, executed: processedWork } = await getScheduleTickets(
          scopedToday, normalizedWork, schedulesArr, cid
        );
        if (!isMounted.current || requestVersionRef.current !== version) return;
        const scopedA = removeDuplicates(assigned, "assigned");
        const scopedE = removeDuplicates(processedWork, "executed");

        const statusWorkSource = extraWorkRes && (extraWorkRes as any).success
          ? normalizeArrayRes((extraWorkRes as any).data)
          : processedWork;
        const computedStatuses = computeWorkStatusesFromList(scopedA, statusWorkSource);

        companyCache.employees = empList;
        companyCache.projectsList = projectsArr;
        companyCache.projectSchedules = schedulesArr;
        companyCache.assignedByRange.set(`${aStart}..${aEnd}`, scopedA);
        companyCache.executedByRange.set(`${eStart}..${eEnd}`, scopedE);
        companyCache.workStatusByRange.set(`${aStart}..${aEnd}`, computedStatuses);
        // Also map raw boundaries so lookup by FullCalendar view boundaries hits cache
        if (rawAEnd !== aEnd) {
          companyCache.assignedByRange.set(`${rawAStart}..${rawAEnd}`, scopedA);
          companyCache.workStatusByRange.set(`${rawAStart}..${rawAEnd}`, computedStatuses);
        }
        if (rawEEnd !== eEnd) {
          companyCache.executedByRange.set(`${rawEStart}..${rawEEnd}`, scopedE);
        }

        if (isMounted.current && requestVersionRef.current === version) {
          setHasWorkKeys(computedStatuses.hasWorkKeys);
          setDbRunningKeys(computedStatuses.dbRunningKeys);
          setAllAssigned(scopedA);
          setScopedAssigned(scopedA);
          setAllExecuted(scopedE);
          setScopedExecuted(scopedE);
        }
      } catch (e) {
        console.error("Error loading calendar data:", e);
        if (isMounted.current && requestVersionRef.current === version) {
          setError("Failed loading tasks");
        }
      } finally {
        if (isMounted.current && requestVersionRef.current === version) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, effectiveCompanyId, computeWorkStatusesFromList]
  );

  const lastFetchedDates = useRef({
    aStart: "",
    aEnd: "",
    eStart: "",
    eEnd: "",
  });
  const assignedFirstDatesSetRef = useRef(true);
  const executedFirstDatesSetRef = useRef(true);

  // Re-fetch when calendar dates change (prev/next/view switch)
  useEffect(() => {
    if (!assignedViewStart && !executedViewStart) return;

    const d = lastFetchedDates.current;
    if (
      d.aStart === assignedViewStart &&
      d.aEnd === assignedViewEnd &&
      d.eStart === executedViewStart &&
      d.eEnd === executedViewEnd
    ) {
      return;
    }

    if (!token) return;

    lastFetchedDates.current = {
      aStart: assignedViewStart,
      aEnd: assignedViewEnd,
      eStart: executedViewStart,
      eEnd: executedViewEnd,
    };

    const cacheKey = `${token}::${effectiveCompanyId ?? "default"}`;
    const companyCache = todayTaskCache.get(cacheKey);
    const aKey = `${assignedViewStart}..${assignedViewEnd}`;
    const eKey = `${executedViewStart}..${executedViewEnd}`;
    const cachedA = companyCache?.assignedByRange.get(aKey);
    const cachedE = companyCache?.executedByRange.get(eKey);
    const cachedStatuses = companyCache?.workStatusByRange.get(aKey);

    if (cachedA && cachedE) {
      setScopedAssigned(cachedA);
      setScopedExecuted(cachedE);
      if (cachedStatuses) {
        setHasWorkKeys(cachedStatuses.hasWorkKeys);
        setDbRunningKeys(cachedStatuses.dbRunningKeys);
      }
      loadData(true, effectiveCompanyId, {
        aStart: assignedViewStart,
        aEnd: assignedViewEnd,
        eStart: executedViewStart,
        eEnd: executedViewEnd,
        silent: true,
      });
    } else {
      const snapSlice = getSnapshotRangeData(
        assignedViewStart,
        assignedViewEnd,
        executedViewStart,
        executedViewEnd
      );
      if (snapSlice) {
        setScopedAssigned(snapSlice.scopedA);
        setScopedExecuted(snapSlice.scopedE);
        setHasWorkKeys(snapSlice.hasWorkKeys);
        setDbRunningKeys(snapSlice.dbRunningKeys);
        loadData(true, effectiveCompanyId, {
          aStart: assignedViewStart,
          aEnd: assignedViewEnd,
          eStart: executedViewStart,
          eEnd: executedViewEnd,
          silent: true,
        });
      } else {
        loadData(true, effectiveCompanyId, {
          aStart: assignedViewStart,
          aEnd: assignedViewEnd,
          eStart: executedViewStart,
          eEnd: executedViewEnd,
        });
      }
    }
  }, [assignedViewStart, assignedViewEnd, executedViewStart, executedViewEnd, loadData, effectiveCompanyId, token]);

  // Re-fetch when company changes
  useEffect(() => {
    if (isSwitchingCompany) return;

    if (lastFetchedCompanyId.current === effectiveCompanyId) return;
    lastFetchedCompanyId.current = effectiveCompanyId;

    if (!token) {
      setLoading(false);
      return;
    }

    setSelectedEmployee("");
    setError(null);
    assignedFirstDatesSetRef.current = true;
    executedFirstDatesSetRef.current = true;

    if (initialMountHydratedRef.current) {
      initialMountHydratedRef.current = false;
      loadData(false, effectiveCompanyId);
      return;
    }

    const todayStr = getCurrentDateFormatted();
    const hydrated = getInitialTodayTaskState(token, effectiveCompanyId, todayStr);
    if (hydrated) {
      setEmployees(hydrated.employees);
      setProjectsList(hydrated.projectsList);
      setProjectSchedules(hydrated.projectSchedules);
      if (hydrated.hasFullData) {
        setAllAssigned(hydrated.scopedAssigned);
        setScopedAssigned(hydrated.scopedAssigned);
        setAllExecuted(hydrated.scopedExecuted);
        setScopedExecuted(hydrated.scopedExecuted);
        setHasWorkKeys(hydrated.hasWorkKeys);
        setDbRunningKeys(hydrated.dbRunningKeys);
        setLoading(false);
        loadData(true, effectiveCompanyId, { silent: true });
        return;
      }
    }

    setAllAssigned([]);
    setAllExecuted([]);
    setScopedAssigned([]);
    setScopedExecuted([]);
    setHasWorkKeys(new Set());
    setDbRunningKeys(new Set());
    setLoading(true);

    loadData(false, effectiveCompanyId);
  }, [effectiveCompanyId, token, isSwitchingCompany, loadData]);

  // ✅ Listen for work-created events to auto-reload data
  useEffect(() => {
    const handleWorkCreated = () => {
      clearFetchCache();
      clearAllCaches();
      clearDashboardCaches();
      todayTaskCache.clear();
      loadData(true, effectiveCompanyId, { forceMasterRefresh: true });
    };
    window.addEventListener("work-created", handleWorkCreated);
    return () => {
      window.removeEventListener("work-created", handleWorkCreated);
    };
  }, [effectiveCompanyId, loadData]);

  // ✅ Listen for timer events from other tabs/components (same as list view)
  useEffect(() => {
    const handleTimerStart = (event: any) => {
      const { rowKey } = event.detail || {};
      if (rowKey) {
        setTimerRunningKeys((prev) => new Set(prev).add(rowKey));
      }
    };

    const handleTimerStop = (event: any) => {
      const { rowKey } = event.detail || {};
      if (rowKey) {
        setTimerRunningKeys((prev) => {
          const next = new Set(prev);
          next.delete(rowKey);
          return next;
        });
      }
    };

    window.addEventListener("timer-start", handleTimerStart);
    window.addEventListener("timer-stop", handleTimerStop);

    return () => {
      window.removeEventListener("timer-start", handleTimerStart);
      window.removeEventListener("timer-stop", handleTimerStop);
    };
  }, []);

  const projectLookup = useMemo(() => {
    const byId = new Map<number, projectData>();
    const byName = new Map<string, projectData>();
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

  /** Helper to check if project associated with task is active (O(1) Map lookup) */
  const isProjectActive = useCallback((item: any) => {
    if (projectsList.length === 0) return true;
    const projId = item?.Project_Id
      ?? item?.project_id
      ?? item?.Project_ID
      ?? item?.Sch_Project_Id
      ?? item?.sch_project_id
      ?? item?.taskDetails?.Project_Id
      ?? item?.projectDetails?.Project_Id;
    if (projId != null && projId !== 0 && projId !== "" && projId !== "0") {
      const proj = projectLookup.byId.get(Number(projId));
      if (proj) {
        const projStatus = proj.Project_Status !== undefined ? proj.Project_Status : proj.IsActive;
        if (projStatus !== undefined && projStatus !== null) {
          return Number(projStatus) === 1;
        }
      }
    }
    const projName = item?.Project_Name
      ?? item?.project_name
      ?? item?.Project_NAME
      ?? item?.Sch_Project_Name
      ?? item?.sch_project_name
      ?? item?.taskDetails?.Project_Name
      ?? item?.projectDetails?.Project_Name;
    if (projName) {
      const cleanName = String(projName).trim().toLowerCase();
      const proj = projectLookup.byName.get(cleanName);
      if (proj) {
        const projStatus = proj.Project_Status !== undefined ? proj.Project_Status : proj.IsActive;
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
  }, [projectsList.length, projectLookup]);

  const scheduleBySchId = useMemo(() => {
    const map = new Map<string, any>();
    for (const s of projectSchedules || EMPTY_ARR) {
      const id = String(s?.schId ?? s?.Sch_Id ?? s?.id ?? "").trim();
      if (id && !map.has(id)) {
        map.set(id, s);
      }
    }
    return map;
  }, [projectSchedules]);

  const ownEmployeeId = useMemo(() => {
    if (!user) return 0;
    const userIds = [currentCompany?.Local_User_ID ?? user.Local_User_ID, user.Global_User_ID]
      .map(Number)
      .filter((id) => id > 0);
    const matches = employees.filter((employee) => userIds.includes(Number(employee.User_Mgt_Id)));
    return Number((user as any).Emp_Id ?? (user as any).empId ??
      (matches.length === 1 ? matches[0].Emp_Id : 0));
  }, [currentCompany, employees, user]);
  const employeeFilter = isAdmin ? (selectedEmployee ? Number(selectedEmployee) : null) : ownEmployeeId;

  const getAssignedCalendarDate = useCallback((task: AssignedTask) => {
    if (assignedViewStart && (!assignedViewEnd ||
      getInclusiveEndDate(assignedViewStart, assignedViewEnd) === assignedViewStart)) {
      return assignedViewStart;
    }

    return task._calendarDate || getDateOnly(
      task.Task_Assign_dt ||
      task.Schedule_Sch_Date ||
      task.Sch_Date ||
      task.Schedule_Sch_Start_Date
    ) || assignedViewStart;
  }, [assignedViewStart, assignedViewEnd]);

  const filteredAssigned = useMemo(() => {
    const result: AssignedTask[] = [];
    const seenTaskKeys = new Set<string>();

    for (const plan of scopedAssigned) {
      if (employeeFilter !== null && (!employeeFilter || Number(plan.Emp_Id) !== employeeFilter)) continue;
      if (!isProjectActive(plan)) continue;

      if (
        isScheduleCompletedForNextDate(
          plan,
          projectSchedules,
          getAssignedCalendarDate(plan),
          scopedExecuted
        )
      ) {
        continue;
      }

      const dedupeKey = getAssignedTaskKey(plan);
      if (seenTaskKeys.has(dedupeKey)) continue;
      seenTaskKeys.add(dedupeKey);

      result.push(plan);
    }

    result.sort((a, b) => {
      const aStart = a.Sch_Time || (a as any).Sch_Est_Start_Time || (a as any).Schedule_Sch_Est_Start_Time;
      const bStart = b.Sch_Time || (b as any).Sch_Est_Start_Time || (b as any).Schedule_Sch_Est_Start_Time;
      const startDiff = getTimeInSeconds(aStart) - getTimeInSeconds(bStart);
      if (startDiff !== 0) return startDiff;
      const aEnd = a.EN_Time || (a as any).Sch_Est_End_Time || (a as any).Schedule_Sch_Est_End_Time;
      const bEnd = b.EN_Time || (b as any).Sch_Est_End_Time || (b as any).Schedule_Sch_Est_End_Time;
      return getTimeInSeconds(aEnd) - getTimeInSeconds(bEnd);
    });
    return result;
  }, [scopedAssigned, employeeFilter, isProjectActive, projectSchedules, getAssignedCalendarDate, scopedExecuted]);

  const filteredExecuted = useMemo(
    () =>
      employeeFilter !== null
        ? scopedExecuted.filter((t) => employeeFilter > 0 && Number(t.Emp_Id) === employeeFilter)
        : scopedExecuted,
    [scopedExecuted, employeeFilter]
  );

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setSelectedPlan(null);
    setSelectedRowKey(null);
  };

  // ✅ SAME method as list view: update timerRunningKeys state AND dispatch window event
  const handleTimerStart = () => {
    if (!selectedRowKey) return;
    setTimerRunningKeys((prev) => new Set(prev).add(selectedRowKey));
    window.dispatchEvent(new CustomEvent("timer-start", { detail: { rowKey: selectedRowKey } }));
  };

  // ✅ SAME method as list view: update timerRunningKeys state AND dispatch window event
  const handleTimerStop = () => {
    if (!selectedRowKey) return;
    setTimerRunningKeys((prev) => {
      const next = new Set(prev);
      next.delete(selectedRowKey);
      return next;
    });
    window.dispatchEvent(new CustomEvent("timer-stop", { detail: { rowKey: selectedRowKey } }));
  };

  // ✅ assignedEvents recomputes when timerRunningKeys or hasWorkKeys changes
  //    — NO key-based remount of FullCalendar needed
  const assignedEvents: EventInput[] = useMemo(
    () => {
      // Step 1: Map all candidates with their event details and statuses
      const candidates: Array<{
        event: EventInput;
        taskDate: string;
        taskIdentifier: string;
        empId: string;
        displayStartTime: string;
        displayEndTime: string;
        isCompleted: boolean;
        hasWork: boolean;
        isRunning: boolean;
        schStatus: number;
        hasSchId: boolean;
        index: number;
      }> = [];

      for (let index = 0; index < filteredAssigned.length; index++) {
        const task = filteredAssigned[index];
        const rawSchId = String(task.Sch_Id ?? (task as any).sch_id ?? "").trim();
        const schId = ["0", "null", "undefined"].includes(rawSchId) ? "" : rawSchId;
        const schedule = schId ? scheduleBySchId.get(schId) : null;
        const masterSch = matchesAssignmentSchedule(task, schedule) ? schedule : null;

        const startTimeRaw =
          task.Sch_Time ||
          (task as any).Sch_Est_Start_Time ||
          (task as any).Schedule_Sch_Est_Start_Time ||
          masterSch?.schEstStartTime ||
          masterSch?.Sch_Est_Start_Time ||
          null;

        const endTimeRaw =
          task.EN_Time ||
          (task as any).Sch_Est_End_Time ||
          (task as any).Schedule_Sch_Est_End_Time ||
          masterSch?.schEstEndTime ||
          masterSch?.Sch_Est_End_Time ||
          null;

        const taskDate = getAssignedCalendarDate(task);

        const key = getAssignedTaskKey(task);

        const start = combineDateWithTime(taskDate, startTimeRaw, assignedDayGrid);
        const end = combineDateWithTime(taskDate, endTimeRaw, assignedDayGrid);

        const displayStartTime = formatTime(startTimeRaw);
        const displayEndTime = formatTime(endTimeRaw);

        const isRunning = timerRunningKeys.has(key) || dbRunningKeys.has(key);
        const hasWork = hasWorkKeys.has(key);
        const isCompleted = task.Ticket_Status === "Closed" || Number(task.Schedule_Sch_Status) === 3 || hasWork;

        // ✅ Color computed from state — updates instantly when timer starts/stops
        let bgColor = "#1976d2";
        let borderColor = "#1565c0";

        if (isRunning) {
          bgColor = "#e65100";
          borderColor = "#bf360c";
        } else if (isCompleted) {
          bgColor = "#2e7d32";
          borderColor = "#1b5e20";
        }

        const taskName = String(task.Task_Name || (task as any).taskDetails?.Task_Name || `Task ${task.Task_Id}`).trim();
        const taskId = String(task.Task_Id ?? (task as any).task_id ?? (task as any).taskDetails?.Task_Id ?? "").trim();
        const ticketId = scheduleTicketId(task);
        const taskIdentifier = ticketId
          ? `ticket:${ticketId}`
          : taskId || (schId ? `schedule:${schId}` : getTaskAssignmentKey(task, taskDate)) || taskName.toLowerCase();
        const empId = String(task.Emp_Id ?? (task as any).emp_id ?? "").trim();

        const eventItem: EventInput = start
          ? {
              id: `assigned-${key}`,
              title: taskName,
              start,
              ...(end ? { end } : {}),
              allDay: false,
              backgroundColor: bgColor,
              borderColor: borderColor,
              extendedProps: {
                ...task,
                type: "assigned",
                displayStartTime,
                displayEndTime,
                _rowKey: key,
                _hasWork: isCompleted,
                // ✅ store the task date so count filtering can match it
                _taskDate: taskDate,
                _sortOrder: index,
              },
            }
          : {
              id: `assigned-${key}`,
              title: taskName,
              start: taskDate,
              allDay: true,
              backgroundColor: bgColor,
              borderColor: borderColor,
              extendedProps: {
                ...task,
                type: "assigned",
                displayStartTime,
                displayEndTime,
                _rowKey: key,
                _hasWork: isCompleted,
                // ✅ store the task date so count filtering can match it
                _taskDate: taskDate,
                _sortOrder: index,
              },
            };

        candidates.push({
          event: eventItem,
          taskDate,
          taskIdentifier,
          empId,
          displayStartTime,
          displayEndTime,
          isCompleted,
          hasWork,
          isRunning,
          schStatus: Number(task.Schedule_Sch_Status ?? 0),
          hasSchId: Boolean(schId),
          index,
        });
      }

      // Step 2: Deduplicate candidates for the same task on the same date
      // Key: employee + task identifier + date
      const bestCandidateMap = new Map<string, typeof candidates[0]>();

      for (const item of candidates) {
        const sameTaskKey = `${item.empId}_${item.taskIdentifier}_${item.taskDate}`;

        if (!bestCandidateMap.has(sameTaskKey)) {
          bestCandidateMap.set(sameTaskKey, item);
        } else {
          const currentBest = bestCandidateMap.get(sameTaskKey)!;
          // Prioritize candidate with work logged, running timer, completed status, or valid schedule ID
          const itemScore =
            (item.hasWork ? 100 : 0) +
            (item.isCompleted ? 50 : 0) +
            (item.isRunning ? 25 : 0) +
            (item.hasSchId ? 10 : 0) +
            (item.displayStartTime !== "--:--" ? 5 : 0) +
            item.schStatus;
          const currentScore =
            (currentBest.hasWork ? 100 : 0) +
            (currentBest.isCompleted ? 50 : 0) +
            (currentBest.isRunning ? 25 : 0) +
            (currentBest.hasSchId ? 10 : 0) +
            (currentBest.displayStartTime !== "--:--" ? 5 : 0) +
            currentBest.schStatus;

          if (itemScore > currentScore) {
            bestCandidateMap.set(sameTaskKey, item);
          }
        }
      }

      const uniqueEvents = Array.from(bestCandidateMap.values())
        .sort((a, b) => a.index - b.index)
        .map((c) => c.event);

      return uniqueEvents;
    },
    [filteredAssigned, scheduleBySchId, getAssignedCalendarDate, assignedDayGrid, timerRunningKeys, dbRunningKeys, hasWorkKeys]
  );

  const executedEvents: EventInput[] = useMemo(
    () =>
      filteredExecuted.map((task) => {
        const startRaw = task.Start_Time || task.Sch_Est_Start_Time || null;
        const isTimerRunning =
          !task.End_Time &&
          (task.Work_Status === "In Progress" ||
            String(task.Work_Status) === "2" ||
            Boolean(task.Start_Time));
        const endRaw = isTimerRunning ? null : (task.End_Time || task.Sch_Est_End_Time || null);

        const start = combineDateWithTime(task.Work_Dt, startRaw, executedDayGrid);
        const end = combineDateWithTime(task.Work_Dt, endRaw, executedDayGrid);

        const badge = getExecutedBadge(task.Work_Status);
        let bgColor = "#9e9e9e";

        if (badge.label === "Completed") {
          bgColor = "#2e7d32";
        } else if (badge.label === "Pending") {
          bgColor = "#ff9800";
        } else if (badge.label === "In Progress") {
          bgColor = "#1976d2";
        }

        const rawWorkDate = getDateOnly(task.Work_Dt);
        const workDate = (executedViewStart && (!executedViewEnd || executedViewStart === executedViewEnd || getInclusiveEndDate(executedViewStart, executedViewEnd) === executedViewStart))
          ? executedViewStart
          : (rawWorkDate || executedViewStart);
        const exKey = task.Work_Id || `${task.Sch_Id}_${task.Task_Id}_${task.Emp_Id}_${workDate}`;

        if (start) {
          return {
            id: `executed-${exKey}`,
            title: task.Task_Name || `Task ${task.Task_Id}`,
            start,
            ...(end ? { end } : {}),
            allDay: false,
            backgroundColor: bgColor,
            borderColor: bgColor,
            extendedProps: {
              ...task,
              type: "executed",
              displayStartTime: formatTime(startRaw),
              displayEndTime: end ? formatTime(endRaw) : "",
              // ✅ store the work date so count filtering can match it
              _workDate: workDate,
            },
          };
        }

        return {
          id: `executed-${exKey}`,
          title: task.Task_Name || `Task ${task.Task_Id}`,
          start: workDate,
          allDay: true,
          backgroundColor: bgColor,
          borderColor: bgColor,
          extendedProps: {
            ...task,
            type: "executed",
            displayStartTime: "--:--",
            displayEndTime: "--:--",
            // ✅ store the work date so count filtering can match it
            _workDate: workDate,
          },
        };
      }),
    [filteredExecuted, executedDayGrid]
  );

  // ✅ Count only events whose date falls within the current visible range.
  //    For day view: FullCalendar listDay gives start = date, end = date + 1 day (or start === end).
  //    Matches d === assignedViewStart or d within [assignedViewStart, assignedViewEnd).
  const assignedCountForView = useMemo(
    () =>
      assignedEvents.filter((e) => {
        const d = (e.extendedProps as any)?._taskDate as string | undefined;
        if (!d) return false;
        if (!assignedViewEnd || assignedViewStart === assignedViewEnd) return d === assignedViewStart;
        const inclusiveEnd = getInclusiveEndDate(assignedViewStart, assignedViewEnd);
        return d >= assignedViewStart && d <= inclusiveEnd;
      }).length,
    [assignedEvents, assignedViewStart, assignedViewEnd]
  );

  const executedCountForView = useMemo(
    () =>
      executedEvents.filter((e) => {
        const d = (e.extendedProps as any)?._workDate as string | undefined;
        if (!d) return false;
        if (!executedViewEnd || executedViewStart === executedViewEnd) return d === executedViewStart;
        const inclusiveEnd = getInclusiveEndDate(executedViewStart, executedViewEnd);
        return d >= executedViewStart && d <= inclusiveEnd;
      }).length,
    [executedEvents, executedViewStart, executedViewEnd]
  );

  const assignedInitialDate: string = initialTodayStr;
  const executedInitialDate: string = initialTodayStr;

  const handleEventClick = (info: any) => {
    const task = info.event.extendedProps;

    const plan = {
      Id: task.Id,
      SNo: task.SNo,
      Work_Id: task.Work_Id,
      AN_No: task.AN_No || task.Work_Id || task.Id,
      Sch_Id: task.Sch_Id,
      Task_Id: task.Task_Id,
      Task_Name: task.Task_Name || `Task ${task.Task_Id}`,
      Ticket_Id: task.Ticket_Id,
      Ticket_Status: task.Ticket_Status,
      Ticket_Subject: task.Ticket_Subject,
      Schedule_Sch_Status: task.Schedule_Sch_Status,
      Sch_Status: task.Sch_Status,
      Sch_Comp_Date: task.Sch_Comp_Date || task.Schedule_Sch_Comp_Date,
      Emp_Id: task.Emp_Id,
      Emp_Name: task.Emp_Name || "",
      Sch_Time: task.type === "executed"
        ? task.Start_Time || task.Sch_Est_Start_Time
        : task.Sch_Time || task.Sch_Est_Start_Time || task.Schedule_Sch_Est_Start_Time || task.Start_Time,
      EN_Time: task.type === "executed"
        ? task.End_Time || task.Sch_Est_End_Time
        : task.EN_Time || task.Sch_Est_End_Time || task.Schedule_Sch_Est_End_Time || task.End_Time,
      Work_Dt: task.type === "assigned"
        ? task._taskDate
        : task.Work_Dt
        ? formatDate(task.Work_Dt)
        : task.Task_Assign_dt
          ? formatDate(task.Task_Assign_dt)
          : new Date().toISOString().split("T")[0],
      Start_Time: task.Start_Time,
      End_Time: task.End_Time,
      Work_Status: task.Work_Status || "Pending",
      Work_Done: task.Work_Done || null,
      Schedule_Task_Sch_Timer_Based: task.Schedule_Task_Sch_Timer_Based,
      Project_Name: task.Project_Name,
      Sch_Est_Start_Time: task.Sch_Est_Start_Time,
      Sch_Est_End_Time: task.Sch_Est_End_Time,
      parameters: task.parameters,
      Parameters: (task as any).Parameters,
      Process_Id: task.Process_Id ?? task.Task_Process ?? task.process_id ?? 0,
      Schedule_Sch_No: task.Schedule_Sch_No || task.Sch_No || "",
      Sch_No: task.Sch_No || task.Schedule_Sch_No || "",
      _taskDate: task._taskDate || getDateOnly(task.Task_Assign_dt || task.Work_Dt),
      type: task.type
    };

    setSelectedPlan(plan);
    setDialogOpen(true);

    if (task.type === "assigned" && task._rowKey) {
      setSelectedRowKey(task._rowKey);
    } else {
      setSelectedRowKey(null);
    }
  };

  const renderAssignedEvent = (info: any) => {
    const task = info.event.extendedProps;
    const stat =
      assignedStatusConfig[Number(task.Invovled_Stat ?? 0)] ??
      assignedStatusConfig[0];
    const start = task.displayStartTime || "--:--";
    const end = task.displayEndTime || "--:--";
    const hasWork = task._hasWork;
    const isAllDay = info.event.allDay;
    const isCompact = info.view?.type === "dayGridMonth" || info.view?.type === "timeGridWeek";

    return (
      <div style={{ cursor: "pointer", width: "100%", padding: "1px 3px", overflow: "hidden", boxSizing: "border-box" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: (info.view?.type.includes("list") || isCompact) ? "wrap" : "nowrap",
            gap: "4px",
            fontSize: isCompact
              ? (isMobile ? "0.65rem" : "0.7rem")
              : (isMobile ? "0.75rem" : "0.85rem"),
            lineHeight: 1.4,
          }}
        >
          <span
            style={{
              fontWeight: 600,
              flex: info.view?.type.includes("list") ? "1 1 auto" : 1,
              minWidth: info.view?.type.includes("list") ? "80px" : "0",
              overflow: info.view?.type.includes("list") ? "visible" : "hidden",
              textOverflow: "ellipsis",
              whiteSpace: info.view?.type.includes("list") ? "normal" : "nowrap",
              wordBreak: "normal",
            }}
          >
            {info.event.title}
          </span>
          <span
            style={{
              display: "inline-block",
              padding: "0 6px",
              borderRadius: "10px",
              fontSize: isCompact
                ? "0.6rem"
                : (isMobile ? "0.65rem" : "0.75rem"),
              fontWeight: 600,
              background: stat.bg,
              color: stat.color,
              flexShrink: 0,
            }}
          >
            {stat.label}
          </span>
          {hasWork && (
            <span
              style={{
                display: "inline-block",
                padding: "0 6px",
                borderRadius: "10px",
                fontSize: isCompact
                  ? "0.6rem"
                  : (isMobile ? "0.65rem" : "0.75rem"),
                fontWeight: 600,
                background: "#4caf50",
                color: "#fff",
                flexShrink: 0,
              }}
            >
              Work Logged
            </span>
          )}
        </div>
        {(!isAllDay || (start !== "--:--" && end !== "--:--")) && (
          <div
            style={{
              fontSize: isCompact
                ? "0.6rem"
                : (isMobile ? "0.68rem" : "0.75rem"),
              opacity: 0.9,
              marginTop: "1px"
            }}
          >
            {isCompact ? (
              <>
                <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{start}</div>
                <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{end}</div>
              </>
            ) : (
              `${start} – ${end}`
            )}
          </div>
        )}
      </div>
    );
  };

  const renderExecutedEvent = (info: any) => {
    const task = info.event.extendedProps;
    const badge = getExecutedBadge(task.Work_Status);
    const start = task.displayStartTime || "--:--";
    const end = task.displayEndTime || "";
    const isAllDay = info.event.allDay;
    const workDoneLines = parseWorkDone(task.Work_Done);
    const hasWorkDone = workDoneLines.length > 0;
    const isCompact = info.view?.type === "dayGridMonth" || info.view?.type === "timeGridWeek";

    return (
      <div style={{ cursor: "pointer", width: "100%", padding: "1px 3px", overflow: "hidden", boxSizing: "border-box" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: (info.view?.type.includes("list") || isCompact) ? "wrap" : "nowrap",
            gap: "4px",
            fontSize: isCompact
              ? (isMobile ? "0.65rem" : "0.7rem")
              : (isMobile ? "0.75rem" : "0.85rem"),
            lineHeight: 1.4,
          }}
          title={info.event.title}
        >
          <span
            style={{
              fontWeight: 600,
              flex: info.view?.type.includes("list") ? "1 1 auto" : 1,
              minWidth: info.view?.type.includes("list") ? "80px" : "0",
              overflow: info.view?.type.includes("list") ? "visible" : "hidden",
              textOverflow: "ellipsis",
              whiteSpace: info.view?.type.includes("list") ? "normal" : "nowrap",
              wordBreak: "normal",
            }}
          >
            {info.event.title}
          </span>
          <span
            style={{
              display: "inline-block",
              padding: "0 6px",
              borderRadius: "10px",
              fontSize: isCompact
                ? "0.6rem"
                : (isMobile ? "0.65rem" : "0.75rem"),
              fontWeight: 600,
              background: info.view?.type.includes("list") ? badge.bg : "rgba(255,255,255,0.3)",
              color: info.view?.type.includes("list") ? badge.color : "#fff",
              flexShrink: 0,
            }}
          >
            {badge.label}
          </span>
        </div>
        {(!isAllDay || (start !== "--:--" && end !== "")) && (
          <div
            style={{
              fontSize: isCompact
                ? "0.6rem"
                : (isMobile ? "0.68rem" : "0.75rem"),
              opacity: 0.9,
              marginTop: "1px"
            }}
          >
            {isCompact ? (
              <>
                <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{start}</div>
                {end && (
                  <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{end}</div>
                )}
              </>
            ) : (
              end ? `${start} – ${end}` : start
            )}
          </div>
        )}
        {hasWorkDone && (
          <WorkDoneBox
            lines={workDoneLines}
            islistDay={info.view?.type.includes("list")}
            isMobile={isMobile}
            isCompactView={isCompact}
          />
        )}
      </div>
    );
  };

  const calendarPlugins = [
    timeGridPlugin,
    dayGridPlugin,
    interactionPlugin,
    listPlugin,
  ];

  const buttonText = {
    today: "Today",
    timeGridDay: "Day",
    timeGridWeek: "Week",
    dayGridMonth: "Month",
    listDay: "List",
  };

  if (isSwitchingCompany) {
    return (
      <Box p={2} textAlign="center">
        <CircularProgress />
        <Typography variant="body2" color="textSecondary" mt={2}>
          Switching company…
        </Typography>
      </Box>
    );
  }

  return (
    <Box p={isMobile ? 0.25 : 2}>
      {/* HEADER */}
      <Paper sx={{ p: isMobile ? 0.75 : 2, mb: isMobile ? 0.25 : 2 }}>
        <Stack
          direction={isMobile ? "column" : "row"}
          justifyContent="space-between"
          alignItems={isMobile ? "flex-start" : "center"}
          flexWrap="wrap"
          gap={isMobile ? 0.5 : 2}
        >
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <TodayIcon color="primary" sx={isMobile ? { fontSize: "0.9rem" } : {}} />
            <Typography fontWeight="bold" variant={isMobile ? "caption" : "h6"} sx={isMobile ? { fontWeight: 700, fontSize: "0.75rem" } : {}}>
              Task Management Dashboard
            </Typography>
            {currentCompany && (
              <Chip
                label={currentCompany.companyName}
                size="small"
                color="secondary"
                variant="outlined"
              />
            )}
          </Stack>

          <Stack direction="row" spacing={0.25} alignItems="center">
            {isAdmin && <FormControl size="small" sx={{ minWidth: isMobile ? 80 : 200 }}>
              <SearchableSelect
                value={selectedEmployee}
                displayEmpty
                onChange={(e) => setSelectedEmployee(String(e.target.value ?? ""))}
                sx={isMobile ? { fontSize: "0.65rem", "& .MuiSelect-select": { py: 0.3, px: 1 } } : {}}
                searchPlaceholder="Search employee..."
                allOptionLabel="All Employees"
                allOptionValue=""
                options={employees.map((emp: Employee) => ({
                  value: emp.Emp_Id,
                  label: emp.Emp_Name
                }))}
              />
            </FormControl>}

            <Tooltip title="Refresh">
              <IconButton
                onClick={() => loadData(true, effectiveCompanyId, { forceMasterRefresh: true })}
                color="primary"
                disabled={refreshing}
                size={isMobile ? "small" : "medium"}
              >
                <RefreshIcon />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>
      </Paper>

      {loading && (
        <Box textAlign="center" py={5}>
          <CircularProgress />
          <Typography variant="body2" color="textSecondary" mt={2}>
            Loading tasks for {currentCompany?.companyName || "company"}…
          </Typography>
        </Box>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {!loading && !error && (
        <>
          {isMobile && (
            <Box display="flex" justifyContent="center" mb={2}>
              <ToggleButtonGroup
                value={mobileTab}
                exclusive
                onChange={(_e, newVal) => {
                  if (newVal !== null) setMobileTab(newVal);
                }}
                sx={{
                  bgcolor: "white",
                  borderRadius: 5,
                  p: 0.5,
                  boxShadow: "0px 2px 4px rgba(0,0,0,0.05)",
                  "& .MuiToggleButton-root": {
                    borderRadius: 5,
                    border: "none",
                    px: 2,
                    py: 0.3,
                    fontSize: "0.65rem",
                    fontWeight: "bold",
                    textTransform: "none",
                    color: "text.secondary",
                    "&.Mui-selected": {
                      bgcolor: "#d6ad7c",
                      color: "white",
                      "&:hover": { bgcolor: "#c99f65" },
                    },
                  },
                }}
              >
                <ToggleButton value="assigned">Assigned Tasks</ToggleButton>
                <ToggleButton value="executed">Executed Tasks</ToggleButton>
              </ToggleButtonGroup>
            </Box>
          )}
          <Grid container spacing={3}>
            {/* ASSIGNED TASKS CALENDAR */}
            {(!isMobile || mobileTab === "assigned") && (
              <Grid size={{ xs: 12, md: 6 }} sx={{ display: 'flex' }}>
                <Paper sx={{ p: isMobile ? 0.75 : 2, height: "100%", width: "100%", mx: 0, mb: isMobile ? 0.5 : 0, display: 'flex', flexDirection: 'column' }}>
                  <Stack direction="row" spacing={0.25} mb={0.5} alignItems="center">
                    <AssignmentIcon color="primary" sx={isMobile ? { fontSize: "0.9rem" } : {}} />
                    <Typography fontWeight="bold" variant={isMobile ? "caption" : "h6"} sx={isMobile ? { fontWeight: 700, fontSize: "0.75rem" } : {}}>
                      Assigned Tasks
                    </Typography>
                    {/* ✅ Count reflects only the events visible in the current calendar view date range */}
                    <Chip
                      label={`${assignedCountForView} tasks`}
                      size="small"
                      color="primary"
                      variant="outlined"
                    />
                  </Stack>
                  <Divider sx={{ mb: 0.5 }} />

                  <Box
                    sx={{
                      height: isMobile ? 500 : 850,
                      width: "100%",
                      "& .fc": {
                        width: "100% !important",
                      },
                      "& .fc table": {
                        width: "100% !important",
                      },
                      "& .fc-timegrid-body": {
                        width: "100% !important",
                      },
                      "& .fc-timegrid-slots": {
                        width: "100% !important",
                      },
                      "& .fc-timegrid-cols": {
                        width: "100% !important",
                      },
                      "& .fc-daygrid-body": {
                        width: "100% !important",
                      },
                      ...(!isMobile && {
                        "& .fc": {
                          fontSize: "0.85rem",
                        },
                        "& .fc-col-header-cell-cushion": {
                          fontSize: "0.85rem",
                        },
                        "& .fc-timegrid-slot-label-cushion": {
                          fontSize: "0.8rem",
                        },
                        "& .fc-timegrid-axis-cushion": {
                          fontSize: "0.8rem",
                        },
                        "& .fc-toolbar-title": {
                          fontSize: "1.15rem !important",
                        },
                        "& .fc-button": {
                          fontSize: "0.85rem !important",
                        }
                      }),
                      ...(isMobile && {
                        "& .fc-header-toolbar": {
                          border: "1px solid #e1cdb0",
                          borderRadius: "8px",
                          padding: "8px 4px",
                          marginBottom: "12px !important",
                          backgroundColor: "#fff",
                          flexWrap: "nowrap",
                          gap: "2px",
                          alignItems: "center",
                          justifyContent: "space-between",
                        },
                        "& .fc-toolbar-title": {
                          fontSize: "0.75rem !important",
                          fontWeight: "700",
                          color: "#4a3b2c",
                          textAlign: "center",
                          lineHeight: 1.2,
                          flex: "1 1 auto",
                          whiteSpace: "normal",
                        },
                        "& .fc-toolbar-chunk": {
                          display: "flex",
                          alignItems: "center",
                          flexShrink: 0,
                        },
                        "& .fc-button-primary": {
                          backgroundColor: "#1f4287 !important",
                          borderColor: "#1f4287 !important",
                          color: "#fff !important",
                          textTransform: "capitalize",
                          padding: "2px 5px !important",
                          fontSize: "0.6rem !important",
                          boxShadow: "none !important",
                        },
                        "& .fc-button-primary:hover, & .fc-button-primary:active, & .fc-button-active": {
                          backgroundColor: "#152e5e !important",
                          borderColor: "#152e5e !important",
                        },
                        "& .fc-view-harness": {
                          border: "1px solid #e1cdb0",
                          borderRadius: "4px",
                          backgroundColor: "#fffff8",
                          padding: "4px",
                        },
                        /* Month view mobile styles */
                        "& .fc-daygrid-day": {
                          minHeight: "auto !important",
                        },
                        "& .fc-daygrid-day-frame": {
                          minHeight: "50px !important",
                          padding: "1px !important",
                        },
                        "& .fc-daygrid-day-top": {
                          fontSize: "0.6rem",
                          padding: "1px 2px",
                        },
                        "& .fc-daygrid-day-number": {
                          fontSize: "0.6rem !important",
                          padding: "1px 2px !important",
                        },
                        "& .fc-col-header-cell-cushion": {
                          fontSize: "0.55rem !important",
                          padding: "2px !important",
                        },
                        "& .fc-daygrid-event": {
                          fontSize: "0.5rem !important",
                          padding: "0px 1px !important",
                          margin: "0 !important",
                          lineHeight: 1.2,
                          borderRadius: "2px !important",
                        },
                        "& .fc-daygrid-event .fc-event-title": {
                          fontSize: "0.5rem !important",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        },
                        "& .fc-daygrid-event .fc-event-time": {
                          fontSize: "0.45rem !important",
                        },
                        "& .fc-daygrid-more-link": {
                          fontSize: "0.5rem !important",
                        },
                        "& .fc-daygrid-day-events": {
                          marginTop: "0 !important",
                        },
                        /* Slot label styling for time views */
                        "& .fc-timegrid-slot-label-cushion": {
                          fontSize: "0.55rem !important",
                        },
                        "& .fc-timegrid-axis-cushion": {
                          fontSize: "0.55rem !important",
                        },
                      }),
                    }}
                  >
                    <FullCalendar
                      key={`assigned-${effectiveCompanyId ?? "default"}`}
                      plugins={calendarPlugins}
                      initialView="listDay"
                      timeZone="local"
                      initialDate={assignedInitialDate}
                      events={assignedEvents}
                      eventOrder="_sortOrder"
                      eventContent={renderAssignedEvent}
                      views={{ timeGridDay: { eventMinHeight: 0 } }}
                      headerToolbar={{
                        left: "prev,next today",
                        center: "title",
                        right: "timeGridDay,timeGridWeek,dayGridMonth,listDay",
                      }}
                      buttonText={buttonText}
                      height="100%"
                      nowIndicator
                      allDaySlot={true}
                      slotDuration="00:30:00"
                      slotLabelInterval="01:00:00"
                      expandRows
                      stickyHeaderDates
                      eventTimeFormat={{
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: true,
                      }}
                      dayHeaderFormat={{
                        weekday: "short",
                        month: "numeric",
                        day: "numeric",
                      }}
                      displayEventTime
                      displayEventEnd
                      eventClick={handleEventClick}
                      listDayFormat={{
                        month: "long",
                        year: "numeric",
                        day: "numeric",
                        weekday: "long",
                      }}
                      listDaySideFormat={false}
                      noEventsText="No assigned tasks"
                      // ✅ datesSet fires whenever the visible date range changes
                      //    (prev/next navigation, view switch, today button).
                      //    We store start/end so the chip count stays in sync.
                      datesSet={(arg: DatesSetArg) => {
                        const startDate = getDateOnly(arg.startStr);
                        const endDate = getDateOnly(arg.endStr);
                        setAssignedViewStart(startDate);
                        setAssignedViewEnd(endDate);
                        setAssignedDayGrid(arg.view.type === "timeGridDay");
                      }}
                    />
                  </Box>
                </Paper>
              </Grid>
            )}

            {/* EXECUTED TASKS CALENDAR */}
            {(!isMobile || mobileTab === "executed") && (
              <Grid size={{ xs: 12, md: 6 }} sx={{ display: 'flex' }}>
                <Paper sx={{ p: isMobile ? 0.75 : 2, height: "100%", width: "100%", mx: 0, mb: isMobile ? 0.5 : 0, display: 'flex', flexDirection: 'column' }}>
                  <Stack
                    direction="row"
                    spacing={isMobile ? 0.25 : 1}
                    mb={0.5}
                    alignItems="center"
                    flexWrap="wrap"
                  >
                    <CheckCircleIcon color="success" sx={isMobile ? { fontSize: "0.9rem" } : {}} />
                    <Typography fontWeight="bold" variant={isMobile ? "caption" : "h6"} sx={isMobile ? { fontWeight: 700, fontSize: "0.75rem" } : {}}>
                      Executed Tasks
                    </Typography>
                    {/* ✅ Count reflects only the records visible in the current calendar view date range */}
                    <Chip
                      label={`${executedCountForView} records`}
                      size="small"
                      color="success"
                      variant="outlined"
                    />

                    <Stack
                      direction="row"
                      spacing={1}
                      ml="auto !important"
                      flexWrap="wrap"
                      useFlexGap
                    >
                      {[
                        { color: "#4caf50", label: "Completed" },
                        { color: "#ff9800", label: "Pending" },
                        { color: "#1976d2", label: "In Progress" },
                        { color: "#9e9e9e", label: "Other" },
                      ].map((s) => (
                        <Stack
                          key={s.label}
                          direction="row"
                          spacing={0.4}
                          alignItems="center"
                        >
                          <Box
                            sx={{
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              background: s.color,
                            }}
                          />
                          <Typography variant="caption" color="text.secondary">
                            {s.label}
                          </Typography>
                        </Stack>
                      ))}
                    </Stack>
                  </Stack>
                  <Divider sx={{ mb: 0.5 }} />

                  <Box
                    sx={{
                      height: isMobile ? 500 : 850,
                      width: "100%",
                      "& .fc": {
                        width: "100% !important",
                      },
                      "& .fc table": {
                        width: "100% !important",
                      },
                      "& .fc-timegrid-body": {
                        width: "100% !important",
                      },
                      "& .fc-timegrid-slots": {
                        width: "100% !important",
                      },
                      "& .fc-timegrid-cols": {
                        width: "100% !important",
                      },
                      "& .fc-daygrid-body": {
                        width: "100% !important",
                      },
                      ...(!isMobile && {
                        "& .fc": {
                          fontSize: "0.85rem",
                        },
                        "& .fc-col-header-cell-cushion": {
                          fontSize: "0.85rem",
                        },
                        "& .fc-timegrid-slot-label-cushion": {
                          fontSize: "0.8rem",
                        },
                        "& .fc-timegrid-axis-cushion": {
                          fontSize: "0.8rem",
                        },
                        "& .fc-toolbar-title": {
                          fontSize: "1.15rem !important",
                        },
                        "& .fc-button": {
                          fontSize: "0.85rem !important",
                        }
                      }),
                      ...(isMobile && {
                        "& .fc-header-toolbar": {
                          border: "1px solid #e1cdb0",
                          borderRadius: "8px",
                          padding: "8px 4px",
                          marginBottom: "12px !important",
                          backgroundColor: "#fff",
                          flexWrap: "nowrap",
                          gap: "2px",
                          alignItems: "center",
                          justifyContent: "space-between",
                        },
                        "& .fc-toolbar-title": {
                          fontSize: "0.75rem !important",
                          fontWeight: "700",
                          color: "#4a3b2c",
                          textAlign: "center",
                          lineHeight: 1.2,
                          flex: "1 1 auto",
                          whiteSpace: "normal",
                        },
                        "& .fc-toolbar-chunk": {
                          display: "flex",
                          alignItems: "center",
                          flexShrink: 0,
                        },
                        "& .fc-button-primary": {
                          backgroundColor: "#1f4287 !important",
                          borderColor: "#1f4287 !important",
                          color: "#fff !important",
                          textTransform: "capitalize",
                          padding: "2px 5px !important",
                          fontSize: "0.6rem !important",
                          boxShadow: "none !important",
                        },
                        "& .fc-button-primary:hover, & .fc-button-primary:active, & .fc-button-active": {
                          backgroundColor: "#152e5e !important",
                          borderColor: "#152e5e !important",
                        },
                        "& .fc-view-harness": {
                          border: "1px solid #e1cdb0",
                          borderRadius: "4px",
                          backgroundColor: "#fffff8",
                          padding: "4px",
                        },
                        /* Month view mobile styles */
                        "& .fc-daygrid-day": {
                          minHeight: "auto !important",
                        },
                        "& .fc-daygrid-day-frame": {
                          minHeight: "50px !important",
                          padding: "1px !important",
                        },
                        "& .fc-daygrid-day-top": {
                          fontSize: "0.6rem",
                          padding: "1px 2px",
                        },
                        "& .fc-daygrid-day-number": {
                          fontSize: "0.6rem !important",
                          padding: "1px 2px !important",
                        },
                        "& .fc-col-header-cell-cushion": {
                          fontSize: "0.55rem !important",
                          padding: "2px !important",
                        },
                        "& .fc-daygrid-event": {
                          fontSize: "0.5rem !important",
                          padding: "0px 1px !important",
                          margin: "0 !important",
                          lineHeight: 1.2,
                          borderRadius: "2px !important",
                        },
                        "& .fc-daygrid-event .fc-event-title": {
                          fontSize: "0.5rem !important",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        },
                        "& .fc-daygrid-event .fc-event-time": {
                          fontSize: "0.45rem !important",
                        },
                        "& .fc-daygrid-more-link": {
                          fontSize: "0.5rem !important",
                        },
                        "& .fc-daygrid-day-events": {
                          marginTop: "0 !important",
                        },
                        /* Slot label styling for time views */
                        "& .fc-timegrid-slot-label-cushion": {
                          fontSize: "0.55rem !important",
                        },
                        "& .fc-timegrid-axis-cushion": {
                          fontSize: "0.55rem !important",
                        },
                      }),
                    }}
                  >
                    <FullCalendar
                      key={`executed-${effectiveCompanyId ?? "default"}`}
                      plugins={calendarPlugins}
                      initialView="listDay"
                      timeZone="local"
                      initialDate={executedInitialDate}
                      events={executedEvents}
                      eventContent={renderExecutedEvent}
                      views={{ timeGridDay: { eventMinHeight: 0 } }}
                      headerToolbar={{
                        left: "prev,next today",
                        center: "title",
                        right: "timeGridDay,timeGridWeek,dayGridMonth,listDay",
                      }}
                      buttonText={buttonText}
                      allDaySlot={true}
                      height="100%"
                      nowIndicator
                      slotDuration="00:30:00"
                      slotLabelInterval="01:00:00"
                      expandRows
                      stickyHeaderDates
                      eventTimeFormat={{
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: true,
                      }}
                      dayHeaderFormat={{
                        weekday: "short",
                        month: "numeric",
                        day: "numeric",
                      }}
                      displayEventTime
                      displayEventEnd
                      eventClick={handleEventClick}
                      listDayFormat={{
                        month: "long",
                        year: "numeric",
                        day: "numeric",
                        weekday: "long",
                      }}
                      listDaySideFormat={false}
                      noEventsText="No executed tasks"
                      // ✅ datesSet fires whenever the visible date range changes
                      datesSet={(arg: DatesSetArg) => {
                        const startDate = getDateOnly(arg.startStr);
                        const endDate = getDateOnly(arg.endStr);
                        setExecutedViewStart(startDate);
                        setExecutedViewEnd(endDate);
                        setExecutedDayGrid(arg.view.type === "timeGridDay");
                      }}
                    />
                  </Box>
                </Paper>
              </Grid>
            )}
          </Grid>
        </>
      )}

      <TodayTaskDialog
        open={dialogOpen}
        onClose={handleCloseDialog}
        onSuccess={() => {
          setDialogOpen(false);
          setSelectedPlan(null);
          window.dispatchEvent(new CustomEvent("work-created"));
        }}
        selectedPlan={selectedPlan}
        isEditMode={selectedPlan?.type === "executed"}
        readOnly={
          selectedPlan?.type === "assigned" &&
          !isAdmin &&
          selectedPlan._taskDate !== getCurrentDateFormatted()
        }
        canEditWorkDate={selectedPlan?.type === "assigned" ? isAdmin : undefined}
        existingWork={selectedPlan}
        onTimerStart={handleTimerStart}
        onTimerStop={handleTimerStop}
      />
    </Box>
  );
};

export default CreditListPage;
