/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState, useEffect, useRef, useCallback, useMemo, startTransition } from "react";
import {
  Box,
  CircularProgress,
  Alert,
  Chip,
  Stack,
  LinearProgress,
  Typography,
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Tab,
  Tooltip,
  Divider,
  Button,
  useTheme,
  useMediaQuery,
  Collapse,
  FormControl,
  InputLabel,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from "@mui/material";
import SearchableSelect from "../../Components/SearchableSelect";
import DashboardTopFilterBar from "../../Components/TopFilterBar";
import {
  Assignment as TaskIcon,
  Refresh,
  Schedule as ScheduleIcon,
  Person,
  Description as DescriptionIcon,
  Add as AddIcon,
  Edit,
  Delete,
  Category as CategoryIcon,
  KeyboardArrowDown,
  KeyboardArrowRight,
  History,
} from "@mui/icons-material";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { toast } from "react-toastify";
import { useAuth } from "../../auth/authContext";

import * as AllApi from "./All.api";
import {
  getEnrichedWorkMaster,
  getTaskDropdown,
  getEmployeeDropdown,
  getProjectDropdown,
  getDashboardProjectSchedules,
  getDashboardTaskTypes,
  getDashboardProjectScheduleEmp,
} from "./All.api";

import type {
  WorkMasterData,
  TaskDropdown,
  EmployeeDropdown,
  ProjectDropdown,
} from "./variable";

import AssignTask from "../Master/Assigntask.form/AssignTask.form";
import FilterableTable, {
  type Column,
  type TableRowData,
} from "../../Components/dataTable";

// Project Schedule Management Imports
import { ProjectScheduleDialog } from "../Master/Project Schedule/Project Scheduleform";
import { TaskDialog } from "../Master/Task/Taskform";
import {
  getTask,
  createTask,
  updateTask,
  deleteTask,
  getProjectDropdown as getTaskProjects,
  getParameterDropdown,
  getTaskSchedules,
  getAllTaskGroups,
  getTaskParameterDetailsByTaskId,
} from "../Master/Task/Task.api";
import {
  getprojectschedule,
  createprojectschedule,
  updateprojectschedule,
  deleteprojectschedule,
  getprojectDropdown,
  gettaskDropdown,
  getschedulePlanDropdown,
  gettaskTypeDropdown,
  getScheduleExtensions,
} from "../Master/Project Schedule/Project Schedule.api";
import type {
  projectscheduleCreateInput,
  projectscheduleUpdateInput,
  ProjectDropdown as ScheduleProjectDropdown,
  taskDropdown,
  schedulePlanDropdown,
  taskTypeDropdown,
} from "../Master/Project Schedule/Project Schedule.variables";
import { emptyprojectschedule } from "../Master/Project Schedule/Project Schedule.variables";
import type {
  taskCreateInput,
  taskUpdateInput,
  ProjectDropdown as TaskProjectDropdown,
  ParameterDropdown,
  taskgroupDropdown,
} from "../Master/Task/Task.variables";

// Task Type Management Imports
import { TaskTypeDialog } from "../Master/Tasktype/TaskTypedialogue";
import {
  gettasktype,
  createTaskType,
  updateTaskType,
  deleteTaskType,
  getProjectDropdown as getTaskTypeProjects,
  getProjectStageDropdown,
} from "../Master/Tasktype/TaskType.api";
import type {
  tasktypeData,
  tasktypeCreateInput,
  tasktypeUpdateInput,
  ProjectDropdown as TaskTypeProjectDropdown,
  ProjectStageDropdown,
} from "../Master/Tasktype/variables";

// ─── Pure helpers & lightweight session-scoped caches ────────────────────────
const EMPTY_ARRAY: any[] = [];

let dashboardLocalCacheToken: string | null = null;
let projectStagesCache: ProjectStageDropdown[] | null = null;
let projectStagesPromise: Promise<ProjectStageDropdown[]> | null = null;
let schedulePlansCache: schedulePlanDropdown[] | null = null;
let schedulePlansPromise: Promise<schedulePlanDropdown[]> | null = null;
let parameterOptionsCache: ParameterDropdown[] | null = null;
let parameterOptionsPromise: Promise<ParameterDropdown[]> | null = null;
const taskSchedulesCache = new Map<number, any[]>();
const taskSchedulesInFlight = new Map<number, Promise<any[]>>();

const syncDashboardLocalCaches = () => {
  const token = typeof window !== "undefined" ? window.localStorage?.getItem("token") : null;
  if (token !== dashboardLocalCacheToken) {
    dashboardLocalCacheToken = token;
    projectStagesCache = null;
    projectStagesPromise = null;
    schedulePlansCache = null;
    schedulePlansPromise = null;
    parameterOptionsCache = null;
    parameterOptionsPromise = null;
    taskSchedulesCache.clear();
    taskSchedulesInFlight.clear();
  }
};

const clearTaskSchedulesCache = (taskId?: number) => {
  if (taskId != null) {
    taskSchedulesCache.delete(Number(taskId));
    taskSchedulesInFlight.delete(Number(taskId));
  } else {
    taskSchedulesCache.clear();
    taskSchedulesInFlight.clear();
  }
};

const getCachedProjectStages = async (): Promise<ProjectStageDropdown[]> => {
  syncDashboardLocalCaches();
  if (projectStagesCache) return projectStagesCache;
  if (projectStagesPromise) return projectStagesPromise;
  projectStagesPromise = getProjectStageDropdown()
    .then(res => {
      projectStagesCache = res || [];
      return projectStagesCache;
    })
    .catch(() => {
      projectStagesPromise = null;
      return [];
    });
  return projectStagesPromise;
};

const getCachedSchedulePlans = async (): Promise<schedulePlanDropdown[]> => {
  syncDashboardLocalCaches();
  if (schedulePlansCache) return schedulePlansCache;
  if (schedulePlansPromise) return schedulePlansPromise;
  schedulePlansPromise = getschedulePlanDropdown()
    .then(res => {
      schedulePlansCache = res || [];
      return schedulePlansCache;
    })
    .catch(() => {
      schedulePlansPromise = null;
      return [];
    });
  return schedulePlansPromise;
};

const getCachedParameterOptions = async (): Promise<ParameterDropdown[]> => {
  syncDashboardLocalCaches();
  if (parameterOptionsCache) return parameterOptionsCache;
  if (parameterOptionsPromise) return parameterOptionsPromise;
  parameterOptionsPromise = getParameterDropdown()
    .then(res => {
      parameterOptionsCache = res || [];
      return parameterOptionsCache;
    })
    .catch(() => {
      parameterOptionsPromise = null;
      return [];
    });
  return parameterOptionsPromise;
};

const getCachedTaskSchedules = async (taskId: number, forceRefresh: boolean = false): Promise<any[]> => {
  syncDashboardLocalCaches();
  const key = Number(taskId);
  if (forceRefresh) {
    taskSchedulesCache.delete(key);
    taskSchedulesInFlight.delete(key);
  }
  const cached = taskSchedulesCache.get(key);
  if (cached) return cached;
  const inflight = taskSchedulesInFlight.get(key);
  if (inflight) return inflight;
  const req = getTaskSchedules(key)
    .then(res => {
      const list = res || [];
      taskSchedulesCache.set(key, list);
      taskSchedulesInFlight.delete(key);
      return list;
    })
    .catch(err => {
      taskSchedulesInFlight.delete(key);
      throw err;
    });
  taskSchedulesInFlight.set(key, req);
  return req;
};

const formatProjectsList = (projectsData: any[]): ProjectDropdown[] =>
  (projectsData || []).map((p: any) => {
    const rawActive = p.IsActive ?? p.isActive ?? p.Status ?? p.status ?? p.Project_Status;
    return {
      ...p,
      Project_Id: p.Project_Id ?? p.value ?? p.id,
      Project_Name: p.Project_Name ?? p.label ?? p.name,
      IsActive: rawActive !== undefined && rawActive !== null ? Number(rawActive) : 1,
    };
  });

const dedupeScheduleEmpPairs = (
  rows: any[]
): Array<{ Sch_Id: number; Emp_Id: number }> => {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const seen = new Set<string>();
  const pairs: Array<{ Sch_Id: number; Emp_Id: number }> = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    const sId = Number(row.Sch_Id ?? row.sch_id ?? row.schId);
    const eId = Number(row.Emp_Id ?? row.emp_id ?? row.empId);
    if (sId > 0 && eId > 0) {
      const k = `${sId}:${eId}`;
      if (!seen.has(k)) {
        seen.add(k);
        pairs.push({ Sch_Id: sId, Emp_Id: eId });
      }
    }
  }
  return pairs;
};

const readAssignTaskSessionEmpIds = (schId: number, fallbackResponse?: any): number[] | null => {
  if (!schId || isNaN(schId)) return null;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(`assignTask_sch_v1_${schId}`);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const ids = new Set<number>();
          for (let i = 0; i < parsed.length; i++) {
            const eId = Number(parsed[i]?.Emp_Id ?? parsed[i]?.empId ?? parsed[i]?.emp_id);
            if (eId > 0) ids.add(eId);
          }
          return Array.from(ids);
        }
      }
    }
  } catch {
    // Ignore sessionStorage errors
  }
  if (Array.isArray(fallbackResponse)) {
    const ids = new Set<number>();
    for (let i = 0; i < fallbackResponse.length; i++) {
      const eId = Number(fallbackResponse[i]?.Emp_Id ?? fallbackResponse[i]?.empId ?? fallbackResponse[i]?.emp_id);
      if (eId > 0) ids.add(eId);
    }
    if (ids.size > 0) return Array.from(ids);
  }
  return null;
};

/** Return the first candidate that is a finite positive integer, else null. */
const firstPosInt = (...vals: any[]): number | null => {
  for (const v of vals) {
    if (v === null || v === undefined || v === "" || v === 0) continue;
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
};

/** Return the first candidate that is a non-empty trimmed string. */
const firstStr = (...vals: any[]): string => {
  for (const v of vals) {
    if (v === null || v === undefined) continue;
    const s = String(v).trim();
    if (s !== "") return s;
  }
  return "";
};

/** Safe numeric equality that coerces both sides — avoids "1" !== 1 bugs */
const numEq = (a: any, b: any): boolean => {
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return Number(a) === Number(b);
};

type ScheduleFilterTab = "ALL" | "DAY" | "WEEKLY" | "MONTHLY" | "SPECIFIC_DAY" | "TIME_BASED";

const extractTime = (val: unknown, defaultTime = "09:00"): string => {
  const str = String(val || "").trim();
  if (!str) return defaultTime;
  const plain = str.match(/^(\d{1,2}):(\d{2})/);
  if (plain) return `${String(Number(plain[1])).padStart(2, "0")}:${plain[2]}`;
  const iso = str.match(/T(\d{2}):(\d{2})/);
  if (iso) return `${iso[1]}:${iso[2]}`;
  return defaultTime;
};

const formatDuration = (minutes: number): string => {
  if (!minutes && minutes !== 0) return "-";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} hr`;
  return `${hrs} hr ${mins} min`;
};

const formatDurationString = (hours: number): string => {
  if (!hours || hours === 0) return "0 hrs";
  const totalMins = Math.round(hours * 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h > 0) return `${h} hr${h !== 1 ? "s" : ""} ${m > 0 ? `${m} min${m !== 1 ? "s" : ""}` : ""}`.trim();
  return `${m} min${m !== 1 ? "s" : ""}`;
};

const calcDurationHours = (startTime: unknown, endTime: unknown): number => {
  const st = extractTime(startTime, "00:00");
  const et = extractTime(endTime, "00:00");
  if (!st || !et || (st === "00:00" && et === "00:00")) return 0;
  const [sh, sm] = st.split(":").map(Number);
  const [eh, em] = et.split(":").map(Number);
  if ([sh, sm, eh, em].some(isNaN)) return 0;
  let diffMins = (eh * 60 + em) - (sh * 60 + sm);
  if (diffMins < 0) diffMins += 24 * 60;
  return Math.round((diffMins / 60) * 100) / 100;
};

const toYMD = (val: unknown): string => {
  const str = String(val || "").trim();
  if (!str) return "";

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]), month = Number(dmy[2]), year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31)
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  // YYYY-MM-DD (with optional time suffix)
  const ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    const month = Number(ymd[2]), day = Number(ymd[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31)
      return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
  }

  // ISO with T/Z — use LOCAL date to preserve IST date boundary
  if (str.includes("T") || str.includes("Z")) {
    try {
      const d = new Date(str);
      if (!isNaN(d.getTime())) {
        const y  = d.getFullYear();
        const mo = String(d.getMonth() + 1).padStart(2, "0");
        const da = String(d.getDate()).padStart(2, "0");
        return `${y}-${mo}-${da}`;
      }
    } catch { /* ignore */ }
  }

  return "";
};

const isScheduleInDateRange = (s: any, fromDate: string | null | undefined, toDate: string | null | undefined): boolean => {
  if (!fromDate && !toDate) return true;
  const sDate = toYMD(s.schDate || s.Sch_Date || s.sch_Date);
  const startDate = toYMD(s.schStartDate || s.Sch_Start_Date || s.sch_Start_Date);
  const endDate = toYMD(s.schEndDate || s.Sch_End_Date || s.sch_End_Date);

  const dateIn = (!fromDate || (sDate && sDate >= fromDate)) && (!toDate || (sDate && sDate <= toDate));
  const periodOverlap = (!fromDate || (endDate && endDate >= fromDate)) && (!toDate || (startDate && startDate <= toDate));

  if (dateIn || periodOverlap) return true;

  const taskDates = s.taskDates || [];
  if (taskDates.length > 0) {
    const hasMatchingTaskDate = taskDates.some((td: any) => {
      const tdDate = toYMD(td.taskWorkDate || td.Task_Work_Date || td.task_work_date);
      return (!fromDate || (tdDate && tdDate >= fromDate)) && (!toDate || (tdDate && tdDate <= toDate));
    });
    if (hasMatchingTaskDate) return true;
  }

  return false;
};

const getTodayString = (): string => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatDateToDDMMYYYY = (val: unknown): string => {
  const ymd = toYMD(val);
  if (!ymd) return "-";
  // Split the YYYY-MM-DD format
  const parts = ymd.split("-");
  if (parts.length === 3) {
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];
    return `${day}-${month}-${year}`;
  }
  return "-";
};

const calculateDurationFromTimes = (startStr: string | undefined, endStr: string | undefined): number => {
  if (!startStr || !endStr) return 0;
  const start = extractTime(startStr, "");
  const end = extractTime(endStr, "");
  if (!start || !end) return 0;
  
  const [sH, sM] = start.split(":").map(Number);
  const [eH, eM] = end.split(":").map(Number);
  
  const startMins = sH * 60 + sM;  // ✅ FIXED: changed from let to const
  let endMins = eH * 60 + eM;
  
  if (endMins < startMins) endMins += 24 * 60; // handle overnight shifts
  return endMins - startMins;
};

// ─── Status filter type ───────────────────────────────────────────────────────
type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

interface ProjectRow {
  Project_Name: string;
  Project_Id: number | null;
  Work_Dt: string;
  Est_End_Dt?: string;
  Task_Name: string;
  Emp_Name: string;
  taskTypesCount: number;
  statusCounts: {
    Completed: number;
    Pending: number;
    "In Progress": number;
  };
  workEntries: WorkMasterData[];
}

interface TaskDisplay extends Record<string, unknown> {
  Task_Id: number;
  Task_Name: string;
  Task_Desc: string | null;
  Task_Type_Id: number | null;
  Task_Type: string | null;
  Project_Id: number | null;
  Project_Name: string | null;
  schedulesCount: number;
  projectName: string;
  taskTypeName: string;
  Paramet_Ids: number[];
  Paramet_Data_Types: (string | null)[];
  Para_Display_Names: string[];
}

interface TaskTypeDisplay {
  Task_Type_Id: number;
  Task_Type: string;
  Project_Id: number | null;
  Project_Name: string | null;
  Stage_Id?: number | null;
  Stage_Name?: string | null;
  tasksCount: number;
  status?: "ACTIVE" | "INACTIVE";
}

interface ScheduleDisplay {
  schId: number;
  schNo: string;
  schDate: string;
  taskId: number;
  taskName: string;
  taskTypeId?: number;
  taskType?: string;
  schTypeId: number;
  schPlanId: number;
  schStartDate: string;
  schEndDate: string;
  taskSchTimerBased: number;
  schEstStartTime: string;
  schEstEndTime: string;
  taskSchDuration: number;
  schStatus: number;
  Project_Id: number | null;
  projectName: string;
  planType: string;
  taskDatesCount: number;
  taskDates: any[];
  planDetails: any[];
  selectedDays?: number[];
  entryBy: number;
  entryDate: string;
  updateBy: number | null;
  updateDate: string | null;
  schType?: number;
  empCount?: number;
}

// ─── Shared table styles ───────────────────────────────────────────────────────


// ─── Schedule filter helper ───────────────────────────────────────────────────
const matchesTab = (planType: string, tab: ScheduleFilterTab): boolean => {
  if (tab === "ALL") return true;
  const pt = (planType || "").toLowerCase();
  if (tab === "DAY") return pt.includes("day") && !pt.includes("specific");
  if (tab === "WEEKLY") return pt.includes("week");
  if (tab === "MONTHLY") return pt.includes("month");
  if (tab === "SPECIFIC_DAY") return pt.includes("specific");
  if (tab === "TIME_BASED") return pt.includes("time");
  return true;
};

/**
 * Returns the latest taskDate entry by taskWorkDate in O(K) without copying/sorting.
 */
const getLatestTaskDate = (taskDates: any[]): any | null => {
  if (!taskDates || taskDates.length === 0) return null;
  let latest = taskDates[0];
  let latestStr = latest?.taskWorkDate ? String(latest.taskWorkDate).split("T")[0] : "";
  for (let i = 1; i < taskDates.length; i++) {
    const td = taskDates[i];
    const s = td?.taskWorkDate ? String(td.taskWorkDate).split("T")[0] : "";
    if (s > latestStr) {
      latestStr = s;
      latest = td;
    }
  }
  return latest;
};

const getScheduleTypeChip = (schType: number | undefined) => {
  if (schType === 1) {
    return <Chip label="One-Time" size="small" color="primary" variant="outlined" sx={{ fontSize: "0.75rem", height: "24px" }} />;
  } else if (schType === 2) {
    return <Chip label="Repetitive" size="small" color="secondary" variant="outlined" sx={{ fontSize: "0.75rem", height: "24px" }} />;
  }
  return <Chip label="-" size="small" variant="outlined" sx={{ fontSize: "0.75rem", height: "24px" }} />;
};

// ─── Mobile schedule card ─────────────────────────────────────────────────────
const ScheduleCard: React.FC<{
  sch: ScheduleDisplay;
  index: number;
  taskId: number;
  taskName?: string;
  taskProjectId: number | null;
  onEdit: (s: ScheduleDisplay) => void;
  onViewCorrections: (s: ScheduleDisplay, taskProjectId: number | null) => void;
  onDelete: (id: number, taskId: number) => void;
  formatDate: (d: string) => string;
  formatTimeTo12Hour: (t: string) => string;
  getPlanTypeChip: (p: string) => React.ReactNode;
  getStatusChip: (s: number) => React.ReactNode;
}> = ({
  sch, index, taskId, taskName, taskProjectId,
  onEdit, onViewCorrections, onDelete,
  formatDate, formatTimeTo12Hour, getPlanTypeChip, getStatusChip,
}) => (
  <Paper
    elevation={0}
    sx={{
      border: "1px solid #e0e0e0",
      borderRadius: 2,
      p: 2,
      mb: 1.5,
      backgroundColor: index % 2 === 0 ? "#fff" : "#fafafa",
    }}
  >
    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
      <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
        <Typography variant="caption" color="text.secondary" fontWeight={600}>
          #{index + 1}
        </Typography>
        <Chip label={sch.schNo || "N/A"} size="small" variant="outlined" color="primary" />
      </Box>
      <Box sx={{ display: "flex", gap: 0.5 }}>
        <Tooltip title="Corrections">
          <IconButton size="small" color="info" onClick={() => onViewCorrections(sch, taskProjectId)}>
            <Person fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Edit">
          <IconButton size="small" color="primary" onClick={() => onEdit(sch)}>
            <Edit fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Delete">
          <IconButton size="small" color="error" onClick={() => onDelete(sch.schId, taskId)}>
            <Delete fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>
    </Box>
    <Divider sx={{ mb: 1.5 }} />
    <Stack spacing={0.8}>
      <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
        <TaskIcon fontSize="small" color="primary" sx={{ mt: 0.2, flexShrink: 0 }} />
        <Box>
          <Typography variant="caption" color="text.secondary">Task Name</Typography>
          <Typography variant="body2" fontWeight={500}>
            {sch.taskName || taskName || `Task ${taskId}`}
          </Typography>
        </Box>
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="caption" color="text.secondary">Project</Typography>
          <Typography variant="body2">{sch.projectName}</Typography>
        </Box>
        <Box>
          <Typography variant="caption" color="text.secondary">Schedule Date</Typography>
          <Typography variant="body2">{formatDate(sch.schDate)}</Typography>
        </Box>
      </Box>
      <Box>
        <Typography variant="caption" color="text.secondary">Period</Typography>
        <Typography variant="body2">
          {formatDate(sch.schStartDate)} → {formatDate(sch.schEndDate)}
        </Typography>
      </Box>
      <Box>
        <Typography variant="caption" color="text.secondary">Est. Time</Typography>
        {sch.taskDates.length > 0 ? (
          <Tooltip title={`Latest correction: ${sch.taskDates[0]?.taskWorkDate || ""}`}>
            <Typography variant="body2" sx={{ color: "#1976d2", fontWeight: 500 }}>
              {formatTimeTo12Hour(sch.taskDates[0]?.taskStartTime || "")} –{" "}
              {formatTimeTo12Hour(sch.taskDates[0]?.taskEndTime || "")}
            </Typography>
          </Tooltip>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {formatTimeTo12Hour(sch.schEstStartTime)} –{" "}
            {formatTimeTo12Hour(sch.schEstEndTime)}
          </Typography>
        )}
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "center", pt: 0.5 }}>
        <Box sx={{ display: "flex", gap: 0.5, alignItems: "center" }}>
          <Typography variant="caption" color="text.secondary">Duration:</Typography>
          <Chip
            label={formatDuration(
              calculateDurationFromTimes(
                sch.taskDates.length > 0 ? sch.taskDates[0]?.taskStartTime : sch.schEstStartTime,
                sch.taskDates.length > 0 ? sch.taskDates[0]?.taskEndTime : sch.schEstEndTime
              ) || (sch.taskSchDuration ? sch.taskSchDuration * 60 : 0)
            )}
            size="small"
            variant="outlined"
          />
        </Box>
        <Box sx={{ display: "flex", gap: 0.5, alignItems: "center" }}>
          <Typography variant="caption" color="text.secondary">Plan:</Typography>
          {getPlanTypeChip(sch.planType)}
        </Box>
        <Box sx={{ display: "flex", gap: 0.5, alignItems: "center" }}>
          <Typography variant="caption" color="text.secondary">Status:</Typography>
          {getStatusChip(sch.schStatus)}
        </Box>
      </Box>
    </Stack>
  </Paper>
);

// ─── ExpandedSchedulesComponent ───────────────────────────────────────────────

const ExpandedSchedulesComponent: React.FC<{
  taskId: number;
  taskName?: string;
  taskTypeName?: string;
  taskProjectId: number | null;
  schedulePlans: schedulePlanDropdown[];
  allProjects: Array<{ id: number; name: string }>;
  onCreateSchedule: (taskId: number) => void;
  onEditSchedule: (s: ScheduleDisplay) => void;
  onViewCorrections: (s: ScheduleDisplay, taskProjectId: number | null) => void;
  onDeleteSchedule: (id: number, taskId: number) => void;
  formatDate: (d: string) => string;
  formatTimeTo12Hour: (t: string) => string;
  getPlanTypeChip: (p: string) => React.ReactNode;
  getStatusChip: (s: number) => React.ReactNode;
  appliedEmployeeId?: number | "ALL";
  projectEmpSchedules?: any[];
  appliedFromDate?: string | null;
  appliedToDate?: string | null;
  projectSchedules?: any[];
}> = ({
  taskId, taskName, taskTypeName, taskProjectId,
  schedulePlans, allProjects,
  onCreateSchedule, onEditSchedule, onViewCorrections, onDeleteSchedule,
  formatDate, formatTimeTo12Hour, getPlanTypeChip, getStatusChip,
  appliedEmployeeId, projectEmpSchedules,
  appliedFromDate,
  appliedToDate,
  projectSchedules,
}) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

  const [schedules, setSchedules] = useState<ScheduleDisplay[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<ScheduleFilterTab>("ALL");
  const [extensionsDialogOpen, setExtensionsDialogOpen] = useState(false);
  const [extensionsData, setExtensionsData] = useState<any[]>([]);
  const [selectedScheduleForExtensions, setSelectedScheduleForExtensions] = useState<any>(null);
  const mountedRef = useRef(true);

  const handleViewExtensions = async (schedule: any) => {
    setSelectedScheduleForExtensions(schedule);
    setLoading(true);
    try {
      const data = await getScheduleExtensions(schedule.schId);
      setExtensionsData(data || []);
    } catch (e) {
      console.error(e);
      setExtensionsData([]);
    } finally {
      setLoading(false);
      setExtensionsDialogOpen(true);
    }
  };

  const resolveProjectName = useCallback(
    (pid: number | null | undefined, apiName: string | null | undefined): string => {
      if (apiName?.trim()) return apiName.trim();
      const id = pid != null ? Number(pid) : null;
      if (id) {
        const f = allProjects.find(p => p.id === id);
        if (f) return f.name;
      }
      if (taskProjectId) {
        const f = allProjects.find(p => p.id === taskProjectId);
        if (f) return f.name;
      }
      return "No Project";
    },
    [allProjects, taskProjectId],
  );

  const getPlanTypeFromId = useCallback(
    (planId: number): string =>
      schedulePlans.find(p => p?.value === planId)?.label || "",
    [schedulePlans],
  );

  const fetchSchedules = useCallback(async (forceRefresh: boolean = false) => {
    if (!taskId) return;

    const preloadedList: any[] = projectSchedules && projectSchedules.length > 0 ? projectSchedules : [];
    const preloadedForTask = preloadedList.filter(
      (ps: any) => Number(ps.taskId || ps.Task_Id) === Number(taskId)
    );

    const buildSchedulesDisplay = (rawList: any[], masterSchedules: any[]) => {
      const pSchById = new Map<number, any>();
      const empCounts: Record<number, number> = {};
      const targetSchIds = new Set<number>();
      for (let i = 0; i < rawList.length; i++) {
        const sId = Number(rawList[i]?.Sch_Id || rawList[i]?.schId);
        if (sId) targetSchIds.add(sId);
      }

      if (projectEmpSchedules && projectEmpSchedules.length > 0 && targetSchIds.size > 0) {
        const schEmpMap = new Map<number, Set<number>>();
        for (let i = 0; i < projectEmpSchedules.length; i++) {
          const emp = projectEmpSchedules[i];
          const sId = Number(emp.Sch_Id ?? emp.sch_id ?? emp.schId);
          if (!sId || !targetSchIds.has(sId)) continue;
          const eId = Number(emp.Emp_Id ?? emp.emp_id ?? emp.empId);
          if (eId) {
            let empSet = schEmpMap.get(sId);
            if (!empSet) {
              empSet = new Set();
              schEmpMap.set(sId, empSet);
            }
            empSet.add(eId);
          }
        }
        schEmpMap.forEach((empSet, sId) => {
          empCounts[sId] = empSet.size;
        });
      }

      for (let i = 0; i < masterSchedules.length; i++) {
        const ps = masterSchedules[i];
        const sId = Number(ps.schId || ps.Sch_Id);
        if (sId && targetSchIds.has(sId)) {
          pSchById.set(sId, ps);
          if (empCounts[sId] === undefined) {
            empCounts[sId] = ps.empCount || 0;
          }
        }
      }

      return (rawList || []).map((s: any) => {
        const pid =
          s?.Project_Id != null ? Number(s.Project_Id) :
            s?.project_id != null ? Number(s.project_id) : null;

        const planId = Number(s?.Sch_Plan_Id || s?.sch_Plan_Id || s?.schPlanId) || 0;
        const taskDates = Array.isArray(s?.taskDates) ? s.taskDates : [];

        const rawSchNo =
          s?.Sch_No ??
          s?.sch_No ??
          s?.schNo ??
          s?.SCH_NO ??
          "";
        const schNo =
          typeof rawSchNo === "string" && rawSchNo.trim() !== ""
            ? rawSchNo.trim()
            : `SCH-${s?.Sch_Id ?? s?.sch_Id ?? "?"}`;

        const rawPlanType =
          s?.Plan_Type ??
          s?.plan_Type ??
          s?.planType ??
          s?.PLAN_TYPE ??
          "";
        const planType =
          typeof rawPlanType === "string" &&
            rawPlanType.trim() !== "" &&
            isNaN(Number(rawPlanType))
            ? rawPlanType.trim()
            : getPlanTypeFromId(planId);

        const schId = Number(s?.Sch_Id || s?.schId) || 0;

        // O(1) lookup of full schedule from projectSchedules for fallback data
        const pSch = pSchById.get(schId);

        // Get schType from pSch or raw data
        const rawSchType =
          pSch?.schType   ?? pSch?.Sch_Type ??
          s?.Sch_Type     ?? s?.schType     ??
          s?.Sch_Type_Id  ?? s?.schTypeId   ?? null;
        let schType =
          rawSchType != null && rawSchType !== "" && !isNaN(Number(rawSchType))
            ? Number(rawSchType)
            : undefined;
        if (!schType) {
          if (Number(planId) === 5 || Number(planId) === 0) schType = 1;
          else if (planId > 0) schType = 2;
        }

        // Normalise taskDates
        const normalisedTaskDates = (taskDates || []).map((td: any) => {
          let workDate = td.taskWorkDate || td.Task_Work_Date || td.task_work_date || '';
          if (workDate && workDate.includes('T')) workDate = workDate.split('T')[0];
          return {
            aId: td.aId ?? td.A_Id ?? td.a_id,
            schId: td.schId ?? td.Sch_Id ?? td.sch_id,
            taskWorkDate: workDate,
            taskStartTime: td.taskStartTime ?? td.Task_Start_Time ?? td.task_start_time ?? "",
            taskEndTime: td.taskEndTime ?? td.Task_End_Time ?? td.task_end_time ?? "",
            remarks: td.remarks ?? td.Remarks ?? "",
            assignedBy: td.assignedBy ?? td.Assigned_By ?? "",
            taskStatus: td.taskStatus ?? td.Task_Status ?? "",
            taskDateId: td.taskDateId ?? td.Task_Date_Id ?? 0,
          };
        });

        // CRITICAL: If taskDates from task-filtered API is empty, use data from the full projectSchedule (pSch)
        const finalTaskDates = normalisedTaskDates.length > 0
          ? normalisedTaskDates
          : (pSch?.taskDates || []).map((td: any) => {
              let workDate = td.taskWorkDate || td.Task_Work_Date || td.task_work_date || '';
              if (workDate && workDate.includes('T')) workDate = workDate.split('T')[0];
              return {
                aId: td.aId ?? td.A_Id ?? td.a_id,
                schId: td.schId ?? td.Sch_Id ?? td.sch_id,
                taskWorkDate: workDate,
                taskStartTime: td.taskStartTime ?? td.Task_Start_Time ?? td.task_start_time ?? "",
                taskEndTime: td.taskEndTime ?? td.Task_End_Time ?? td.task_end_time ?? "",
                remarks: td.remarks ?? td.Remarks ?? "",
                assignedBy: td.assignedBy ?? td.Assigned_By ?? "",
                taskStatus: td.taskStatus ?? td.Task_Status ?? "",
                taskDateId: td.taskDateId ?? td.Task_Date_Id ?? 0,
              };
            });

        // Get planDetails with pSch fallback
        let planDetailsArray: any[] = [];
        if (s?.planDetails && Array.isArray(s.planDetails)) {
          planDetailsArray = s.planDetails;
        } else if (s?.Plan_Details && Array.isArray(s.Plan_Details)) {
          planDetailsArray = s.Plan_Details;
        } else if (s?.plan_details && Array.isArray(s.plan_details)) {
          planDetailsArray = s.plan_details;
        }
        // CRITICAL: If planDetails from task-filtered API is empty, use data from the full projectSchedule (pSch)
        if (planDetailsArray.length === 0 && pSch?.planDetails && Array.isArray(pSch.planDetails) && pSch.planDetails.length > 0) {
          planDetailsArray = pSch.planDetails;
        }

        // Extract selectedDays from planDetails
        let selectedDaysArray: number[] = [];
        if (planDetailsArray && planDetailsArray.length > 0) {
          selectedDaysArray = planDetailsArray
            .map((pd: any) => pd.planDay)
            .filter((d: any) => d !== null && d !== undefined)
            .map((d: any) => Number(d));
        }

        return {
          schId,
          schNo,
          schDate: s?.Sch_Date || s?.schDate || new Date().toISOString(),
          taskId: Number(s?.Task_Id || s?.taskId) || taskId,
          taskName: s?.Task_Name || s?.taskName || taskName || `Task ${taskId}`,
          taskTypeId: Number(s?.Task_Type_Id || s?.TaskTypeId || s?.taskTypeId) || 0,
          taskType: taskTypeName || s?.Task_Type || s?.taskType || "",
          schTypeId: Number(s?.Sch_Type_Id) || 0,
          schPlanId: planId,
          schFirstStartDate: s?.Sch_First_Start_Date || s?.schFirstStartDate || pSch?.Sch_First_Start_Date || pSch?.schFirstStartDate || null,
          schFirstEndDate: s?.Sch_First_End_Date || s?.schFirstEndDate || pSch?.Sch_First_End_Date || pSch?.schFirstEndDate || null,
          hasExtension: s?.Has_Extension || s?.hasExtension || pSch?.Has_Extension || pSch?.hasExtension || 0,
          extensionsData: s?.extensions || s?.Extensions || s?.extensionsData || pSch?.extensions || pSch?.Extensions || pSch?.extensionsData || [],
          schStartDate: s?.Sch_Start_Date || s?.schStartDate || new Date().toISOString(),
          schEndDate: s?.Sch_End_Date || s?.schEndDate || new Date().toISOString(),
          taskSchTimerBased: s?.Task_Sch_Timer_Based || s?.taskSchTimerBased ? 1 : 0,
          schEstStartTime: s?.Sch_Est_Start_Time || s?.schEstStartTime || "09:00",
          schEstEndTime: s?.Sch_Est_End_Time || s?.schEstEndTime || "18:00",
          taskSchDuration: Number(s?.Task_Sch_Duaration || s?.taskSchDuration) || 0,
          schStatus: Number(s?.Sch_Status || s?.schStatus) || 1,
          Project_Id: pid,
          projectName: resolveProjectName(
            pid,
            s?.Project_Name ?? s?.projectName ?? s?.project_name ?? null,
          ),
          planType,
          taskDatesCount: finalTaskDates.length || Number(s?.Task_Sch_Dates) || 0,
          taskDates: finalTaskDates,
          planDetails: planDetailsArray,
          selectedDays: selectedDaysArray,
          entryBy: Number(s?.Entry_By || s?.entryBy) || 0,
          entryDate: s?.Entry_Date || s?.entryDate || new Date().toISOString(),
          updateBy: s?.Update_By != null ? Number(s.Update_By) : s?.updateBy != null ? Number(s.updateBy) : null,
          updateDate: s?.Update_Date || s?.updateDate || null,
          schType,
          empCount: empCounts[schId] || 0,
        };
      });
    };

    const hasPreloadedFullSchedules =
      !forceRefresh &&
      preloadedForTask.length > 0 &&
      preloadedForTask.every((ps: any) => Array.isArray(ps?.taskDates));

    if (!forceRefresh && preloadedList.length > 0) {
      setSchedules(buildSchedulesDisplay(preloadedForTask, preloadedList));
      // When full schedule objects (including taskDates/planDetails) are already preloaded in memory,
      // skip the redundant per-task network request so the schedule table renders instantly at 0ms.
      if (hasPreloadedFullSchedules) {
        setLoading(false);
        return;
      }
    } else {
      setLoading(true);
    }

    try {
      const raw = await getCachedTaskSchedules(taskId, forceRefresh);
      if (!mountedRef.current) return;

      // Use pre-fetched project schedules if available, else fetch fallback once
      let projectSchedulesList: any[] = preloadedList;
      if (projectSchedulesList.length === 0) {
        try {
          const psRes = await getprojectschedule(1, 1000, "Sch_Id", "DESC");
          projectSchedulesList = psRes?.data || [];
        } catch (e) {
          console.error("Failed to fetch project schedules for schType", e);
        }
      }

      setSchedules(buildSchedulesDisplay(raw || [], projectSchedulesList));
    } catch (err) {
      console.error(`fetchSchedules error (taskId=${taskId}):`, err);
      if (mountedRef.current) toast.error("Failed to load schedules");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [taskId, taskName, taskTypeName, getPlanTypeFromId, resolveProjectName, projectEmpSchedules, projectSchedules]);

  useEffect(() => {
    mountedRef.current = true;
    fetchSchedules(false);
    return () => { mountedRef.current = false; };
  }, [fetchSchedules]);

  const baseFilteredSchedules = useMemo(() => {
    let result = schedules;
    if (appliedEmployeeId && appliedEmployeeId !== "ALL") {
      const targetEmpId = Number(appliedEmployeeId);
      const assignedSchIds = new Set<number>();
      for (let i = 0; i < (projectEmpSchedules || []).length; i++) {
        const emp = projectEmpSchedules![i];
        if (Number(emp.Emp_Id ?? emp.empId) === targetEmpId) {
          const sId = Number(emp.Sch_Id ?? emp.schId);
          if (sId) assignedSchIds.add(sId);
        }
      }
      result = result.filter(s => assignedSchIds.has(Number(s.schId)));
    }
    if (appliedFromDate || appliedToDate) {
      result = result.filter(s => isScheduleInDateRange(s, appliedFromDate, appliedToDate));
    }
    return result;
  }, [schedules, appliedEmployeeId, projectEmpSchedules, appliedFromDate, appliedToDate]);

  const filteredSchedules = useMemo(() => {
    const result = baseFilteredSchedules.filter(s => matchesTab(s.planType, activeTab));
    return [...result].sort((a, b) => (a.schId || 0) - (b.schId || 0));
  }, [baseFilteredSchedules, activeTab]);

  const tabCounts = useMemo(() => {
    const counts = {
      ALL: baseFilteredSchedules.length,
      WEEKLY: 0,
      MONTHLY: 0,
      DAY: 0,
      SPECIFIC_DAY: 0,
      TIME_BASED: 0,
    };
    for (let i = 0; i < baseFilteredSchedules.length; i++) {
      const pt = baseFilteredSchedules[i].planType;
      if (matchesTab(pt, "WEEKLY")) counts.WEEKLY++;
      if (matchesTab(pt, "MONTHLY")) counts.MONTHLY++;
      if (matchesTab(pt, "DAY")) counts.DAY++;
      if (matchesTab(pt, "SPECIFIC_DAY")) counts.SPECIFIC_DAY++;
      if (matchesTab(pt, "TIME_BASED")) counts.TIME_BASED++;
    }
    return counts;
  }, [baseFilteredSchedules]);

  const scheduleColumns = useMemo<Column[]>(() => [
    {
      isVisible: 0, ColumnHeader: "Task Dates", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        const n = r.taskDatesCount || r.taskDates?.length || 0;
        return <span style={{ fontWeight: n > 0 ? 600 : 400, color: n > 0 ? "#1976d2" : "#666" }}>{n}</span>;
      },
    },
    { Field_Name: "schNo", Fied_Data: "string", ColumnHeader: "Schedule No.", align: "left", verticalAlign: "center", isVisible: 1 },
    {
      isVisible: 1, ColumnHeader: "Schedule Date", align: "left" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        return <span>{formatDateToDDMMYYYY(r.schDate)}</span>;
      },
    },
    { Field_Name: "projectName", Fied_Data: "string", ColumnHeader: "Project Name", align: "left", verticalAlign: "center", isVisible: 0 },
    { Field_Name: "taskType", Fied_Data: "string", ColumnHeader: "Task Type", align: "left", verticalAlign: "center", isVisible: 0 },
    { Field_Name: "taskName", Fied_Data: "string", ColumnHeader: "Task Name", align: "left", verticalAlign: "center", isVisible: 0 },
    {
      isVisible: 1, ColumnHeader: "Sch First Start Date", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as any;
        const val = r.schFirstStartDate || r.Sch_First_Start_Date || (r as any).sch_first_start_date;
        if (!val || val === "null" || String(val).startsWith("1970") || String(val).startsWith("1900")) return <span></span>;
        const formatted = formatDateToDDMMYYYY(val);
        return <span>{formatted === "-" ? "" : formatted}</span>;
      },
    },
    {
      isVisible: 1, ColumnHeader: "Sch First End Date", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as any;
        const val = r.schFirstEndDate || r.Sch_First_End_Date || (r as any).sch_first_end_date;
        if (!val || val === "null" || String(val).startsWith("1970") || String(val).startsWith("1900")) return <span></span>;
        const formatted = formatDateToDDMMYYYY(val);
        return <span>{formatted === "-" ? "" : formatted}</span>;
      },
    },
    {
      isVisible: 1, ColumnHeader: "Schedule Type", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        return getScheduleTypeChip(r.schType);
      },
    },
    {
      isVisible: 1, ColumnHeader: "Plan Type", align: "left" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        return <span>{r.planType || "—"}</span>;
      },
    },
    {
      isVisible: 1, ColumnHeader: "Schedule Period", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        return (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "1px" }}>
            <span>{formatDateToDDMMYYYY(r.schStartDate)}</span>
            <span>{formatDateToDDMMYYYY(r.schEndDate)}</span>
          </div>
        );
      },
    },
    {
      isVisible: 1, ColumnHeader: "Est. Time", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        const latestTaskDate = getLatestTaskDate(r.taskDates);
        if (latestTaskDate) {
          return (
            <Tooltip title={`Latest correction: ${latestTaskDate.taskWorkDate}`}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", color: "#1976d2", fontWeight: 600, gap: "1px" }}>
                <span>{formatTimeTo12Hour(latestTaskDate.taskStartTime || "")}</span>
                <span>{formatTimeTo12Hour(latestTaskDate.taskEndTime || "")}</span>
              </div>
            </Tooltip>
          );
        }
        return (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", color: "#666", gap: "1px" }}>
            <span>{formatTimeTo12Hour(r.schEstStartTime)}</span>
            <span>{formatTimeTo12Hour(r.schEstEndTime)}</span>
          </div>
        );
      },
    },
    {
      isVisible: 1, ColumnHeader: "Duration", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        let startT = r.schEstStartTime;
        let endT = r.schEstEndTime;
        const latestTaskDate = getLatestTaskDate(r.taskDates);
        if (latestTaskDate) {
          startT = latestTaskDate.taskStartTime || startT;
          endT = latestTaskDate.taskEndTime || endT;
        }
        const calculatedHours = calcDurationHours(startT, endT);
        return <span>{formatDurationString(calculatedHours)}</span>;
      },
    },
    {
      isVisible: 1, ColumnHeader: "Status", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        return getStatusChip(r.schStatus);
      },
    },
    {
      isVisible: 1, ColumnHeader: "Timer Based", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        return <span>{r.taskSchTimerBased === 1 ? "Yes" : "No"}</span>;
      },
    },
    {
      isVisible: 1, ColumnHeader: "Staff", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        const count = r.empCount || 0;
        return <span style={{ fontWeight: count > 0 ? 600 : 400, color: count > 0 ? "#1976d2" : "#666" }}>{count}</span>;
      },
    },
    {
      isVisible: 1, ColumnHeader: "Extended", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as any;
        return (
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
            {r.hasExtension === 1 ? (
              <Tooltip title="View Extension History">
                <IconButton size="small" color="primary" onClick={() => handleViewExtensions(r)}>
                  <History fontSize="small" />
                </IconButton>
              </Tooltip>
            ) : (
              <span style={{ color: "#999" }}>No</span>
            )}
          </div>
        );
      },
    },
    {
      isVisible: 1, ColumnHeader: "Actions", align: "center" as const, isCustomCell: true,
      Cell: ({ row }: { row: Record<string, unknown> }) => {
        const r = row as unknown as ScheduleDisplay;
        return (
          <Box display="flex" justifyContent="center" sx={{ px: 0.5, gap: "2px" }}>
            <Tooltip title="View Corrections">
              <IconButton onClick={() => onViewCorrections(r, taskProjectId)} color="info" size="small" sx={{ p: "2px" }}>
                <Person fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Edit Schedule">
              <IconButton onClick={() => onEditSchedule(r)} color="primary" size="small" sx={{ p: "2px" }}>
                <Edit fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Delete Schedule">
              <IconButton onClick={() => onDeleteSchedule(r.schId, taskId)} color="error" size="small" sx={{ p: "2px" }}>
                <Delete fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
        );
      },
    },
  ], [formatTimeTo12Hour, getStatusChip, onViewCorrections, taskProjectId, onEditSchedule, onDeleteSchedule, taskId]);

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", p: 4, minHeight: 120 }}>
        <CircularProgress size={32} />
        <Typography variant="body2" sx={{ ml: 2, color: "#666" }}>Loading schedules…</Typography>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        p: 0,
        backgroundColor: "#f8fafc",
        width: "100%",
        boxSizing: "border-box",
        overflowX: "auto",
      }}
    >
      {/* Header */}
      <Box
        sx={{
          display: "flex",
          alignItems: { xs: "flex-start", sm: "center" },
          flexDirection: { xs: "column", sm: "row" },
          mb: 1, gap: 1,
          px: 2,
          pt: 1,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <ScheduleIcon sx={{ color: "#1976d2" }} />
          <Typography
            variant="subtitle1" fontWeight={600} color="#1976d2"
            sx={{ fontSize: { xs: "0.85rem", sm: "1rem" } }}
          >
            Schedules —
          </Typography>
          <Chip
            label={`${filteredSchedules.length} schedule${filteredSchedules.length !== 1 ? "s" : ""}`}
            size="small"
            sx={{ backgroundColor: "#e3f2fd" }}
          />
        </Box>
        <Box sx={{ display: "flex", gap: 1, ml: { xs: 0, sm: "auto" } }}>
          <Button size="small" startIcon={<Refresh />} onClick={() => fetchSchedules(true)} disabled={loading}>
            Refresh
          </Button>
          <Button
            size="small" variant="contained" startIcon={<AddIcon />}
            onClick={() => onCreateSchedule(taskId)} disabled={loading}
            sx={{ backgroundColor: "#c99f65", "&:hover": { backgroundColor: "#b88a4f" }, whiteSpace: "nowrap" }}
          >
            Add Schedule
          </Button>
        </Box>
      </Box>

      {/* Filter Tabs */}
      <Box
        sx={{
          borderBottom: "1px solid #e0e0e0",
          mb: 1,
          backgroundColor: "#fff",
          borderRadius: "4px 4px 0 0",
        }}
      >
        <Tabs
          value={activeTab}
          onChange={(_e, newVal: ScheduleFilterTab) => setActiveTab(newVal)}
          textColor="primary"
          indicatorColor="primary"
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            minHeight: 40,
            mb: "-1px",
            px: 1,
            "& .MuiTabs-indicator": { display: "none" },
            "& .MuiTab-root": {
              minHeight: 40,
              minWidth: "auto",
              fontSize: "0.78rem",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              px: 0,
              py: 0.5,
              mr: 2.5,
              color: "text.secondary",
              borderBottom: "2px solid transparent",
              transition: "color 0.2s, border-color 0.2s",
              "&:last-child": { mr: 0 },
              "&.Mui-selected": {
                color: "#1976d2 !important",
                borderBottom: "2px solid #1976d2 !important",
              },
            },
          }}
        >
          {(["ALL", "WEEKLY", "MONTHLY", "DAY", "SPECIFIC_DAY", "TIME_BASED"] as ScheduleFilterTab[]).map((tab) => (
            <Tab
              key={tab}
              value={tab}
              sx={{
                boxSizing: "border-box",
              }}
              label={
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.6 }}>
                  {tab === "SPECIFIC_DAY" ? "SPECIFIC DAY" : tab === "TIME_BASED" ? "TIME BASED" : tab}
                  <Chip
                    label={tabCounts[tab]}
                    size="small"
                    sx={{
                      height: 16,
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      px: 0.3,
                      backgroundColor: activeTab === tab ? "#1976d2" : "#e0e0e0",
                      color: activeTab === tab ? "#fff" : "#555",
                      "& .MuiChip-label": { px: 0.6 },
                    }}
                  />
                </Box>
              }
            />
          ))}
        </Tabs>

        {activeTab !== "ALL" && (
          <Box sx={{ px: 1, pb: 0.5, pt: 0.2 }}>
            <Typography variant="caption" color="text.secondary">
              Schedule Type:{" "}
              <Typography component="span" variant="caption" fontWeight={700} color="text.primary">
                {activeTab === "DAY"
                  ? "Day"
                  : activeTab === "WEEKLY"
                    ? "Weekly"
                    : activeTab === "MONTHLY"
                      ? "Monthly"
                      : activeTab === "TIME_BASED"
                        ? "Time Based"
                        : "Specific Day"}
              </Typography>
              &emsp;
              <Typography component="span" variant="caption" color="text.secondary">
                Showing: {filteredSchedules.length} / Total: {schedules.length}
              </Typography>
            </Typography>
          </Box>
        )}
      </Box>

      {filteredSchedules.length === 0 ? (
        <Alert severity="info" sx={{ mx: 0, mb: 0 }}>
          {schedules.length === 0
            ? `No schedules found for this task. Click "Add Schedule" to create one.`
            : `No ${activeTab === "ALL" ? "" : activeTab.toLowerCase() + " "}schedules found. Try another filter or add a new schedule.`}
        </Alert>
      ) : isMobile ? (
        <Box sx={{ px: 0.5, pb: 0.5 }}>
          {filteredSchedules.map((sch, idx) => (
            <ScheduleCard
              key={sch.schId || idx}
              sch={sch} index={idx} taskId={taskId} taskName={taskName}
              taskProjectId={taskProjectId}
              onEdit={onEditSchedule}
              onViewCorrections={onViewCorrections}
              onDelete={onDeleteSchedule}
              formatDate={formatDate} formatTimeTo12Hour={formatTimeTo12Hour}
              getPlanTypeChip={getPlanTypeChip} getStatusChip={getStatusChip}
            />
          ))}
        </Box>
      ) : (
        <>
        <Box sx={{ width: "100%", overflowX: "auto" }}>
          <FilterableTable
            EnableSerialNumber
            dataArray={filteredSchedules as any[]}
            tableProps={{
              sx: {
                minWidth: "100%",
                "& .MuiTableHead-root .MuiTableCell-root": {
                  fontSize: "0.78rem", fontWeight: 600, padding: "4px 6px",
                  backgroundColor: "#f8f9fa", borderBottom: "2px solid #e0e0e0",
                  whiteSpace: "nowrap"
                },
                "& .MuiTableBody-root .MuiTableCell-root": {
                  fontSize: "0.78rem", fontWeight: 600, padding: "4px 6px", borderBottom: "1px solid #f0f0f0",
                  whiteSpace: "nowrap"
                },
                "& .MuiTableBody-root .MuiTableRow-root:hover": { backgroundColor: "#f9f9f9" }
              }
            }}
            paginationProps={{
              sx: {
                "& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows": { fontSize: "0.875rem" }
              }
            }}
            columns={scheduleColumns}
          />
        </Box>

      <Dialog open={extensionsDialogOpen} onClose={() => setExtensionsDialogOpen(false)} maxWidth="lg" fullWidth>
        <DialogTitle sx={{ borderBottom: '1px solid #eee' }}>Extension Details</DialogTitle>
        <DialogContent sx={{ p: 0 }}>
          <TableContainer>
            <Table size="small" sx={{ minWidth: 800 }}>
              <TableHead sx={{ backgroundColor: '#f5f5f5' }}>
                <TableRow>
                  <TableCell sx={{ py: 2 }}><strong>Schedule No.</strong></TableCell>
                  <TableCell sx={{ py: 2 }}><strong>Schedule Date</strong></TableCell>
                  <TableCell sx={{ py: 2 }}><strong>Extended Start Date</strong></TableCell>
                  <TableCell sx={{ py: 2 }}><strong>Extended End Date</strong></TableCell>
                  <TableCell sx={{ py: 2 }}><strong>Est. Time</strong></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {extensionsData.length > 0 ? (
                  extensionsData.map((ext, idx) => (
                    <TableRow key={idx} hover>
                      <TableCell>{selectedScheduleForExtensions?.schNo}</TableCell>
                      <TableCell>{formatDateToDDMMYYYY(selectedScheduleForExtensions?.schDate || "")}</TableCell>
                      <TableCell>{formatDateToDDMMYYYY(ext.Sch_EX_Start_Date || (ext as any).sch_ex_start_date)}</TableCell>
                      <TableCell>{formatDateToDDMMYYYY(ext.Sch_EX_End_Date || (ext as any).sch_ex_end_date)}</TableCell>
                      <TableCell>
                        <span style={{ color: "#666" }}>
                          {formatTimeTo12Hour(ext.Sch_Est_Start_Time || (ext as any).sch_est_start_time)} - {formatTimeTo12Hour(ext.Sch_Est_End_Time || (ext as any).sch_est_end_time)}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 4, color: "#666" }}>
                      No extension history found
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions sx={{ borderTop: '1px solid #eee', p: 2 }}>
          <Button onClick={() => setExtensionsDialogOpen(false)} variant="outlined">
            Close
          </Button>
        </DialogActions>
      </Dialog>
      </>
      )}
    </Box>
  );
};

// ─── TaskExpandedComponent (for Tasks under Task Type) ─────────────────────────────
let taskGroupsCache: taskgroupDropdown[] | null = null;
let taskGroupsPromise: Promise<taskgroupDropdown[]> | null = null;
let taskGroupsCacheToken: string | null = null;

const getCachedTaskGroups = async (parentTaskTypes?: tasktypeData[]): Promise<taskgroupDropdown[]> => {
  if (parentTaskTypes && parentTaskTypes.length > 0) {
    return parentTaskTypes.map(t => ({
      Task_Type_Id: Number(t.Task_Type_Id),
      Task_Type: String(t.Task_Type || "").trim(),
      Project_Id: t.Project_Id != null ? Number(t.Project_Id) : undefined,
    }));
  }
  const token = typeof window !== "undefined" ? window.localStorage?.getItem("token") : null;
  if (token !== taskGroupsCacheToken) {
    taskGroupsCacheToken = token;
    taskGroupsCache = null;
    taskGroupsPromise = null;
  }
  if (taskGroupsCache) return taskGroupsCache;
  if (taskGroupsPromise) return taskGroupsPromise;
  taskGroupsPromise = getAllTaskGroups()
    .then(res => {
      taskGroupsCache = res || [];
      return taskGroupsCache;
    })
    .catch(() => {
      taskGroupsPromise = null;
      return [];
    });
  return taskGroupsPromise;
};

const TaskExpandedComponent: React.FC<{
  taskTypeId: number;
  taskTypeName: string;
  projectId: number | null;
  projectName: string;
  appliedTaskId?: number | "ALL";
  onDataChange?: () => void | Promise<void>;
  onOptimisticScheduleEmpUpdate?: (schId: number, empIds: number[]) => void;
  appliedEmployeeId?: number | "ALL";
  projectEmpSchedules?: any[];
  projectSchedules?: any[];
  appliedFromDate?: string | null;
  appliedToDate?: string | null;
  parentTasks?: any[];
  parentProjects?: any[];
  parentTaskTypes?: tasktypeData[];
}> = ({ taskTypeId, projectId, projectName, appliedTaskId = "ALL", onDataChange, onOptimisticScheduleEmpUpdate, appliedEmployeeId, projectEmpSchedules, projectSchedules, appliedFromDate, appliedToDate, parentTasks, parentProjects, parentTaskTypes }) => {
  const [tasks, setTasks] = useState<TaskDisplay[]>([]);
  const [taskGroups, setTaskGroups] = useState<taskgroupDropdown[]>([]);
  const [taskProjects, setTaskProjects] = useState<TaskProjectDropdown[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedTasks, setExpandedTasks] = useState<Record<number, boolean>>({});
  const [expandedRefreshKeys, setExpandedRefreshKeys] = useState<Record<number, number>>({});

  // Schedule dialog
  const [scheduleObj, setScheduleObj] = useState<projectscheduleCreateInput>(emptyprojectschedule);
  const [selectedScheduleId, setSelectedScheduleId] = useState<number | null>(null);
  const [scheduleDialogType, setScheduleDialogType] = useState<"create" | "edit" | "view" | "delete" | null>(null);
  const [selectedTaskForSch, setSelectedTaskForSch] = useState<number | null>(null);

  // Task dialog
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [taskDialogType, setTaskDialogType] = useState<"create" | "edit" | "delete">("create");
  const [selectedTask, setSelectedTask] = useState<TaskDisplay | null>(null);
  const [taskObj, setTaskObj] = useState<taskCreateInput>({
    Task_Name: "", Task_Desc: null, Task_Type_Id: taskTypeId, Project_Id: projectId,
    Paramet_Ids: [], Paramet_Data_Types: [], Para_Display_Names: [], Created_By: 1,
  });

  // AssignTask dialog
  const [assignTaskOpen, setAssignTaskOpen] = useState(false);
  const [assignTaskLoading, setAssignTaskLoading] = useState(false);
  const [correctionData, setCorrectionData] = useState<any>(null);

  // Dropdowns
  const [scheduleProjects, setScheduleProjects] = useState<ScheduleProjectDropdown[]>([]);
  const [filteredTasks, setFilteredTasks] = useState<taskDropdown[]>([]);
  const [parameterOptions, setParameterOptions] = useState<ParameterDropdown[]>([]);
  const [schedulePlans, setSchedulePlans] = useState<schedulePlanDropdown[]>([]);
  const [taskTypes, setTaskTypes] = useState<taskTypeDropdown[]>([]);
  const [loadingDropdowns, setLoadingDropdowns] = useState(false);

  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  // ── Merged project list ───────────────────────────────────────────────────
  const allProjects = useMemo<Array<{ id: number; name: string }>>(() => {
    const map = new Map<number, string>();
    (taskProjects || []).forEach((p: any) => {
      if (p?.Project_Id) map.set(Number(p.Project_Id), p.Project_Name || "Unknown");
    });
    (scheduleProjects || []).forEach((p: any) => {
      const id = p?.Project_Id ?? p?.value ?? p?.id;
      const nm = p?.Project_Name ?? p?.label ?? p?.name;
      if (id && nm) map.set(Number(id), String(nm));
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [taskProjects, scheduleProjects]);

  const toggleTaskExpand = useCallback((taskIdVal: number) => {
    setExpandedTasks(prev => ({ ...prev, [taskIdVal]: !prev[taskIdVal] }));
  }, []);

  const refreshExpanded = useCallback((taskIdVal: number) => {
    setExpandedRefreshKeys(prev => ({ ...prev, [taskIdVal]: (prev[taskIdVal] || 0) + 1 }));
  }, []);

  // ── Fetch tasks filtered by task type ───────────────────────────────────────
  const fetchTasks = useCallback(async (forceRefresh?: boolean) => {
    try {
      setLoading(true);
      setError(null);

      const [tasksData, groupsData, schedulesResult, projectsData] = await Promise.all([
        !forceRefresh && parentTasks && parentTasks.length > 0 ? Promise.resolve(parentTasks) : getTask().catch(() => []),
        getCachedTaskGroups(parentTaskTypes),
        !forceRefresh && projectSchedules && projectSchedules.length > 0
          ? Promise.resolve({ data: projectSchedules })
          : getprojectschedule(1, 1000, "Sch_Id", "DESC").catch(() => ({ data: [] })),
        parentProjects && parentProjects.length > 0 ? Promise.resolve(parentProjects) : getTaskProjects().catch(() => []),
      ]);

      if (!isMounted.current) return;

      setTaskGroups(groupsData);
      setTaskProjects(projectsData);

      const taskGroupMap = new Map(
        (groupsData || []).map((g: taskgroupDropdown) => [Number(g.Task_Type_Id), g.Task_Type])
      );

      const projectMap = new Map(
        (projectsData || []).map((p: TaskProjectDropdown) => [Number(p?.Project_Id), p?.Project_Name])
      );

      const assignedSchIdSet = new Set<number>();
      if (appliedEmployeeId && appliedEmployeeId !== "ALL") {
        (projectEmpSchedules || []).forEach((emp: any) => {
          if (numEq(emp.Emp_Id || emp.empId, appliedEmployeeId)) {
            const sId = Number(emp.Sch_Id || emp.schId);
            if (sId) assignedSchIdSet.add(sId);
          }
        });
      }

      const schedCountMap = new Map<number, number>();
      (schedulesResult?.data || []).forEach((s: any) => {
        const tid = s?.Task_Id || s?.taskId;
        if (appliedEmployeeId && appliedEmployeeId !== "ALL") {
          const schId = Number(s?.Sch_Id || s?.schId);
          if (!assignedSchIdSet.has(schId)) return;
        }
        if (appliedFromDate || appliedToDate) {
          if (!isScheduleInDateRange(s, appliedFromDate, appliedToDate)) return;
        }
        if (tid) schedCountMap.set(Number(tid), (schedCountMap.get(Number(tid)) || 0) + 1);
      });

      const allTasks: TaskDisplay[] = (tasksData || []).map((task: any) => {
        const taskTypeIdVal = task?.Task_Type_Id != null ? Number(task.Task_Type_Id) : null;
        const taskTypeNameVal = taskTypeIdVal ? taskGroupMap.get(taskTypeIdVal) || "" : "";
        const taskIdVal = Number(task?.Task_Id);

        return {
          ...task,
          Task_Id: taskIdVal,
          Task_Type_Id: taskTypeIdVal,
          Project_Id: task?.Project_Id != null ? Number(task.Project_Id) : null,
          Task_Type: taskTypeNameVal,
          Project_Name: task?.Project_Id ? projectMap.get(Number(task.Project_Id)) || "Unknown" : null,
          schedulesCount: schedCountMap.get(taskIdVal) || 0,
          projectName: task?.Project_Id ? projectMap.get(Number(task.Project_Id)) || "Unknown" : "No Project",
          taskTypeName: taskTypeNameVal,
          Paramet_Ids: Array.isArray(task.Paramet_Ids)
            ? task.Paramet_Ids.map(Number)
            : task.Paramet_Id ? [Number(task.Paramet_Id)] : [],
          Paramet_Data_Types: Array.isArray(task.Paramet_Data_Types)
            ? task.Paramet_Data_Types
            : task.Paramet_Data_Type ? [task.Paramet_Data_Type] : [],
          Para_Display_Names: Array.isArray(task.Para_Display_Names)
            ? task.Para_Display_Names
            : task.Para_Display_Name ? [task.Para_Display_Name] : [],
        };
      });

      // Filter by task type
      let filteredTasksResult = allTasks.filter(task =>
        numEq(task.Task_Type_Id, taskTypeId)
      );
      if (appliedTaskId !== "ALL" && appliedTaskId !== undefined) {
        filteredTasksResult = filteredTasksResult.filter(task => numEq(task.Task_Id, appliedTaskId));
      }

      setTasks(filteredTasksResult);
    } catch (err) {
      console.error("fetchTasks error:", err);
      if (isMounted.current) {
        setError("Failed to load tasks");
        toast.error("Failed to load tasks");
      }
    } finally {
      if (isMounted.current) setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskTypeId, appliedEmployeeId, projectEmpSchedules, appliedFromDate, appliedToDate]);

  // ── Fetch dropdowns (reuse parent data; lazy-load parameters only when dialog opens) ──
  const ensureParameterOptions = useCallback(async () => {
    if (parameterOptions.length > 0) return;
    const pd = await getCachedParameterOptions();
    if (isMounted.current) setParameterOptions(pd);
  }, [parameterOptions.length]);

  const fetchDropdownData = useCallback(async () => {
    try {
      const derivedProjects: ScheduleProjectDropdown[] =
        parentProjects && parentProjects.length > 0
          ? parentProjects.map((p: any) => ({
              value: Number(p.Project_Id ?? p.value ?? p.id),
              label: p.Project_Name ?? p.label ?? p.name ?? "",
            }))
          : [];
      const derivedTaskTypes: taskTypeDropdown[] =
        parentTaskTypes && parentTaskTypes.length > 0
          ? parentTaskTypes.map((tt: any) => ({
              Task_Type_Id: Number(tt.Task_Type_Id ?? tt.value ?? tt.Type_Id),
              Task_Type: tt.Task_Type ?? tt.label ?? tt.Type_Name ?? "",
              Project_Id: tt.Project_Id != null ? Number(tt.Project_Id) : null,
            }))
          : [];

      if (derivedProjects.length > 0) setScheduleProjects(derivedProjects);
      if (derivedTaskTypes.length > 0) setTaskTypes(derivedTaskTypes);

      const [spd, pld, std] = await Promise.all([
        derivedProjects.length > 0 ? Promise.resolve(derivedProjects) : getprojectDropdown().catch(() => []),
        getCachedSchedulePlans(),
        derivedTaskTypes.length > 0 ? Promise.resolve(derivedTaskTypes) : gettaskTypeDropdown().catch(() => []),
      ]);
      if (!isMounted.current) return;
      setScheduleProjects(spd || []);
      setSchedulePlans(pld || []);
      setTaskTypes(std || []);
    } catch (err) {
      console.error("fetchDropdownData error:", err);
      if (isMounted.current) toast.error("Failed to load dropdown data");
    }
  }, [parentProjects, parentTaskTypes]);

  useEffect(() => {
    Promise.all([fetchTasks(), fetchDropdownData()]);
  }, [fetchTasks, fetchDropdownData]);

  const filteredTasksList = useMemo(() => {
    if (!((appliedEmployeeId && appliedEmployeeId !== "ALL") || appliedFromDate || appliedToDate)) {
      return tasks;
    }

    const targetEmpId = appliedEmployeeId && appliedEmployeeId !== "ALL" ? Number(appliedEmployeeId) : null;
    const assignedSchIds = new Set<number>();
    if (targetEmpId !== null) {
      for (let i = 0; i < (projectEmpSchedules || []).length; i++) {
        const emp = projectEmpSchedules![i];
        if (Number(emp.Emp_Id ?? emp.emp_id ?? emp.empId) === targetEmpId) {
          const sId = Number(emp.Sch_Id ?? emp.sch_id ?? emp.schId);
          if (sId) assignedSchIds.add(sId);
        }
      }
    }

    const matchingTaskIds = new Set<number>();
    for (let i = 0; i < (projectSchedules || []).length; i++) {
      const sch = projectSchedules![i];
      const schProjId = sch.Project_Id ?? sch.project_id ?? sch.projectId;
      if (!numEq(schProjId, projectId)) continue;
      if (targetEmpId !== null) {
        const schId = Number(sch.Sch_Id ?? sch.sch_id ?? sch.schId);
        if (!assignedSchIds.has(schId)) continue;
      }
      if (appliedFromDate || appliedToDate) {
        if (!isScheduleInDateRange(sch, appliedFromDate, appliedToDate)) continue;
      }
      const schTaskId = Number(sch.Task_Id ?? sch.task_id ?? sch.taskId);
      if (schTaskId) matchingTaskIds.add(schTaskId);
    }

    return tasks.filter(task => matchingTaskIds.has(Number(task.Task_Id)));
  }, [tasks, appliedEmployeeId, projectId, projectSchedules, projectEmpSchedules, appliedFromDate, appliedToDate]);

  // ── Close all dialogs ─────────────────────────────────────────────────────
  const closeAllDialogs = useCallback(() => {
    setScheduleDialogType(null);
    setSelectedScheduleId(null);
    setScheduleObj(emptyprojectschedule);
    setSelectedTaskForSch(null);
    setTaskDialogOpen(false);
    setSelectedTask(null);
    setTaskObj({
      Task_Name: "", Task_Desc: null, Task_Type_Id: taskTypeId, Project_Id: projectId,
      Paramet_Ids: [], Paramet_Data_Types: [], Para_Display_Names: [], Created_By: 1,
    });
    setAssignTaskOpen(false);
    setCorrectionData(null);
    setFilteredTasks([]);
  }, [taskTypeId, projectId]);

  // ── Task CRUD ─────────────────────────────────────────────────────────────
  const handleCreateTask = useCallback(() => {
    void ensureParameterOptions();
    setTaskDialogType("create");
    setSelectedTask(null);
    setTaskObj({
      Task_Name: "", Task_Desc: null, Task_Type_Id: taskTypeId, Project_Id: projectId,
      Paramet_Ids: [], Paramet_Data_Types: [], Para_Display_Names: [], Created_By: 1,
    });
    setTaskDialogOpen(true);
  }, [taskTypeId, projectId, ensureParameterOptions]);

  const handleEditTask = useCallback(async (task: TaskDisplay) => {
    void ensureParameterOptions();
    setSelectedTask(task);

    const rawIds: any = task.Paramet_Ids;  // ✅ FIXED: changed from let to const
    let parametIds: number[] = [];
    if (Array.isArray(rawIds)) {
      parametIds = rawIds.flatMap((id: any) => typeof id === "string" ? id.split(",").map(Number) : Number(id));
    } else if (typeof rawIds === "string") {
      parametIds = rawIds.split(",").map(Number);
    } else if (typeof rawIds === "number") {
      parametIds = [rawIds];
    }
    parametIds = parametIds.filter(n => !isNaN(n) && n > 0);

    const rawDataTypes: any = task.Paramet_Data_Types;  // ✅ FIXED: changed from let to const
    let parametDataTypes: (string | null)[] = [];
    if (Array.isArray(rawDataTypes)) {
      parametDataTypes = rawDataTypes.flatMap((dt: any) => typeof dt === "string" ? dt.split(",") : dt);
    } else if (typeof rawDataTypes === "string") {
      parametDataTypes = rawDataTypes.split(",");
    }

    const rawDisplayNames: any = task.Para_Display_Names;  // ✅ FIXED: changed from let to const
    let paraDisplayNames: string[] = [];
    if (Array.isArray(rawDisplayNames)) {
      paraDisplayNames = rawDisplayNames.flatMap((dn: any) => typeof dn === "string" ? dn.split(",") : dn);
    } else if (typeof rawDisplayNames === "string") {
      paraDisplayNames = rawDisplayNames.split(",");
    }

    try {
      const params = await getTaskParameterDetailsByTaskId(task.Task_Id);
      if (params && params.length > 0) {
        const fetchedIds = params
          .map((p: any) => Number(p.Paramet_Id || p.Param_Id || p.paramet_id || p.param_id || p.id))
          .filter((n: number) => !isNaN(n) && n > 0);
        
        if (fetchedIds.length > 0) {
          parametIds = fetchedIds;
          parametDataTypes = params.map((p: any) => p.Paramet_Data_Type || p.Param_Data_Type || p.paramet_data_type);
          paraDisplayNames = params.map((p: any) => p.Para_Display_Name || p.Param_Display_Name || p.para_display_name);
        }
      }
    } catch (err) {
      console.error("Error fetching task parameters", err);
    }

    setTaskObj({
      Task_Name: task.Task_Name || "",
      Task_Desc: task.Task_Desc || null,
      Task_Type_Id: task.Task_Type_Id,
      Project_Id: task.Project_Id,
      Paramet_Ids: parametIds,
      Paramet_Data_Types: parametDataTypes,
      Para_Display_Names: paraDisplayNames,
      Created_By: 1,
    });
    setTaskDialogType("edit");
    setTaskDialogOpen(true);
  }, []);

  const handleDeleteTask = useCallback((task: TaskDisplay) => {
    setSelectedTask(task);
    setTaskDialogType("delete");
    setTaskDialogOpen(true);
  }, []);

  const saveTask = useCallback(async () => {
    try {
      let success = false;
      if (taskDialogType === "edit" && selectedTask) {
        const payload: taskUpdateInput = {
          Task_Id: selectedTask.Task_Id,
          Task_Name: taskObj.Task_Name,
          Task_Desc: taskObj.Task_Desc,
          Task_Type_Id: taskObj.Task_Type_Id,
          Project_Id: taskObj.Project_Id,
          Paramet_Ids: taskObj.Paramet_Ids,
          Paramet_Data_Types: taskObj.Paramet_Data_Types,
          Para_Display_Names: taskObj.Para_Display_Names,
        };
        success = await updateTask(payload);
      } else if (taskDialogType === "create") {
        success = await createTask(taskObj);
      }
      if (success && isMounted.current) {
        closeAllDialogs();
        await fetchTasks();
        await onDataChange?.();
      }
    } catch (err) {
      console.error("saveTask error:", err);
      if (isMounted.current) toast.error("Failed to save task");
    }
  }, [taskDialogType, selectedTask, taskObj, closeAllDialogs, fetchTasks, onDataChange]);

  const deleteTaskConfirm = useCallback(async () => {
    if (!selectedTask) return;
    try {
      const success = await deleteTask(selectedTask.Task_Id);
      if (success && isMounted.current) {
        closeAllDialogs();
        await fetchTasks();
        await onDataChange?.();
      }
    } catch (err) {
      console.error("deleteTaskConfirm error:", err);
      if (isMounted.current) toast.error("Failed to delete task");
    }
  }, [selectedTask, closeAllDialogs, fetchTasks, onDataChange]);

  // ── Schedule helpers ──────────────────────────────────────────────────────
  const fetchTasksForProject = useCallback(async (projectIdVal: number) => {
    if (!projectIdVal) { setFilteredTasks([]); return; }
    try {
      setLoadingDropdowns(true);
      const data = await gettaskDropdown(projectIdVal);
      if (isMounted.current) setFilteredTasks(data || []);
    } catch {
      if (isMounted.current) toast.error("Failed to load tasks for selected project");
    } finally {
      if (isMounted.current) setLoadingDropdowns(false);
    }
  }, []);

  const handleCreateSchedule = useCallback((taskIdVal: number) => {
    const task = tasks.find(t => t.Task_Id === taskIdVal);
    setSelectedTaskForSch(taskIdVal);
    const newScheduleObj: projectscheduleCreateInput = {
      ...emptyprojectschedule,
      Sch_No: `SCH-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`,
      Task_Id: taskIdVal,
      Task_Type_Id: task?.Task_Type_Id ?? 0,
      Project_Id: task?.Project_Id ?? projectId ?? 0,
      Sch_Type_Id: 1,
      Entry_By: 1,
    };
    setScheduleObj(newScheduleObj);
    setSelectedScheduleId(null);
    setScheduleDialogType("create");
    if (task?.Project_Id) fetchTasksForProject(Number(task.Project_Id));
  }, [tasks, projectId, fetchTasksForProject]);

  const handleEditSchedule = useCallback((row: ScheduleDisplay) => {
    setSelectedScheduleId(row.schId);
    setSelectedTaskForSch(row.taskId);

    // Use the schedule's estimated times, do not overwrite with task execution times!
    let latestStartTime = row.schEstStartTime || "09:00";
    let latestEndTime = row.schEstEndTime || "18:00";

    // Infer missing Sch_Type if necessary
    let schType = row.schType;
    if (!schType) {
      if (Number(row.schPlanId) === 5 || Number(row.schPlanId) === 0) schType = 1;
      else schType = 2;
    }

    const taskDatesToUse = row.taskDates || [];
    const planDetailsToUse = row.planDetails || [];

    // Get the latest correction times if they exist
    if (taskDatesToUse && taskDatesToUse.length > 0) {
      const latest = [...taskDatesToUse].sort((a: any, b: any) => {
        const toMs = (v: string) => {
          const ymd = v ? v.split('T')[0] : "";
          return ymd ? new Date(ymd + "T00:00:00").getTime() : 0;
        };
        return toMs(b.taskWorkDate) - toMs(a.taskWorkDate);
      })[0];

      if (latest && latest.taskStartTime) latestStartTime = latest.taskStartTime;
      if (latest && latest.taskEndTime) latestEndTime = latest.taskEndTime;
    }

    let editProjectId = row.Project_Id;
    if ((!editProjectId || editProjectId === 0) && row.projectName && row.projectName !== "No Project") {
      const proj = scheduleProjects.find(p => p.label === row.projectName);
      if (proj) editProjectId = Number(proj.value);
    }

    // Properly extract selectedDays from planDetails or from row.selectedDays
    let selectedDaysForEdit: number[] = [];
    if (row.selectedDays && Array.isArray(row.selectedDays) && row.selectedDays.length > 0) {
      selectedDaysForEdit = row.selectedDays.map((d: any) => Number(d));
    } else if (planDetailsToUse && planDetailsToUse.length > 0) {
      selectedDaysForEdit = planDetailsToUse
        .map((pd: any) => pd.planDay)
        .filter((d: any) => d !== null && d !== undefined)
        .map((d: any) => Number(d));
    }

    // For specific dates (Sch_Plan_Id === 5), extract the specificDates from taskDates
    let specificDatesForEdit: string[] = [];
    if (Number(row.schPlanId) === 5) {
      const uniqueDates = new Set<string>();
      taskDatesToUse.forEach((td: any) => {
        let dateStr = td.taskWorkDate || '';
        if (dateStr.includes('T')) dateStr = dateStr.split('T')[0];
        if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) uniqueDates.add(dateStr);
      });
      specificDatesForEdit = Array.from(uniqueDates).sort();
    }

    setScheduleObj({
      Sch_No:              row.schNo,
      Sch_Date:            new Date(row.schDate),
      Task_Id:             Number(row.taskId),
      Task_Type_Id:        Number(row.taskTypeId || 0),
      Sch_Type_Id:         row.schType || 0,
      Sch_Plan_Id:         Number(row.schPlanId),
      Sch_Start_Date:      new Date(row.schStartDate),
      Sch_End_Date:        new Date(row.schEndDate),
      Task_Sch_Timer_Based: row.taskSchTimerBased === 1,
      Sch_Est_Start_Time:  latestStartTime,
      Sch_Est_End_Time:    latestEndTime,
      Task_Sch_Duaration:  row.taskSchDuration || 8,
      Sch_Status:          Number(row.schStatus),
      Entry_By:            1,
      Project_Id:          Number(row.Project_Id || editProjectId),
      Sch_Type:            schType,
      Sch_First_Start_Date: ((row as any).schFirstStartDate || (row as any).Sch_First_Start_Date || (row as any).sch_first_start_date) && toYMD((row as any).schFirstStartDate || (row as any).Sch_First_Start_Date || (row as any).sch_first_start_date) ? new Date(toYMD((row as any).schFirstStartDate || (row as any).Sch_First_Start_Date || (row as any).sch_first_start_date) + "T00:00:00") : null,
      Sch_First_End_Date:   ((row as any).schFirstEndDate || (row as any).Sch_First_End_Date || (row as any).sch_first_end_date) && toYMD((row as any).schFirstEndDate || (row as any).Sch_First_End_Date || (row as any).sch_first_end_date) ? new Date(toYMD((row as any).schFirstEndDate || (row as any).Sch_First_End_Date || (row as any).sch_first_end_date) + "T00:00:00") : null,
      planDetails: planDetailsToUse?.[0]
        ? { Plan_Month: planDetailsToUse[0].planMonth ? Number(planDetailsToUse[0].planMonth) : null,
            Plan_Day:   planDetailsToUse[0].planDay   ? Number(planDetailsToUse[0].planDay)   : null }
        : { Plan_Month: null, Plan_Day: null },
      selectedDays: selectedDaysForEdit,
      specificDates: specificDatesForEdit,
    });

    setScheduleDialogType("edit");

    if (editProjectId && editProjectId > 0) {
      fetchTasksForProject(Number(editProjectId));
    }
  }, [scheduleProjects, fetchTasksForProject]);

  const handleViewCorrections = useCallback(
    (row: ScheduleDisplay, taskProjectIdVal: number | null) => {
      const resolvedProjectId: number | null =
        firstPosInt(row.Project_Id, taskProjectIdVal, projectId);

      const resolvedProjectName: string =
        firstStr(
          row.projectName !== "No Project" ? row.projectName : "",
          allProjects.find(p => p.id === resolvedProjectId)?.name,
          projectName,
        );

      const scheduleStart = row.schStartDate ? row.schStartDate.split('T')[0] : null;
      const scheduleEnd   = row.schEndDate ? row.schEndDate.split('T')[0] : null;

      setCorrectionData({
        schId:       row.schId,
        schNo:       row.schNo,
        Project_Id:  resolvedProjectId,
        projectName: resolvedProjectName || "",
        Task_Id:     row.taskId      ? Number(row.taskId)     : null,
        Task_Name:   row.taskName    || "",
        Task_Type:   row.taskType    || "",
        planType:    row.planType    || "",
        Task_From_dt: scheduleStart || null,
        Task_To_dt:   scheduleEnd   || null,
        schStartDate: scheduleStart  || null,
        schEndDate:   scheduleEnd    || null,
        schEstStartTime: row.schEstStartTime || null,
        schEstEndTime:   row.schEstEndTime   || null,
        taskSchDuration: row.taskSchDuration || 0,
        taskDates: row.taskDates || [],
        schType: row.schType,
      });

      setSelectedScheduleId(row.schId);
      setAssignTaskOpen(true);
    },
    
    [allProjects, projectId, projectName],
  );

  const handleDeleteSchedule = useCallback((id: number, taskIdVal: number) => {
    setSelectedScheduleId(id);
    setSelectedTaskForSch(taskIdVal);
    setScheduleDialogType("delete");
  }, []);

  const saveSchedule = useCallback(async (isExtension?: boolean) => {
    if (!scheduleObj.Sch_Type || (scheduleObj.Sch_Type !== 1 && scheduleObj.Sch_Type !== 2)) {
      toast.warn("Please select Schedule Type (One-Time or Repetitive)");
      return;
    }
    if (!scheduleObj.Sch_No || !scheduleObj.Task_Id || !scheduleObj.Task_Type_Id || !scheduleObj.Sch_Start_Date || !scheduleObj.Sch_End_Date) {
      toast.warn("All required fields must be filled"); return;
    }
    const start = new Date(scheduleObj.Sch_Start_Date); start.setHours(0, 0, 0, 0);
    const end = new Date(scheduleObj.Sch_End_Date); end.setHours(0, 0, 0, 0);
    if (end < start) { toast.error("End date cannot be before start date"); return; }

    let success = false;
    if (selectedScheduleId && scheduleDialogType === "edit") {
      success = await updateprojectschedule({
        schId: selectedScheduleId,
        Sch_No: scheduleObj.Sch_No,
        Sch_Type: scheduleObj.Sch_Type,
        Project_Id: scheduleObj.Project_Id,
        Sch_Date: scheduleObj.Sch_Date,
        Task_Id: Number(scheduleObj.Task_Id),
        Task_Type_Id: Number(scheduleObj.Task_Type_Id),
        Sch_Plan_Id: Number(scheduleObj.Sch_Plan_Id),
        Sch_Start_Date: scheduleObj.Sch_Start_Date,
        Sch_End_Date: scheduleObj.Sch_End_Date,
        Sch_First_Start_Date: scheduleObj.Sch_First_Start_Date,
        Sch_First_End_Date: scheduleObj.Sch_First_End_Date,
        Task_Sch_Timer_Based: scheduleObj.Task_Sch_Timer_Based,
        Sch_Est_Start_Time: scheduleObj.Sch_Est_Start_Time,
        Sch_Est_End_Time: scheduleObj.Sch_Est_End_Time,
        Task_Sch_Duaration: scheduleObj.Task_Sch_Duaration,
        Sch_Status: Number(scheduleObj.Sch_Status),
        Update_By: 1,
        planDetails: scheduleObj.planDetails,
        selectedDays: scheduleObj.selectedDays?.map((d: any) => Number(d)),
        specificDates: scheduleObj.specificDates || [],
        isExtension: isExtension,
      } as projectscheduleUpdateInput);
    } else {
      success = await createprojectschedule({ ...scheduleObj, Sch_Type: scheduleObj.Sch_Type, specificDates: scheduleObj.specificDates || [] });
    }

    if (success && isMounted.current) {
      const oldTaskId = selectedTaskForSch;
      const newTaskId = Number(scheduleObj.Task_Id);
      if (oldTaskId) clearTaskSchedulesCache(oldTaskId);
      if (newTaskId) clearTaskSchedulesCache(newTaskId);
      closeAllDialogs();
      await onDataChange?.();
      await fetchTasks(true);
      if (oldTaskId) refreshExpanded(oldTaskId);
      if (newTaskId && newTaskId !== oldTaskId) refreshExpanded(newTaskId);
      setExpandedTasks(prev => ({
        ...prev,
        ...(oldTaskId ? { [oldTaskId]: true } : {}),
        ...(newTaskId ? { [newTaskId]: true } : {}),
      }));
    }
  }, [scheduleObj, selectedScheduleId, scheduleDialogType, selectedTaskForSch, closeAllDialogs, fetchTasks, refreshExpanded, onDataChange]);

  const deleteScheduleConfirm = useCallback(async () => {
    if (!selectedScheduleId) return;
    const success = await deleteprojectschedule(selectedScheduleId);
    if (success && isMounted.current) {
      const affectedTaskId = selectedTaskForSch || Number(scheduleObj.Task_Id);
      if (affectedTaskId) clearTaskSchedulesCache(affectedTaskId);
      closeAllDialogs();
      await onDataChange?.();
      await fetchTasks(true);
      if (affectedTaskId) refreshExpanded(affectedTaskId);
    }
  }, [selectedScheduleId, scheduleObj.Task_Id, selectedTaskForSch, closeAllDialogs, fetchTasks, refreshExpanded, onDataChange]);

  const handleProjectChange = useCallback(
    async (projectIdVal: number) => fetchTasksForProject(projectIdVal),
    [fetchTasksForProject],
  );

  const handleAssignTaskSuccess = useCallback(async (responseData?: any) => {
    const taskIdVal = correctionData?.Task_Id || correctionData?.taskId;
    const schIdVal = Number(correctionData?.schId ?? correctionData?.Sch_Id ?? selectedScheduleId);
    if (schIdVal > 0 && onOptimisticScheduleEmpUpdate) {
      const updatedEmpIds = readAssignTaskSessionEmpIds(schIdVal, responseData);
      if (updatedEmpIds !== null) {
        onOptimisticScheduleEmpUpdate(schIdVal, updatedEmpIds);
      }
    }
    if (taskIdVal) clearTaskSchedulesCache(Number(taskIdVal));
    setAssignTaskOpen(false);
    setCorrectionData(null);
    if (taskIdVal) refreshExpanded(Number(taskIdVal));
    void onDataChange?.();
    void fetchTasks(true);
  }, [correctionData, selectedScheduleId, onOptimisticScheduleEmpUpdate, refreshExpanded, fetchTasks, onDataChange]);

  // ── Formatting helpers ────────────────────────────────────────────────────
  const formatDate = useCallback((d: string) => {
    if (!d) return "-";
    try {
      return new Date(d).toLocaleDateString("en-US", { month: "numeric", day: "numeric", year: "numeric" });
    } catch { return d; }
  }, []);

  const formatTimeTo12Hour = useCallback((t: string) => {
    if (!t) return "-";
    try {
      const [h, m] = t.split(":").map(Number);
      return `${String(h % 12 || 12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
    } catch { return t; }
  }, []);

  const getStatusChip = useCallback((status: number) => {
    const map: Record<number, { label: string; color: "default" | "primary" | "secondary" | "error" | "info" | "success" | "warning" }> = {
      1: { label: "Inprocess", color: "primary" },
      2: { label: "Pending",   color: "warning" },
      3: { label: "Completed", color: "success" },
    };
    const s = map[status] || { label: "Unknown", color: "default" };
    return <Chip label={s.label} color={s.color} size="small" sx={{ fontSize: "0.75rem", height: "24px" }} />;
  }, []);

  const getPlanTypeChip = useCallback((planType: string) => {
    const colorMap: Record<string, "primary" | "success" | "info" | "warning" | "secondary" | "default"> = {
      "Day Based": "primary",
      "Week Based": "success",
      "Month Based": "info",
      "Quarter Based": "warning",
      "Time Based": "secondary",
    };
    return <Chip label={planType} size="small" color={colorMap[planType] || "default"} variant="outlined" />;
  }, []);

  if (loading && !tasks.length) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", p: 4, minHeight: 200 }}>
        <CircularProgress size={32} />
        <Typography variant="body2" sx={{ ml: 2, color: "#666" }}>Loading Tasks...</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ px: 0, py: 1, backgroundColor: "#f8fafc", width: "100%", boxSizing: "border-box" }}>
      {/* Header */}
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 2, px: 2 }}>
        <Box sx={{ display: "flex", alignItems: "center" }}>
          <Typography variant="h6" sx={{ color: "#1976d2", fontWeight: 600 }}>
            Tasks
          </Typography>
          <Chip
            label={`${tasks.length} task${tasks.length !== 1 ? "s" : ""}`}
            size="small"
            sx={{ ml: 2, backgroundColor: "#e3f2fd" }}
          />
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={handleCreateTask}
          size="small"
          sx={{
            backgroundColor: "#c99f65",
            "&:hover": { backgroundColor: "#b88a4f" },
          }}
        >
          Add Task
        </Button>
      </Box>

      {/* Error Alert */}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Tasks Table */}
      <TableContainer component={Paper} elevation={0} sx={{ border: "1px solid #e0e0e0", borderRadius: 1 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: "#f8f9fa" }}>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }} width={50}>
                Expand
              </TableCell>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }}>Task Name</TableCell>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }}>Description</TableCell>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }} align="center">Schedules</TableCell>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }} align="center">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredTasksList.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} align="center" sx={{ py: 3, color: "#666" }}>
                  No tasks found. Click "Add Task" to create one.
                </TableCell>
              </TableRow>
            ) : (
              filteredTasksList.map((row) => (
                <React.Fragment key={row.Task_Id}>
                  <TableRow hover>
                    <TableCell sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      {/* Always show expand arrow for ALL tasks */}
                      <IconButton size="small" onClick={() => toggleTaskExpand(row.Task_Id)}>
                        {expandedTasks[row.Task_Id] ? <KeyboardArrowDown /> : <KeyboardArrowRight />}
                      </IconButton>
                    </TableCell>
                    <TableCell sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <TaskIcon fontSize="small" color="primary" />
                        <Typography variant="body2" fontWeight={500}>
                          {row.Task_Name || "Unnamed Task"}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <DescriptionIcon fontSize="small" color="action" sx={{ opacity: 0.7 }} />
                        <Typography variant="body2" sx={{ color: "#555" }}>
                          {row.Task_Desc || "No description"}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      <Chip
                        label={row.schedulesCount}
                        size="small"
                        color={row.schedulesCount > 0 ? "success" : "default"}
                        variant={row.schedulesCount > 0 ? "filled" : "outlined"}
                        icon={<ScheduleIcon />}
                      />
                    </TableCell>
                    <TableCell align="center" sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      <Box display="flex" justifyContent="center" gap={0.5}>
                        <Tooltip title="Edit Task">
                          <IconButton size="small" color="primary" onClick={() => handleEditTask(row)}>
                            <Edit fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Task">
                          <IconButton size="small" color="error" onClick={() => handleDeleteTask(row)}>
                            <Delete fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell colSpan={5} sx={{ p: 0, borderBottom: expandedTasks[row.Task_Id] ? "1px solid #e0e0e0" : "none" }}>
                      <Collapse in={expandedTasks[row.Task_Id]} timeout="auto" unmountOnExit>
                        <Box sx={{ px: 0, py: 1, backgroundColor: "#fafafa" }}>
                          <ExpandedSchedulesComponent
                            key={`expanded-${row.Task_Id}-${expandedRefreshKeys[row.Task_Id] || 0}`}
                            taskId={row.Task_Id}
                            taskName={row.Task_Name}
                            taskTypeName={row.taskTypeName}
                            taskProjectId={row.Project_Id}
                            schedulePlans={schedulePlans}
                            allProjects={allProjects}
                            onCreateSchedule={handleCreateSchedule}
                            onEditSchedule={handleEditSchedule}
                            onViewCorrections={handleViewCorrections}
                            onDeleteSchedule={handleDeleteSchedule}
                            formatDate={formatDate}
                            formatTimeTo12Hour={formatTimeTo12Hour}
                            getPlanTypeChip={getPlanTypeChip}
                            getStatusChip={getStatusChip}
                            appliedEmployeeId={appliedEmployeeId}
                            projectEmpSchedules={projectEmpSchedules}
                            appliedFromDate={appliedFromDate}
                            appliedToDate={appliedToDate}
                            projectSchedules={projectSchedules}
                          />
                        </Box>
                      </Collapse>
                    </TableCell>
                  </TableRow>
                </React.Fragment>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* ── AssignTask (Corrections) Dialog ── */}
      {assignTaskOpen && (
        <AssignTask
          open={assignTaskOpen}
          onClose={() => { setAssignTaskOpen(false); setCorrectionData(null); }}
          onSuccess={handleAssignTaskSuccess}
          loading={assignTaskLoading}
          loadingOn={() => setAssignTaskLoading(true)}
          loadingOff={() => setAssignTaskLoading(false)}
          scheduleData={correctionData}
          mode="create"
        />
      )}

      {/* ── Schedule Dialog ── */}
      {scheduleDialogType && (
        <ProjectScheduleDialog
          open={!!scheduleDialogType}
          onClose={closeAllDialogs}
          onSubmit={scheduleDialogType === "delete" ? deleteScheduleConfirm : saveSchedule}
          type={scheduleDialogType}
          scheduleObj={scheduleObj}
          setScheduleObj={setScheduleObj}
          taskOptions={filteredTasks}
          projectOptions={scheduleProjects}
          schedulePlanOptions={schedulePlans}
          taskTypeOptions={taskTypes}
          selectedId={selectedScheduleId}
          isLoading={loadingDropdowns}
          readOnly={scheduleDialogType === "view"}
          disableTaskSelection={scheduleDialogType === "create"}
          onProjectChange={handleProjectChange}
        />
      )}

      {/* ── Task Dialog ── */}
      {taskDialogOpen && (
        <TaskDialog
          open={taskDialogOpen}
          onClose={closeAllDialogs}
          onSubmit={taskDialogType === "delete" ? deleteTaskConfirm : saveTask}
          type={taskDialogType}
          taskObj={taskObj}
          setTaskObj={setTaskObj}
          projectOptions={taskProjects}
          taskGroupOptions={taskGroups}
          parameterOptions={parameterOptions}
          selectedId={selectedTask?.Task_Id || null}
          isLoading={loadingDropdowns}
          disableProjectSelect={taskDialogType === "create"}
          disableTaskTypeSelect={taskDialogType === "create"}
        />
      )}
    </Box>
  );
};

// ─── TaskTypeExpandedComponent (for Task Types under Project) ─────────────────────────────
const TaskTypeExpandedComponent: React.FC<{
  projectName: string;
  projectId: number | null;
  appliedTaskTypeId?: number | "ALL";
  appliedTaskId?: number | "ALL";
  onDataChange?: () => Promise<void>;
  onOptimisticScheduleEmpUpdate?: (schId: number, empIds: number[]) => void;
  appliedEmployeeId?: number | "ALL";
  projectEmpSchedules?: any[];
  projectSchedules?: any[];
  appliedFromDate?: string | null;
  appliedToDate?: string | null;
  allTaskTypes?: tasktypeData[];
  allProjects?: any[];
  allTasks?: any[];
}> = ({ projectName, projectId, appliedTaskTypeId = "ALL", appliedTaskId = "ALL", onDataChange, onOptimisticScheduleEmpUpdate, appliedEmployeeId, projectEmpSchedules, projectSchedules, appliedFromDate, appliedToDate, allTaskTypes, allProjects, allTasks }) => {
  const [taskTypes, setTaskTypes] = useState<TaskTypeDisplay[]>([]);
  const [projectOptions, setProjectOptions] = useState<TaskTypeProjectDropdown[]>([]);
  const [stageOptions, setStageOptions] = useState<ProjectStageDropdown[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedTaskTypes, setExpandedTaskTypes] = useState<Record<number, boolean>>({});

  // Task Type status filter
  const [taskTypeStatusFilter, setTaskTypeStatusFilter] = useState<StatusFilter>("ALL");

  // Task Type Dialog
  const [taskTypeDialogOpen, setTaskTypeDialogOpen] = useState(false);
  const [taskTypeDialogType, setTaskTypeDialogType] = useState<"create" | "edit" | "delete">("create");
  const [selectedTaskType, setSelectedTaskType] = useState<tasktypeData | null>(null);
  const [taskTypeObj, setTaskTypeObj] = useState<tasktypeCreateInput>({
    Task_Type: "",
    Project_Id: null,
    Status: 1
  });

  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  const toggleTaskTypeExpand = useCallback((taskTypeId: number) => {
    setExpandedTaskTypes(prev => ({ ...prev, [taskTypeId]: !prev[taskTypeId] }));
  }, []);

  // Fetch task types with task counts and status
  const fetchTaskTypes = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [typesData, projectsData, tasksData, stagesData] = await Promise.all([
        allTaskTypes && allTaskTypes.length > 0 ? Promise.resolve(allTaskTypes) : gettasktype(),
        allProjects && allProjects.length > 0 ? Promise.resolve(allProjects) : getTaskTypeProjects(),
        allTasks && allTasks.length > 0 ? Promise.resolve(allTasks) : getTask().catch(() => []),
        getCachedProjectStages(),
      ]);

      if (!isMounted.current) return;

      setProjectOptions(projectsData);
      setStageOptions(stagesData);

      const projectMap = new Map<number, string>(
        (projectsData || []).map((p: TaskTypeProjectDropdown) => [
          Number(p.Project_Id),
          p.Project_Name || "",
        ])
      );

      // Count tasks per task type (respecting active filters) in O(N)
      const taskCountMap = new Map<number, number>();
      const hasActiveSchFilter = Boolean((appliedEmployeeId && appliedEmployeeId !== "ALL") || appliedFromDate || appliedToDate);
      let matchingTaskIdsForFilter: Set<number> | null = null;

      if (hasActiveSchFilter) {
        const assignedSchIdSet = new Set<number>();
        if (appliedEmployeeId && appliedEmployeeId !== "ALL") {
          const targetEmpId = Number(appliedEmployeeId);
          for (let i = 0; i < (projectEmpSchedules || []).length; i++) {
            const emp = projectEmpSchedules![i];
            if (Number(emp.Emp_Id ?? emp.empId) === targetEmpId) {
              const sId = Number(emp.Sch_Id ?? emp.schId);
              if (sId) assignedSchIdSet.add(sId);
            }
          }
        }

        matchingTaskIdsForFilter = new Set<number>();
        for (let i = 0; i < (projectSchedules || []).length; i++) {
          const sch = projectSchedules![i];
          if (projectId != null && !numEq(sch.Project_Id ?? sch.project_id ?? sch.projectId, projectId)) continue;
          if (appliedEmployeeId && appliedEmployeeId !== "ALL") {
            const schId = Number(sch.Sch_Id ?? sch.sch_id ?? sch.schId);
            if (!assignedSchIdSet.has(schId)) continue;
          }
          if (appliedFromDate || appliedToDate) {
            if (!isScheduleInDateRange(sch, appliedFromDate, appliedToDate)) continue;
          }
          const schTaskId = Number(sch.Task_Id ?? sch.task_id ?? sch.taskId);
          if (schTaskId) matchingTaskIdsForFilter.add(schTaskId);
        }
      }

      for (let i = 0; i < (tasksData || []).length; i++) {
        const task = tasksData[i];
        const typeId = task?.Task_Type_Id;
        if (typeId != null) {
          if (matchingTaskIdsForFilter && !matchingTaskIdsForFilter.has(Number(task.Task_Id))) continue;
          const key = Number(typeId);
          taskCountMap.set(key, (taskCountMap.get(key) || 0) + 1);
        }
      }

      // Filter by project
      let filteredTypes: tasktypeData[] = typesData;
      if (projectId != null) {
        filteredTypes = typesData.filter((type: tasktypeData) =>
          numEq(type.Project_Id, projectId)
        );
      }
      if (appliedTaskTypeId !== "ALL" && appliedTaskTypeId !== undefined) {
        filteredTypes = filteredTypes.filter((type: tasktypeData) =>
          numEq(type.Task_Type_Id, appliedTaskTypeId)
        );
      }
      if (appliedTaskId !== "ALL" && appliedTaskId !== undefined) {
        const selectedTask = (tasksData || []).find((t: any) => numEq(t.Task_Id, appliedTaskId));
        if (selectedTask && selectedTask.Task_Type_Id != null) {
          filteredTypes = filteredTypes.filter((type: tasktypeData) =>
            numEq(type.Task_Type_Id, selectedTask.Task_Type_Id)
          );
        }
      }

      // Parse localStorage map & index stages once outside the loop
      let parsedStageMap: Record<string, any> | null = null;
      try {
        const rawMap = localStorage.getItem("TASK_TYPE_STAGE_MAP");
        if (rawMap) parsedStageMap = JSON.parse(rawMap);
      } catch {
        parsedStageMap = null;
      }

      const stageById = new Map<number, ProjectStageDropdown>();
      const lastStageByProjectId = new Map<number, ProjectStageDropdown>();
      for (let i = 0; i < (stagesData || []).length; i++) {
        const s = stagesData[i];
        const sid = Number(s.value ?? s.Id);
        if (!Number.isNaN(sid)) stageById.set(sid, s);
        if (s.Project_Id !== null && s.Project_Id !== undefined) {
          lastStageByProjectId.set(Number(s.Project_Id), s);
        }
      }

      const resolveStageForType = (type: tasktypeData): { stageId: number | null; stageName: string } => {
        if (type.Stage_Name && type.Stage_Name.trim() !== "") {
          return { stageId: type.Stage_Id ?? null, stageName: type.Stage_Name };
        }
        let targetStageId: number | null = type.Stage_Id ?? (type as any).stageId ?? null;
        if (targetStageId === null && parsedStageMap) {
          const keyById = `id_${type.Task_Type_Id}`;
          const keyByName = `proj_${type.Project_Id ?? projectId}_${(type.Task_Type || "").trim().toLowerCase()}`;
          if (parsedStageMap[keyById] !== undefined) targetStageId = Number(parsedStageMap[keyById]);
          else if (parsedStageMap[keyByName] !== undefined) targetStageId = Number(parsedStageMap[keyByName]);
        }
        if (targetStageId !== null && !Number.isNaN(Number(targetStageId))) {
          const byStageId = stageById.get(Number(targetStageId));
          if (byStageId && (byStageId.label || byStageId.Stage_Name)) {
            return {
              stageId: Number(byStageId.value ?? byStageId.Id),
              stageName: byStageId.label || byStageId.Stage_Name || "Not Assigned",
            };
          }
        }
        const effProjId = type.Project_Id ?? projectId;
        if (effProjId !== null && effProjId !== undefined) {
          const stage = lastStageByProjectId.get(Number(effProjId));
          if (stage) {
            return {
              stageId: Number(stage.value ?? stage.Id),
              stageName: stage.label || stage.Stage_Name || "Not Assigned",
            };
          }
        }
        return { stageId: null, stageName: "Not Assigned" };
      };

      const taskTypeDisplays: TaskTypeDisplay[] = filteredTypes.map((type: tasktypeData) => {
        const resolvedProjectName =
          (type.Project_Name && type.Project_Name.trim() !== "")
            ? type.Project_Name
            : (type.Project_Id != null ? projectMap.get(Number(type.Project_Id)) || "" : "")
            || projectName
            || null;
        const { stageId, stageName } = resolveStageForType(type);

        return {
          Task_Type_Id: type.Task_Type_Id,
          Task_Type: type.Task_Type || "",
          Project_Id: type.Project_Id != null ? Number(type.Project_Id) : null,
          Project_Name: resolvedProjectName,
          Stage_Id: stageId,
          Stage_Name: stageName,
          tasksCount: taskCountMap.get(Number(type.Task_Type_Id)) || 0,
          status: (type as any).Status === 0 || (type as any).Is_Active === 0
            ? "INACTIVE"
            : "ACTIVE",
        };
      });

      setTaskTypes(taskTypeDisplays);
    } catch (err) {
      console.error("fetchTaskTypes error:", err);
      if (isMounted.current) {
        setError("Failed to load task types");
        toast.error("Failed to load task types");
      }
    } finally {
      if (isMounted.current) setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, projectName, projectSchedules, projectEmpSchedules, appliedEmployeeId, appliedFromDate, appliedToDate]);

  useEffect(() => {
    fetchTaskTypes();
  }, [fetchTaskTypes]);

  // Apply status filter, employee filter, and date filter in O(N)
  const filteredTaskTypesList = useMemo(() => {
    let result = taskTypes;
    if (taskTypeStatusFilter !== "ALL") {
      result = result.filter(tt => tt.status === taskTypeStatusFilter);
    }
    if ((appliedEmployeeId && appliedEmployeeId !== "ALL") || appliedFromDate || appliedToDate) {
      const assignedSchIdSet = new Set<number>();
      if (appliedEmployeeId && appliedEmployeeId !== "ALL") {
        const targetEmpId = Number(appliedEmployeeId);
        for (let i = 0; i < (projectEmpSchedules || []).length; i++) {
          const emp = projectEmpSchedules![i];
          if (Number(emp.Emp_Id ?? emp.empId) === targetEmpId) {
            const sId = Number(emp.Sch_Id ?? emp.schId);
            if (sId) assignedSchIdSet.add(sId);
          }
        }
      }

      const matchingTaskTypeIds = new Set<number>();
      for (let i = 0; i < (projectSchedules || []).length; i++) {
        const sch = projectSchedules![i];
        if (projectId != null && !numEq(sch.Project_Id ?? sch.project_id ?? sch.projectId, projectId)) continue;
        if (appliedEmployeeId && appliedEmployeeId !== "ALL") {
          const schId = Number(sch.Sch_Id ?? sch.sch_id ?? sch.schId);
          if (!assignedSchIdSet.has(schId)) continue;
        }
        if (appliedFromDate || appliedToDate) {
          if (!isScheduleInDateRange(sch, appliedFromDate, appliedToDate)) continue;
        }
        const schTaskTypeId = Number(sch.Task_Type_Id ?? sch.taskTypeId);
        if (schTaskTypeId) matchingTaskTypeIds.add(schTaskTypeId);
      }

      result = result.filter(tt => matchingTaskTypeIds.has(Number(tt.Task_Type_Id)));
    }
    return result;
  }, [taskTypes, taskTypeStatusFilter, appliedEmployeeId, projectId, projectSchedules, projectEmpSchedules, appliedFromDate, appliedToDate]);

  // Close all dialogs
  const closeAllDialogs = useCallback(() => {
    setTaskTypeDialogOpen(false);
    setSelectedTaskType(null);
    setTaskTypeObj({
      Task_Type: "",
      Project_Id: null,
      Status: 1
    });
  }, []);

  // Task Type CRUD
  const handleCreateTaskType = useCallback(() => {
    setTaskTypeDialogType("create");
    setSelectedTaskType(null);
    setTaskTypeObj({
      Task_Type: "",
      Project_Id: projectId,
      Status: 1
    });
    setTaskTypeDialogOpen(true);
  }, [projectId]);

  const handleEditTaskType = useCallback((taskType: TaskTypeDisplay) => {
    const taskTypeData: tasktypeData = {
      Task_Type_Id: taskType.Task_Type_Id,
      Task_Type: taskType.Task_Type || "",
      Project_Id: taskType.Project_Id,
      Project_Name: taskType.Project_Name || "",
      Stage_Id: taskType.Stage_Id ?? null,
      Stage_Name: taskType.Stage_Name || "",
      Status: taskType.status === "ACTIVE" ? 1 : 0,
    };
    setSelectedTaskType(taskTypeData);
    setTaskTypeObj({
      Task_Type: taskType.Task_Type || "",
      Project_Id: taskType.Project_Id,
      Stage_Id: taskType.Stage_Id ?? null,
      Status: taskType.status === "ACTIVE" ? 1 : 0,
    });
    setTaskTypeDialogType("edit");
    setTaskTypeDialogOpen(true);
  }, []);

  const handleDeleteTaskType = useCallback((taskType: TaskTypeDisplay) => {
    const taskTypeData: tasktypeData = {
      Task_Type_Id: taskType.Task_Type_Id,
      Task_Type: taskType.Task_Type || "",
      Project_Id: taskType.Project_Id,
      Project_Name: taskType.Project_Name || "",
      Status: taskType.status === "ACTIVE" ? 1 : 0,
    };
    setSelectedTaskType(taskTypeData);
    setTaskTypeDialogType("delete");
    setTaskTypeDialogOpen(true);
  }, []);

  const saveTaskType = useCallback(async () => {
    if (!taskTypeObj.Task_Type.trim()) {
      toast.warn("Task Type Name is required");
      return;
    }

    if (!taskTypeObj.Project_Id) {
      toast.warn("Please select a Project");
      return;
    }

    let success = false;

    if (taskTypeDialogType === "edit" && selectedTaskType) {
      const updatePayload: tasktypeUpdateInput = {
        Task_Type_Id: selectedTaskType.Task_Type_Id,
        Task_Type: taskTypeObj.Task_Type.trim(),
        Project_Id: taskTypeObj.Project_Id,
        Stage_Id: taskTypeObj.Stage_Id ?? null,
        Status: taskTypeObj.Status ?? 1,
      };
      success = await updateTaskType(updatePayload);
    } else if (taskTypeDialogType === "create") {
      const createPayload: tasktypeCreateInput = {
        Task_Type: taskTypeObj.Task_Type.trim(),
        Project_Id: taskTypeObj.Project_Id,
        Stage_Id: taskTypeObj.Stage_Id ?? null,
        Status: taskTypeObj.Status ?? 1,
      };
      success = await createTaskType(createPayload);
    }

    if (success && isMounted.current) {
      if (taskTypeObj.Stage_Id) {
        try {
          const rawMap = localStorage.getItem("TASK_TYPE_STAGE_MAP");
          const parsedMap = rawMap ? JSON.parse(rawMap) : {};
          if (selectedTaskType?.Task_Type_Id) {
            parsedMap[`id_${selectedTaskType.Task_Type_Id}`] = taskTypeObj.Stage_Id;
          }
          parsedMap[`proj_${taskTypeObj.Project_Id}_${taskTypeObj.Task_Type.trim().toLowerCase()}`] =
            taskTypeObj.Stage_Id;
          localStorage.setItem("TASK_TYPE_STAGE_MAP", JSON.stringify(parsedMap));
        } catch {
          // Ignore storage error
        }
      }
      closeAllDialogs();
      await fetchTaskTypes();
      await onDataChange?.();
    }
  }, [taskTypeDialogType, selectedTaskType, taskTypeObj, closeAllDialogs, fetchTaskTypes, onDataChange]);

  const deleteTaskTypeConfirm = useCallback(async () => {
    if (!selectedTaskType) return;

    const success = await deleteTaskType(selectedTaskType.Task_Type_Id);

    if (success && isMounted.current) {
      closeAllDialogs();
      await fetchTaskTypes();
      await onDataChange?.();
    }
  }, [selectedTaskType, closeAllDialogs, fetchTaskTypes, onDataChange]);

  if (loading && !taskTypes.length) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", p: 4, minHeight: 200 }}>
        <CircularProgress size={32} />
        <Typography variant="body2" sx={{ ml: 2, color: "#666" }}>Loading Task Types...</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ px: 0, py: 1, backgroundColor: "#f8fafc", width: "100%", boxSizing: "border-box" }}>
      {/* Header with Status filter dropdown */}
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 2, flexWrap: "wrap", gap: 1, px: 2 }}>
        <Box sx={{ display: "flex", alignItems: "center" }}>
          <Typography variant="h6" sx={{ color: "#1976d2", fontWeight: 600 }}>
            Task Types
          </Typography>
          <Chip
            label={`${filteredTaskTypesList.length} task type${filteredTaskTypesList.length !== 1 ? "s" : ""}`}
            size="small"
            sx={{ ml: 2, backgroundColor: "#e3f2fd" }}
          />
        </Box>

        {/* RIGHT SIDE: Status dropdown + Add button */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          {/* Status filter dropdown */}
          <FormControl size="small" sx={{ minWidth: 130 }}>
            <InputLabel
              id="task-type-status-label"
              sx={{ fontSize: "0.82rem" }}
            >
              Status
            </InputLabel>
            <SearchableSelect
              labelId="task-type-status-label"
              value={taskTypeStatusFilter}
              label="Status"
              onChange={(e) => setTaskTypeStatusFilter(e.target.value as StatusFilter)}
              sx={{
                fontSize: "0.82rem",
                backgroundColor: "#fff",
                "& .MuiOutlinedInput-notchedOutline": { borderColor: "#c99f65" },
                "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "#b88a4f" },
                "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: "#c99f65" },
              }}
              options={[
                { value: "ALL", label: "All", searchText: "All" },
                { value: "ACTIVE", label: "Active", searchText: "Active" },
                { value: "INACTIVE", label: "Inactive", searchText: "Inactive" }
              ]}
              searchPlaceholder="Search status..."
            />
          </FormControl>

          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={handleCreateTaskType}
            size="small"
            sx={{
              backgroundColor: "#c99f65",
              "&:hover": { backgroundColor: "#b88a4f" },
            }}
          >
            Add Task Type
          </Button>
        </Box>
      </Box>

      {/* Error Alert */}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Task Types Table */}
      <TableContainer component={Paper} elevation={0} sx={{ border: "1px solid #e0e0e0", borderRadius: 1 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: "#f8f9fa" }}>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }} width={50}>
                Expand
              </TableCell>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }}>Stage</TableCell>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }}>Task Type</TableCell>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }} align="center">Tasks</TableCell>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }} align="center">Status</TableCell>
              <TableCell sx={{ fontWeight: 600, fontSize: "0.875rem", padding: "12px 16px" }} align="center">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredTaskTypesList.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 3, color: "#666" }}>
                  {taskTypeStatusFilter !== "ALL"
                    ? `No ${taskTypeStatusFilter.toLowerCase()} task types found. Try a different filter.`
                    : `No task types found. Click "Add Task Type" to create one.`}
                </TableCell>
              </TableRow>
            ) : (
              filteredTaskTypesList.map((row) => (
                <React.Fragment key={row.Task_Type_Id}>
                  <TableRow hover>
                    <TableCell sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      <IconButton size="small" onClick={() => toggleTaskTypeExpand(row.Task_Type_Id)}>
                        {expandedTaskTypes[row.Task_Type_Id] ? <KeyboardArrowDown /> : <KeyboardArrowRight />}
                      </IconButton>
                    </TableCell>
                    <TableCell sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      <Typography variant="body2" fontWeight={500}>
                        {row.Stage_Name || "Not Assigned"}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <CategoryIcon fontSize="small" color="primary" />
                        <Typography variant="body2" fontWeight={500}>
                          {row.Task_Type || "Unnamed Type"}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      <Chip
                        label={row.tasksCount}
                        size="small"
                        color={row.tasksCount > 0 ? "success" : "default"}
                        variant={row.tasksCount > 0 ? "filled" : "outlined"}
                        icon={<TaskIcon />}
                      />
                    </TableCell>
                    {/* Status column cell */}
                    <TableCell align="center" sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      <Chip
                        label={row.status === "ACTIVE" ? "Active" : "Inactive"}
                        size="small"
                        color={row.status === "ACTIVE" ? "success" : "default"}
                        variant="filled"
                        sx={{ fontSize: "0.75rem", height: "24px" }}
                      />
                    </TableCell>
                    <TableCell align="center" sx={{ fontSize: "0.875rem", padding: "12px 16px" }}>
                      <Box display="flex" justifyContent="center" gap={0.5}>
                        <Tooltip title="Edit Task Type">
                          <IconButton size="small" color="primary" onClick={() => handleEditTaskType(row)}>
                            <Edit fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Task Type">
                          <IconButton size="small" color="error" onClick={() => handleDeleteTaskType(row)}>
                            <Delete fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell colSpan={6} sx={{ p: 0, borderBottom: expandedTaskTypes[row.Task_Type_Id] ? "1px solid #e0e0e0" : "none" }}>
                      <Collapse in={expandedTaskTypes[row.Task_Type_Id]} timeout="auto" unmountOnExit>
                        <Box sx={{ px: 0, py: 1, backgroundColor: "#fafafa" }}>
                          <TaskExpandedComponent
                            taskTypeId={row.Task_Type_Id}
                            taskTypeName={row.Task_Type}
                            projectId={projectId}
                            projectName={projectName}
                            appliedTaskId={appliedTaskId}
                            onDataChange={async () => {
                              await fetchTaskTypes();
                              await onDataChange?.();
                            }}
                            onOptimisticScheduleEmpUpdate={onOptimisticScheduleEmpUpdate}
                            appliedEmployeeId={appliedEmployeeId}
                            projectEmpSchedules={projectEmpSchedules}
                            projectSchedules={projectSchedules}
                            appliedFromDate={appliedFromDate}
                            appliedToDate={appliedToDate}
                            parentTasks={allTasks}
                            parentProjects={allProjects}
                            parentTaskTypes={allTaskTypes}
                          />
                        </Box>
                      </Collapse>
                    </TableCell>
                  </TableRow>
                </React.Fragment>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Task Type Dialog */}
      {taskTypeDialogOpen && (
        <TaskTypeDialog
          open={taskTypeDialogOpen}
          onClose={closeAllDialogs}
          onSubmit={taskTypeDialogType === "delete" ? deleteTaskTypeConfirm : saveTaskType}
          type={taskTypeDialogType}
          taskTypeObj={taskTypeObj}
          setTaskTypeObj={setTaskTypeObj}
          projectOptions={projectOptions}
          stageOptions={stageOptions}
          selectedId={selectedTaskType?.Task_Type_Id || null}
          isLoading={loading}
          disableProjectSelect={taskTypeDialogType === "create"}
        />
      )}
    </Box>
  );
};

// ─── Main Component ────────────────────────────────────────────────────────────
const All = () => {
  const { user, currentCompany: authCompany, isSwitchingCompany } = useAuth(); // Destructure user from useAuth
  const activeCompanyId = authCompany?.companyId ?? user?.Company_Id ?? null;
  const activeDbName = authCompany?.dbName || user?.DB_Name || "";
  const companyKey = activeCompanyId ? `${activeCompanyId}:${activeDbName}` : (user ? "default" : "");

  const initialSnap = useMemo(
    () =>
      !isSwitchingCompany &&
      companyKey &&
      Object.prototype.hasOwnProperty.call(AllApi, "getDashboardCacheSnapshot")
        ? AllApi.getDashboardCacheSnapshot()
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [workData, setWorkData] = useState<WorkMasterData[]>(() => initialSnap?.workData ?? []);
  const [taskTypes, setTaskTypes] = useState<tasktypeData[]>(() => initialSnap?.taskTypes ?? []);
  const [tasks, setTasks] = useState<TaskDropdown[]>(() => initialSnap?.tasks ?? []);
  const [employees, setEmployees] = useState<EmployeeDropdown[]>(() => initialSnap?.employees ?? []);
  const [projects, setProjects] = useState<ProjectDropdown[]>(() =>
    initialSnap?.hasProjects ? formatProjectsList(initialSnap.projects) : []
  );
  const [projectSchedules, setProjectSchedules] = useState<any[]>(() => initialSnap?.projectSchedules ?? []);
  const [projectEmpSchedules, setProjectEmpSchedules] = useState<any[]>(() =>
    dedupeScheduleEmpPairs(
      (initialSnap?.projectEmpSchedules?.length
        ? initialSnap.projectEmpSchedules
        : initialSnap?.projectEmpPairs) ?? []
    )
  );

  // ── Project Overview filters ──────────────────────────────────────────────
  const [projectIdFilter, setProjectIdFilter] = useState<number | "ALL">("ALL");
  const [taskTypeIdFilter, setTaskTypeIdFilter] = useState<number | "ALL">("ALL");
  const [taskIdFilter, setTaskIdFilter] = useState<number | "ALL">("ALL");
  const [employeeIdFilter, setEmployeeIdFilter] = useState<number | "ALL">("ALL");

  const [fromDateFilter, setFromDateFilter] = useState<string | null>(getTodayString());
  const [toDateFilter, setToDateFilter] = useState<string | null>(getTodayString());

  const [appliedProjectId, setAppliedProjectId] = useState<number | "ALL">("ALL");
  const [appliedTaskTypeId, setAppliedTaskTypeId] = useState<number | "ALL">("ALL");
  const [appliedTaskId, setAppliedTaskId] = useState<number | "ALL">("ALL");
  const [appliedEmployeeId, setAppliedEmployeeId] = useState<number | "ALL">("ALL");

  const [appliedFromDate, setAppliedFromDate] = useState<string | null>(null);
  const [appliedToDate, setAppliedToDate] = useState<string | null>(null);

  // ── IsActive filter for the project dropdown list itself AND data filtering ──
  const [projectIsActiveFilter, setProjectIsActiveFilter] = useState<StatusFilter>("ACTIVE");
  const [appliedProjectIsActiveFilter, setAppliedProjectIsActiveFilter] = useState<StatusFilter>("ACTIVE");

  // ── AssignTask (Corrections) Dialog ──────────────────────────────────────
  const [assignTaskOpen, setAssignTaskOpen] = useState(false);
  const [assignTaskLoading, setAssignTaskLoading] = useState(false);
  const [correctionData, setCorrectionData] = useState<any>(null);

  // ── expandedRefreshKeys ───────────────────────────────────────────────────
  const [expandedRefreshKeys, setExpandedRefreshKeys] = useState<Record<string, number>>({});
  const [tableResetKey, setTableResetKey] = useState(0);

  const isMounted = useRef(true);
  const requestVersion = useRef(0);
  const currentCompany = useRef(companyKey);
  currentCompany.current = companyKey;
  const [loadedCompany, setLoadedCompany] = useState<string | null>(() =>
    initialSnap?.isCoreReady && companyKey ? companyKey : null
  );

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  const loadAllData = useCallback(async (forceRefresh: boolean = false, silent: boolean = false) => {
    if (!companyKey || isSwitchingCompany) return;
    if (forceRefresh) {
      clearTaskSchedulesCache();
    }
    const version = ++requestVersion.current;
    const isCurrent = () => isMounted.current && version === requestVersion.current && currentCompany.current === companyKey;
    if (!silent) {
      setLoading(true);
    }
    setError("");
    try {
      // Wave 1 (5 critical live backend APIs — stays strictly within browser's 6-connection HTTP/1.1 limit,
      // shares taskTypes with schedule enrichment without delaying either request):
      const typesRequest = getDashboardTaskTypes(forceRefresh);
      const schedulesRequest = getDashboardProjectSchedules(forceRefresh, typesRequest);
      const scheduleEmpRequest = getDashboardProjectScheduleEmp(forceRefresh);
      const projectsRequest = getProjectDropdown(undefined, undefined, forceRefresh);
      const tasksRequest = getTaskDropdown(undefined, undefined, forceRefresh);

      const publish = <T,>(request: Promise<T>, update: (data: T) => void) =>
        request.then(data => {
          if (isCurrent()) update(data);
          return data;
        });

      await Promise.all([
        publish(schedulesRequest, data => setProjectSchedules(data?.data || [])),
        publish(scheduleEmpRequest, data => setProjectEmpSchedules(dedupeScheduleEmpPairs(data || []))),
        publish(projectsRequest, data => {
          setProjects(formatProjectsList(data));
          setLoadedCompany(companyKey);
        }),
        publish(tasksRequest, data => setTasks(data || [])),
        publish(typesRequest, data => setTaskTypes(data || [])),
      ]);

      // Display core project dashboard immediately after Wave 1 without blocking on Wave 2
      if (isCurrent()) setLoading(false);

      // Wave 2 (secondary data for filter dropdowns & fallback dates) — runs after Wave 1 so workMaster never competes with schedules.
      await Promise.all([
        publish(getEmployeeDropdown(undefined, undefined, forceRefresh), data => {
          startTransition(() => setEmployees(data || []));
        }),
        publish(getEnrichedWorkMaster({}, undefined, undefined, forceRefresh).catch(() => ({ success: false, data: [] })), response => {
          const list = response?.success && Array.isArray(response.data) ? response.data : [];
          startTransition(() => setWorkData(list));
        }),
      ]);
    } catch (err) {
      console.error("Error loading dashboard data", err);
      if (isCurrent()) setError("Error loading data. Please refresh to try again.");
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [companyKey, isSwitchingCompany]);

  useEffect(() => {
    if (isSwitchingCompany || !companyKey) return;
    const requestVersionRef = requestVersion;
    const snap = Object.prototype.hasOwnProperty.call(AllApi, "getDashboardCacheSnapshot")
      ? AllApi.getDashboardCacheSnapshot()
      : null;
    if (snap?.isCoreReady) {
      setProjectSchedules(snap.projectSchedules);
      setProjectEmpSchedules(
        dedupeScheduleEmpPairs(
          snap.projectEmpSchedules?.length ? snap.projectEmpSchedules : (snap.projectEmpPairs ?? [])
        )
      );
      setProjects(formatProjectsList(snap.projects));
      setTasks(snap.tasks);
      setTaskTypes(snap.taskTypes);
      if (snap.employees.length > 0) setEmployees(snap.employees);
      if (snap.workData.length > 0) setWorkData(snap.workData);
      setLoadedCompany(companyKey);
      setLoading(false);
      loadAllData(false, true);
    } else {
      setTasks([]);
      setEmployees([]);
      setProjects([]);
      setProjectSchedules([]);
      setProjectEmpSchedules([]);
      setWorkData([]);
      setTaskTypes([]);
      setLoadedCompany(null);
      loadAllData(false, false);
    }
    return () => { requestVersionRef.current++; };
  }, [loadAllData, isSwitchingCompany, companyKey]);

  // ── refreshExpanded ───────────────────────────────────────────────────────
  const refreshExpanded = useCallback((projectName: string) => {
    setExpandedRefreshKeys(prev => ({
      ...prev,
      [projectName]: (prev[projectName] || 0) + 1,
    }));
  }, []);

  const handleOptimisticScheduleEmpUpdate = useCallback((schId: number, empIds: number[]) => {
    const targetSchId = Number(schId);
    if (!targetSchId || isNaN(targetSchId)) return;
    if (Object.prototype.hasOwnProperty.call(AllApi, "patchDashboardScheduleEmpPairs")) {
      AllApi.patchDashboardScheduleEmpPairs(targetSchId, empIds);
    }
    setProjectEmpSchedules(prev => {
      const next = prev.filter(p => Number(p?.Sch_Id ?? p?.sch_id ?? p?.schId) !== targetSchId);
      const seen = new Set<number>();
      for (let i = 0; i < (empIds || []).length; i++) {
        const eId = Number(empIds[i]);
        if (eId > 0 && !seen.has(eId)) {
          seen.add(eId);
          next.push({ Sch_Id: targetSchId, Emp_Id: eId });
        }
      }
      return next;
    });
  }, []);

  // ── Called by AssignTask on successful save ───────────────────────────────
  const handleAssignTaskSuccess = useCallback(async (responseData?: any) => {
    const projectName =
      correctionData?.Project_Name ||
      correctionData?.projectName ||
      "";
    const schIdVal = Number(correctionData?.schId ?? correctionData?.Sch_Id);
    if (schIdVal > 0) {
      const updatedEmpIds = readAssignTaskSessionEmpIds(schIdVal, responseData);
      if (updatedEmpIds !== null) {
        handleOptimisticScheduleEmpUpdate(schIdVal, updatedEmpIds);
      }
    }
    setAssignTaskOpen(false);
    setCorrectionData(null);
    if (projectName) refreshExpanded(projectName);
    void loadAllData(true, true);
  }, [correctionData, refreshExpanded, loadAllData, handleOptimisticScheduleEmpUpdate]);

  const handleDataChange = useCallback(async () => {
    await loadAllData(true, true);
  }, [loadAllData]);

  // ── Get active projects list for dropdown (based on filter) ───────────────
  const projectsFilteredByIsActive = useMemo(() => {
    if (projectIsActiveFilter === "ALL") return projects;
    if (projectIsActiveFilter === "ACTIVE") return projects.filter(p => Number(p.IsActive) === 1);
    return projects.filter(p => Number(p.IsActive) === 0);
  }, [projects, projectIsActiveFilter]);

  // ── Get project IDs matching the applied IsActive filter ────
  const activeProjectIds = useMemo(() => {
    if (appliedProjectIsActiveFilter === "ALL") return null;
    const targetProjects = appliedProjectIsActiveFilter === "ACTIVE"
      ? projects.filter(p => Number(p.IsActive) === 1)
      : projects.filter(p => Number(p.IsActive) === 0);
    return new Set(
      targetProjects
        .map(p => Number(p.Project_Id))
        .filter(id => id != null && !isNaN(id))
    );
  }, [projects, appliedProjectIsActiveFilter]);

  // ── Precomputed Index Lookups (O(1) access to prevent N^4 bottlenecks) ─────
  const { tasksByProj, taskProjectIdMap } = useMemo(() => {
    const byProj = new Map<number, TaskDropdown[]>();
    const taskToProj = new Map<number, number>();
    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i] as any;
      const pid = t.Project_Id != null ? Number(t.Project_Id) : Number(t.project_id);
      const tid = Number(t.Task_Id ?? t.taskId ?? t.task_id);
      if (!isNaN(pid) && pid > 0) {
        if (tid) taskToProj.set(tid, pid);
        let list = byProj.get(pid);
        if (!list) {
          list = [];
          byProj.set(pid, list);
        }
        list.push(t);
      }
    }
    return { tasksByProj: byProj, taskProjectIdMap: taskToProj };
  }, [tasks]);

  const { schsByProj, schedCountMap } = useMemo(() => {
    const byProj = new Map<number, any[]>();
    const countMap = new Map<number, number>();
    for (let i = 0; i < projectSchedules.length; i++) {
      const s = projectSchedules[i];
      const tid = Number(s?.Task_Id ?? s?.taskId ?? s?.task_id);
      if (tid) {
        countMap.set(tid, (countMap.get(tid) || 0) + 1);
      }
      const rawPid = s?.Project_Id ?? s?.project_id ?? s?.projectId;
      const pid = rawPid != null && Number(rawPid) > 0 ? Number(rawPid) : (tid ? taskProjectIdMap.get(tid) || 0 : 0);
      if (!isNaN(pid) && pid > 0) {
        let list = byProj.get(pid);
        if (!list) {
          list = [];
          byProj.set(pid, list);
        }
        list.push(s);
      }
    }
    return { schsByProj: byProj, schedCountMap: countMap };
  }, [projectSchedules, taskProjectIdMap]);

  const schEmpSetMap = useMemo(() => {
    const map = new Map<number, Set<number>>();
    for (let i = 0; i < projectEmpSchedules.length; i++) {
      const emp = projectEmpSchedules[i];
      const sId = Number(emp.Sch_Id ?? emp.sch_id ?? emp.schId);
      const eId = Number(emp.Emp_Id ?? emp.emp_id ?? emp.empId);
      if (sId && eId) {
        let set = map.get(sId);
        if (!set) {
          set = new Set<number>();
          map.set(sId, set);
        }
        set.add(eId);
      }
    }
    return map;
  }, [projectEmpSchedules]);

  const taskTypesByProj = useMemo(() => {
    const map = new Map<number, tasktypeData[]>();
    for (let i = 0; i < taskTypes.length; i++) {
      const tt = taskTypes[i];
      const pid = Number(tt.Project_Id ?? (tt as any).project_id);
      if (!isNaN(pid) && pid > 0) {
        let list = map.get(pid);
        if (!list) {
          list = [];
          map.set(pid, list);
        }
        list.push(tt);
      }
    }
    return map;
  }, [taskTypes]);

  const projectsById = useMemo(() => {
    const map = new Map<number, ProjectDropdown>();
    for (let i = 0; i < projects.length; i++) {
      const pid = Number(projects[i].Project_Id);
      if (!isNaN(pid)) {
        map.set(pid, projects[i]);
      }
    }
    return map;
  }, [projects]);

  // Precomputed sets for the active employee filter
  const { taskIdsWithTargetEmp, taskTypeIdsWithTargetEmp, projIdsWithTargetEmp } = useMemo(() => {
    const targetEmpId = appliedEmployeeId !== "ALL" ? Number(appliedEmployeeId) : null;
    const schIds = new Set<number>();
    const taskIds = new Set<number>();
    const taskTypeIds = new Set<number>();
    const projIds = new Set<number>();

    if (targetEmpId !== null) {
      schEmpSetMap.forEach((empSet, sId) => {
        if (empSet.has(targetEmpId)) {
          schIds.add(sId);
        }
      });

      for (let i = 0; i < projectSchedules.length; i++) {
        const s = projectSchedules[i];
        const sId = Number(s.Sch_Id ?? s.sch_id ?? s.schId);
        if (schIds.has(sId)) {
          const tid = Number(s.Task_Id ?? s.task_id ?? s.taskId);
          if (tid) taskIds.add(tid);
          const ttid = Number(s.Task_Type_Id ?? s.taskTypeId);
          if (ttid) taskTypeIds.add(ttid);
          const rawPid = s.Project_Id ?? s.project_id ?? s.projectId;
          const pid = rawPid != null && Number(rawPid) > 0 ? Number(rawPid) : (tid ? taskProjectIdMap.get(tid) || 0 : 0);
          if (pid) projIds.add(pid);
        }
      }
    }

    return {
      taskIdsWithTargetEmp: taskIds,
      taskTypeIdsWithTargetEmp: taskTypeIds,
      projIdsWithTargetEmp: projIds,
    };
  }, [appliedEmployeeId, schEmpSetMap, projectSchedules, taskProjectIdMap]);

  // ── Group workData → ProjectRows WITH active project filtering ────────────
  const groupedData: ProjectRow[] = useMemo(() => {
    const projectMap: Record<string, any> = {};
    const targetEmpId = appliedEmployeeId !== "ALL" ? Number(appliedEmployeeId) : null;

    // Helper to calculate project stats in O(N) using precomputed maps
    const computeProjectStats = (projectId: number | null, projectName: string, estStartDt: string) => {
      let maxEndDate = "";
      const pStatusCounts = { Completed: 0, Pending: 0, Inprocess: 0 };
      let projectTasksCount = 0;
      let projectStaffCount = 0;

      if (projectId != null) {
        let projectTasks = tasksByProj.get(projectId) || [];
        if (targetEmpId !== null) {
          projectTasks = projectTasks.filter(task =>
            taskIdsWithTargetEmp.has(Number(task.Task_Id || (task as any).taskId))
          );
        }
        projectTasksCount = projectTasks.length;

        let noScheduleTasksCount = 0;
        for (let i = 0; i < projectTasks.length; i++) {
          const tid = Number(projectTasks[i].Task_Id || (projectTasks[i] as any).taskId);
          if (!schedCountMap.get(tid)) {
            noScheduleTasksCount++;
          }
        }
        pStatusCounts.Pending += noScheduleTasksCount;

        const projectSchs = schsByProj.get(projectId) || [];
        if (projectSchs.length > 0) {
          const empIds = new Set<number>();
          let fallbackEmpCount = 0;
          let latestYmd = "";

          for (let i = 0; i < projectSchs.length; i++) {
            const sch = projectSchs[i];
            const sId = Number(sch.Sch_Id ?? sch.sch_id ?? sch.schId);

            const emps = schEmpSetMap.get(sId);
            if (emps) {
              emps.forEach(eId => {
                if (targetEmpId === null || eId === targetEmpId) {
                  empIds.add(eId);
                }
              });
            } else if (targetEmpId === null) {
              const embeddedEmps = sch.employees ?? sch.empIds ?? sch.assignedEmpIds ?? sch.assignedEmployees;
              if (Array.isArray(embeddedEmps)) {
                for (let j = 0; j < embeddedEmps.length; j++) {
                  const rawE = embeddedEmps[j];
                  const eId = Number(
                    typeof rawE === "object" && rawE !== null
                      ? (rawE.Emp_Id ?? rawE.emp_id ?? rawE.empId ?? rawE.id)
                      : rawE
                  );
                  if (eId > 0) empIds.add(eId);
                }
              } else {
                const rawCount = Number(
                  sch.empCount ?? sch.Emp_Count ?? sch.EmployeeCount ?? sch.Employee_Count ?? sch.employeeCount ?? sch.employee_count ?? 0
                );
                if (!isNaN(rawCount) && rawCount > fallbackEmpCount) {
                  fallbackEmpCount = rawCount;
                }
              }
            }

            const endDate = sch.schEndDate || sch.Sch_End_Date;
            if (endDate) {
              const cleanDate = toYMD(endDate);
              if (cleanDate && cleanDate > latestYmd) {
                latestYmd = cleanDate;
                maxEndDate = endDate;
              }
            }

            const st = Number(sch.Sch_Status || sch.schStatus) || 1;
            if (st === 1) pStatusCounts.Inprocess++;
            else if (st === 2) pStatusCounts.Pending++;
            else if (st === 3) pStatusCounts.Completed++;
          }

          projectStaffCount = empIds.size > 0 ? empIds.size : fallbackEmpCount;
        }
      }

      return {
        Project_Name: projectName,
        Project_Id: projectId,
        Work_Dt: estStartDt || "",
        Est_End_Dt: maxEndDate,
        taskCount: projectTasksCount,
        staffCount: projectStaffCount,
        taskTypesCount: 0,
        statusCounts: pStatusCounts,
        workEntries: [] as WorkMasterData[],
      };
    };

    // 1. Initialize map with all projects matching the applied IsActive filter
    const projectsToInclude = appliedProjectIsActiveFilter === "ALL"
      ? projects
      : appliedProjectIsActiveFilter === "ACTIVE"
        ? projects.filter(p => Number(p.IsActive) === 1)
        : projects.filter(p => Number(p.IsActive) === 0);

    projectsToInclude.forEach(p => {
      const projectName = p.Project_Name || "Unknown Project";
      const projectId = p.Project_Id != null ? Number(p.Project_Id) : null;
      projectMap[projectName] = computeProjectStats(projectId, projectName, p.Est_Start_Dt || "");
    });

    // 2. Add workData to the corresponding projects
    workData.forEach(row => {
      const projectId = row.Project_Id != null
        ? Number(row.Project_Id)
        : (row as any).project_id != null
          ? Number((row as any).project_id)
          : null;

      // Skip work data if it doesn't match the active filter
      if (appliedProjectIsActiveFilter !== "ALL") {
        if (projectId == null || activeProjectIds === null || !activeProjectIds.has(projectId)) {
          return;
        }
      }

      let projectName = row.Project_Name;
      let estStartDt = "";
      if (projectId != null) {
        const foundProject = projectsById.get(projectId);
        if (foundProject) {
          projectName = foundProject.Project_Name;
          estStartDt = foundProject.Est_Start_Dt || "";
        }
      }
      const project = projectName ?? "Unknown Project";

      if (!projectMap[project]) {
        projectMap[project] = computeProjectStats(projectId, project, estStartDt);
      }

      if (!projectMap[project].Work_Dt) {
        projectMap[project].Work_Dt = row.Work_Dt;
      }

      projectMap[project].workEntries.push(row);
    });

    // 3. Map into the final array
    const grouped = Object.values(projectMap).map((item: any) => {
      let projectTaskTypes = item.Project_Id != null ? taskTypesByProj.get(item.Project_Id) || [] : [];
      if (targetEmpId !== null) {
        projectTaskTypes = projectTaskTypes.filter(tt =>
          taskTypeIdsWithTargetEmp.has(Number(tt.Task_Type_Id))
        );
      }

      return {
        ...item,
        Task_Name: `${item.taskCount}`,
        Emp_Name: `${item.staffCount}`,
        taskTypesCount: projectTaskTypes.length,
      };
    });

    return grouped;
  }, [
    workData,
    activeProjectIds,
    appliedProjectIsActiveFilter,
    projects,
    appliedEmployeeId,
    tasksByProj,
    schsByProj,
    schedCountMap,
    schEmpSetMap,
    taskTypesByProj,
    projectsById,
    taskIdsWithTargetEmp,
    taskTypeIdsWithTargetEmp,
  ]);

  // ── Apply project id filter (on already filtered data) ───────────────────
  const filteredGroupedData = useMemo(() => {
    let data = groupedData;
    if (appliedProjectId !== "ALL") {
      data = data.filter((row) => numEq(row.Project_Id, appliedProjectId));
    }
    if (appliedTaskTypeId !== "ALL") {
      const targetTypeId = Number(appliedTaskTypeId);
      data = data.filter((row) => {
        const pTypes = row.Project_Id != null ? taskTypesByProj.get(Number(row.Project_Id)) || [] : [];
        return pTypes.some((tt: any) => Number(tt.Task_Type_Id) === targetTypeId);
      });
    }
    if (appliedTaskId !== "ALL") {
      const targetTaskId = Number(appliedTaskId);
      data = data.filter((row) => {
        const pid = row.Project_Id != null ? Number(row.Project_Id) : null;
        if (pid != null) {
          const pTasks = tasksByProj.get(pid) || [];
          if (pTasks.some((t: any) => Number(t.Task_Id) === targetTaskId)) return true;
          const pSchs = schsByProj.get(pid) || [];
          if (pSchs.some((sch: any) => Number(sch.Task_Id || sch.taskId) === targetTaskId)) return true;
        }
        return row.workEntries?.some((w: any) => Number(w.Task_Id) === targetTaskId);
      });
    }
    if (appliedEmployeeId !== "ALL") {
      data = data.filter((row) => {
        return row.Project_Id != null && projIdsWithTargetEmp.has(Number(row.Project_Id));
      });
    }
    if (appliedFromDate || appliedToDate) {
      data = data.filter((row) => {
        const pid = row.Project_Id != null ? Number(row.Project_Id) : null;
        if (pid != null) {
          const pSchs = schsByProj.get(pid) || [];
          const hasSch = pSchs.some((sch: any) => isScheduleInDateRange(sch, appliedFromDate, appliedToDate));
          if (hasSch) return true;
        }

        const hasWork = row.workEntries?.some((w: any) => {
          const wDate = toYMD(w.Work_Dt);
          return (!appliedFromDate || (wDate && wDate >= appliedFromDate)) && 
                 (!appliedToDate || (wDate && wDate <= appliedToDate));
        });
        if (hasWork) return true;

        const rowStart = toYMD(row.Work_Dt);
        const rowEnd = toYMD(row.Est_End_Dt);
        const overlaps = (!appliedFromDate || (rowEnd && rowEnd >= appliedFromDate)) &&
                         (!appliedToDate || (rowStart && rowStart <= appliedToDate));
        return !!overlaps;
      });
    }
    return data;
  }, [
    groupedData,
    appliedProjectId,
    appliedTaskTypeId,
    appliedTaskId,
    appliedEmployeeId,
    appliedFromDate,
    appliedToDate,
    taskTypesByProj,
    tasksByProj,
    schsByProj,
    projIdsWithTargetEmp,
  ]);

  // ── Outer table columns ────────────────────────────────────────────────────
  const tableColumns: Column[] = useMemo(() => [
    {
      Field_Name: "Project_Name", ColumnHeader: "Project",
      Fied_Data: "string", align: "left", isVisible: 1,
    },
    {
      Field_Name: "taskTypesCount", ColumnHeader: "Task Types",
      Fied_Data: "number", align: "center", isVisible: 1,
      Cell: ({ row }) => {
        const count = (row as unknown as ProjectRow).taskTypesCount;
        return (
          <Chip
            label={count}
            size="small"
            color={count > 0 ? "primary" : "default"}
            icon={<CategoryIcon />}
            sx={{ fontWeight: 600, px: 1 }}
          />
        );
      },
    },
    {
      Field_Name: "Work_Dt", ColumnHeader: "Date",
      Fied_Data: "date", align: "left", isVisible: 1,
    },
    {
      Field_Name: "Est_End_Dt", ColumnHeader: "Actual End Date",
      Fied_Data: "date", align: "left", isVisible: 1, isCustomCell: true,
      Cell: ({ row }) => {
        const d = (row as unknown as ProjectRow).Est_End_Dt;
        if (!d) return <span style={{ color: "#ed6c02", fontWeight: 600 }}>Project works not started yet</span>;
        const ymd = toYMD(d);
        if (!ymd) return d;
        const parts = ymd.split("-");
        if (parts.length === 3) {
          const year = parts[0];
          const month = parts[1];
          const day = parts[2];
          return `${day}/${month}/${year}`;
        }
        return d;
      },
    },
    {
      Field_Name: "Task_Name", ColumnHeader: "Tasks",
      Fied_Data: "string", align: "center", isVisible: 1,
      Cell: ({ row }) => {
        const count = (row as unknown as ProjectRow).Task_Name;
        if (Number(count) === 0) return null;
        return (
          <Chip
            label={count}
            size="small"
            color={Number(count) > 0 ? "success" : "default"}
            icon={<TaskIcon />}
            sx={{ fontWeight: 600, px: 1 }}
          />
        );
      },
    },
    {
      Field_Name: "Emp_Name", ColumnHeader: "Staff Members",
      Fied_Data: "string", align: "center", isVisible: 1,
      Cell: ({ row }) => {
        const projectRow = row as unknown as ProjectRow;
        const taskCount = Number(projectRow.Task_Name);
        if (taskCount === 0) return null;
        
        const count = projectRow.Emp_Name;
        if (Number(count) <= 0) return <span>0</span>;
        return (
          <Chip
            label={count}
            size="small"
            color="info"
            icon={<Person />}
            sx={{ fontWeight: 600, px: 1 }}
          />
        );
      },
    },
    {
      Field_Name: "statusCounts", ColumnHeader: "Status",
      Fied_Data: "string", align: "left", isVisible: 1, isCustomCell: true,
      Cell: ({ row }) => {
        const projectRow = row as unknown as ProjectRow;
        const taskCount = Number(projectRow.Task_Name);
        if (taskCount === 0) {
          return (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.8, color: "#ed6c02", minWidth: 360 }}>
              <span style={{ fontSize: "1.1rem", display: "inline-flex", alignItems: "center" }}>⚠️</span>
              <span style={{ fontWeight: 600, fontSize: "0.82rem" }}>Project works not started yet</span>
            </Box>
          );
        }
        
        const s = projectRow.statusCounts;
        const hasActualSchedules = s.Completed > 0 || ((s as any).Inprocess ?? s["In Progress"] ?? 0) > 0;
        if (!hasActualSchedules) {
          return (
            <Box sx={{ minWidth: 360, display: "flex", alignItems: "center" }}>
              <Chip label={`Not Started (${s.Pending})`} sx={{ background: "#ed6c02", color: "#fff", fontWeight: 600 }} />
            </Box>
          );
        }
        const completedVal = s.Completed;
        const pendingVal = s.Pending;
        const inprocessVal = (s as any).Inprocess ?? s["In Progress"] ?? 0;

        const items = [
          { name: "Completed", count: completedVal },
          { name: "Pending", count: pendingVal },
          { name: "Inprocess", count: inprocessVal }
        ];

        // Sort descending by count
        const sorted = [...items].sort((a, b) => b.count - a.count);
        const rankColors = ["#2e7d32", "#0288d1", "#d32f2f"];
        const colorMap: Record<string, string> = {};
        sorted.forEach((item, index) => {
          colorMap[item.name] = rankColors[index];
        });

        return (
          <Box sx={{ minWidth: 360, display: "flex", alignItems: "center" }}>
            <Stack direction="row" spacing={1}>
              <Chip label={`Completed (${completedVal})`} sx={{ background: colorMap["Completed"], color: "#fff", fontWeight: 600 }} />
              <Chip label={`Pending (${pendingVal})`} sx={{ background: colorMap["Pending"], color: "#fff", fontWeight: 600 }} />
              <Chip label={`Inprocess (${inprocessVal})`} sx={{ background: colorMap["Inprocess"], color: "#fff", fontWeight: 600 }} />
            </Stack>
          </Box>
        );
      },
    },
    {
      Field_Name: "progress", ColumnHeader: "Progress",
      Fied_Data: "string", align: "left", isVisible: 1, isCustomCell: true,
      Cell: ({ row }) => {
        const s = (row as unknown as ProjectRow).statusCounts;
        const total = s.Completed + s.Pending + ((s as any).Inprocess ?? s["In Progress"] ?? 0);
        const pct = total === 0 ? 0 : Math.round((s.Completed / total) * 100);
        return (
          <Box sx={{ width: 160 }}>
            <Typography fontSize={12} mb={0.5}>{pct}%</Typography>
            <LinearProgress variant="determinate" value={pct} sx={{ height: 8, borderRadius: 5 }} />
          </Box>
        );
      },
    },
  ], []);

  // Filter dialog state
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);

  // ── Open dialog: sync pending values FROM applied values ─────────────────
  const handleOpenFilterDialog = useCallback(() => {
    // Sync pending values with applied values so dialog shows current filter state
    setProjectIsActiveFilter(appliedProjectIsActiveFilter);
    setProjectIdFilter(appliedProjectId);
    setTaskTypeIdFilter(appliedTaskTypeId);
    setTaskIdFilter(appliedTaskId);
    setEmployeeIdFilter(appliedEmployeeId);
    setFromDateFilter(appliedFromDate || getTodayString());
    setToDateFilter(appliedToDate || getTodayString());
    setFilterDialogOpen(true);
  }, [appliedProjectIsActiveFilter, appliedProjectId, appliedTaskTypeId, appliedTaskId, appliedEmployeeId, appliedFromDate, appliedToDate]);

  // ── Close dialog: revert pending values to applied values ─────────────────
  const handleCloseFilterDialog = useCallback(() => {
    setFilterDialogOpen(false);
    // Revert pending filter values back to the last applied values
    setProjectIsActiveFilter(appliedProjectIsActiveFilter);
    setProjectIdFilter(appliedProjectId);
    setTaskTypeIdFilter(appliedTaskTypeId);
    setTaskIdFilter(appliedTaskId);
    setEmployeeIdFilter(appliedEmployeeId);
    setFromDateFilter(appliedFromDate || getTodayString());
    setToDateFilter(appliedToDate || getTodayString());
  }, [appliedProjectIsActiveFilter, appliedProjectId, appliedTaskTypeId, appliedTaskId, appliedEmployeeId, appliedFromDate, appliedToDate]);

  // ── Reset all filters to defaults ─────────────────────────────────────────
  const handleResetFilters = useCallback(() => {
    setProjectIsActiveFilter("ACTIVE");
    setAppliedProjectIsActiveFilter("ACTIVE");
    setProjectIdFilter("ALL");
    setTaskTypeIdFilter("ALL");
    setTaskIdFilter("ALL");
    setEmployeeIdFilter("ALL");
    setFromDateFilter(getTodayString());
    setToDateFilter(getTodayString());
    setAppliedProjectId("ALL");
    setAppliedTaskTypeId("ALL");
    setAppliedTaskId("ALL");
    setAppliedEmployeeId("ALL");
    setAppliedFromDate(null);
    setAppliedToDate(null);
    setFilterDialogOpen(false);
    setTableResetKey(prev => prev + 1);
  }, []);


  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Box sx={{ px: 0, pb: 2, pt: 1, minHeight: "100vh" }}>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        {error && <Button onClick={() => loadAllData(true)}>Retry</Button>}

        {/* Expandable Table with Filter button in Header */}
        <Box aria-busy={loading} sx={{ mt: 0, display: !companyKey || loadedCompany !== companyKey ? "none" : "block" }}>
          <FilterableTable
            key={tableResetKey}
            dataArray={filteredGroupedData as unknown as TableRowData[]}
            columns={tableColumns}
            EnableSerialNumber={true}
            showSearch={false}
            showCreateButton={false}
            PDFPrintOption={false}
            ExcelPrintOption={false}
            showMasterTableHeader={false}
            title="Project Overview"
            headerActions={
              <DashboardTopFilterBar
                projectIsActiveFilter={projectIsActiveFilter}
                setProjectIsActiveFilter={setProjectIsActiveFilter}
                projectIdFilter={projectIdFilter}
                setProjectIdFilter={setProjectIdFilter}
                taskTypeIdFilter={taskTypeIdFilter}
                setTaskTypeIdFilter={setTaskTypeIdFilter}
                taskIdFilter={taskIdFilter}
                setTaskIdFilter={setTaskIdFilter}
                employeeIdFilter={employeeIdFilter}
                setEmployeeIdFilter={setEmployeeIdFilter}
                fromDateFilter={fromDateFilter}
                setFromDateFilter={setFromDateFilter}
                toDateFilter={toDateFilter}
                setToDateFilter={setToDateFilter}
                showDateFilters={true}
                projectsFilteredByIsActive={filterDialogOpen ? projectsFilteredByIsActive : EMPTY_ARRAY}
                taskTypes={filterDialogOpen ? taskTypes : EMPTY_ARRAY}
                tasks={filterDialogOpen ? tasks : EMPTY_ARRAY}
                employees={filterDialogOpen ? employees : EMPTY_ARRAY}
                projectEmpSchedules={filterDialogOpen ? projectEmpSchedules : EMPTY_ARRAY}
                projectSchedules={filterDialogOpen ? projectSchedules : EMPTY_ARRAY}
                workData={filterDialogOpen ? workData : EMPTY_ARRAY}
                onSearch={() => {
                  setAppliedProjectIsActiveFilter(projectIsActiveFilter);
                  setAppliedProjectId(projectIdFilter);
                  setAppliedTaskTypeId(taskTypeIdFilter);
                  setAppliedTaskId(taskIdFilter);
                  setAppliedEmployeeId(employeeIdFilter);
                  setAppliedFromDate(fromDateFilter);
                  setAppliedToDate(toDateFilter);
                  setFilterDialogOpen(false);
                }}
                dialogOpen={filterDialogOpen}
                onOpenDialog={handleOpenFilterDialog}
                onCloseDialog={handleCloseFilterDialog}
                onReset={handleResetFilters}
                numEq={numEq}
              />
            }
            isExpendable={true}
            expandableComp={({ row }: { row: Record<string, unknown> }) => {
              const projectRow = row as unknown as ProjectRow;
              return (
                <Box sx={{ width: "100%", overflowX: "auto" }}>
                  <TaskTypeExpandedComponent
                    key={`expanded-tasktypes-${projectRow.Project_Name}-${expandedRefreshKeys[projectRow.Project_Name] || 0}`}
                    projectName={projectRow.Project_Name}
                    projectId={projectRow.Project_Id}
                    appliedTaskTypeId={appliedTaskTypeId}
                    appliedTaskId={appliedTaskId}
                    onDataChange={handleDataChange}
                    onOptimisticScheduleEmpUpdate={handleOptimisticScheduleEmpUpdate}
                    appliedEmployeeId={appliedEmployeeId}
                    projectEmpSchedules={projectEmpSchedules}
                    projectSchedules={projectSchedules}
                    appliedFromDate={appliedFromDate}
                    appliedToDate={appliedToDate}
                    allTaskTypes={taskTypes}
                    allProjects={projects}
                    allTasks={tasks}
                  />
                </Box>
              );
            }}
            tableProps={{
              sx: {
                "& .MuiTableHead-root .MuiTableCell-root": {
                  fontSize: "0.8rem", fontWeight: 600, padding: "6px 16px",
                  backgroundColor: "#f8f9fa", borderBottom: "2px solid #e0e0e0",
                },
                "& .MuiTableBody-root .MuiTableCell-root": {
                  fontSize: "0.8rem", padding: "6px 16px", borderBottom: "1px solid #f0f0f0",
                },
                "& .MuiTableBody-root .MuiTableRow-root:hover": { backgroundColor: "#f9f9f9" },
                "& .MuiTableBody-root tr > td[colspan]": { padding: "0 !important", maxWidth: 0 },
                "& .MuiTableBody-root tr.expandable-row > td, & .MuiTableBody-root tr[class*='expand'] > td:only-child": {
                  padding: "0 !important", width: "100%", maxWidth: 0,
                },
              },
            }}
          />
        </Box>


        {/* AssignTask (Corrections) Dialog */}
        {assignTaskOpen && (
          <AssignTask
            open={assignTaskOpen}
            onClose={() => {
              setAssignTaskOpen(false);
              setCorrectionData(null);
            }}
            onSuccess={handleAssignTaskSuccess}
            loading={assignTaskLoading}
            loadingOn={() => setAssignTaskLoading(true)}
            loadingOff={() => setAssignTaskLoading(false)}
            scheduleData={correctionData}
            mode="create"
          />
        )}

      </Box>
    </LocalizationProvider>
  );
};

export default All;
