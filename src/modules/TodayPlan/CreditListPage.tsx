/* eslint-disable @typescript-eslint/no-explicit-any */
import { getScheduleTickets, scheduleTicketId } from "./scheduleTickets";
import { getTaskAssignmentKey } from "./taskAssignmentKey";
import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useLocation } from "react-router-dom";
import {
  Box,
  Typography,
  Paper,
  IconButton,
  CircularProgress,
  Alert,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Stack,
  Button,
  FormControl,
  type SelectChangeEvent,
  Chip,
  Tooltip,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import RefreshIcon from "@mui/icons-material/Refresh";
import TodayIcon from "@mui/icons-material/Today";
import { toast } from "react-toastify";
import SearchableSelect from "../../Components/SearchableSelect";
import {
  getEnrichedTodayPlan,
  getEmployeeDropdown,
  getProjectDropdown,
  getEnrichedWorkMaster,
  getWorkMaster,
  getProjectScheduleMaster,
  isScheduleCompletedForNextDate,
  clearCaches,
} from "../TodayPlan/todayplan.api";
import type {
  todayplanData,
  CreditListPageProps,
} from "../TodayPlan/todayplan.variable";

import TodayTaskDialog from "../workMaster/TodayTaskDialog";
import { getDashboardCacheSnapshot } from "../Dashboard/All.api";
import type { projectData } from "../Master/Projects/Projects.variables";
import { useAuth } from "../../auth/authContext";

/* ================================================================
   DATE / TIME HELPERS (EXACTLY SAME AS CALENDAR VIEW)
================================================================ */

const getDateOnly = (dateInput: string | Date): string => {
  if (!dateInput) return "";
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

const getCurrentDateFormatted = (): string => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const extractSentinelTime = (dateStr: any): { hours: number; minutes: number; seconds: number } | null => {
  if (!dateStr || typeof dateStr !== "string") return null;
  try {
    if (dateStr.includes("1970-01-01") || dateStr.includes("1900-01-01")) {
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


const removeDuplicates = <T extends {
  Id?: string;
  AN_No?: number;
  Work_Id?: number;
  Sch_Id?: string | number;
  Task_Id?: string | number;
  Emp_Id?: number;
  Task_Assign_dt?: string;
  Work_Dt?: string;
  Sch_Time?: string;
}>(
  items: T[],
  type: "assigned" | "executed"
): T[] => {
  const seen = new Map<string, T>();
  for (const item of items) {
    let key = "";
    if (type === "assigned") {
      const assignDate = item.Task_Assign_dt ? getDateOnly(item.Task_Assign_dt) : "";
      const schId = item.Sch_Id != null ? String(item.Sch_Id).trim() : "";
      const taskId = item.Task_Id != null ? String(item.Task_Id).trim() : "";
      const empId = item.Emp_Id != null ? String(item.Emp_Id).trim() : "";
      const schTime = (item as any).Sch_Time != null ? String((item as any).Sch_Time).trim() : "";

      const assignmentKey = getTaskAssignmentKey(item, assignDate);
      if (assignmentKey) {
        key = assignmentKey;
      } else if (schId && schId !== "0" && schId !== "null" && schId !== "undefined") {
        key = `${schId}_${empId}_${assignDate}`;
      } else {
        key = `${taskId}_${empId}_${assignDate}_${schTime}`;
      }
    } else {
      const workId = (item as any).Work_Id != null ? String((item as any).Work_Id).trim() : "";
      const taskId = item.Task_Id != null ? String(item.Task_Id).trim() : "";
      const empId = item.Emp_Id != null ? String(item.Emp_Id).trim() : "";
      const workDt = (item as any).Work_Dt ? getDateOnly((item as any).Work_Dt) : "";

      if (workId && workId !== "0" && workId !== "null") {
        key = workId;
      } else {
        key = `${taskId}_${empId}_${workDt}`;
      }
    }
    if (key && !seen.has(key)) seen.set(key, item);
  }
  return Array.from(seen.values());
};

/* ================================================================
   WORK STATUS FETCH (EXACTLY SAME AS CALENDAR VIEW)
================================================================ */

const fetchWorkStatuses = async (
  tasks: todayplanData[]
): Promise<Set<string>> => {
  if (tasks.length === 0) return new Set();

  try {
    // Extract the valid employee IDs from tasks to filter our single API response
    const validEmpIds = [...new Set(tasks.map(t => t.Emp_Id).filter(id => id != null))];
    const hasWorkKeysSet = new Set<string>();

    // Fetch ALL work data in ONE request instead of N parallel requests to fix the massive waterfall delay!
    const todayStr = getCurrentDateFormatted();
    const singleResponse = await getWorkMaster({ fromDate: todayStr, toDate: todayStr }, undefined, undefined);
    
    const results = [singleResponse];

    results.forEach(workMasterResponse => {
      if (workMasterResponse.success && workMasterResponse.data.length > 0) {
        workMasterResponse.data.forEach((work: any) => {
          if (validEmpIds.includes(work.Emp_Id)) {
            if (work.Work_Status === "Completed" ||
              work.Work_Status === "Pending" ||
              work.Work_Status === "In Progress" ||
              work.Tot_Minutes > 0) {
            if (work.Sch_Id) {
              const workDate = work.Work_Dt ? getDateOnly(work.Work_Dt) : "";
                hasWorkKeysSet.add(`${work.Sch_Id}_${work.Task_Id}_${workDate}_${work.Emp_Id}`);
              }
            }
          }
        });
      }
    });

    return hasWorkKeysSet;
  } catch (err) {
    console.error("Error fetching work statuses:", err);
    return new Set();
  }
};

const getAssignedTaskKey = (task: todayplanData): string => {
  const assignDate = task.Task_Assign_dt ? getDateOnly(task.Task_Assign_dt) : "";
  const assignmentKey = getTaskAssignmentKey(task, assignDate);
  if (assignmentKey) return assignmentKey;
  const schId = task.Sch_Id != null ? String(task.Sch_Id).trim() : "";
  if (schId && schId !== "0" && schId !== "null" && schId !== "undefined") {
    return `${schId}_${task.Emp_Id}_${assignDate}`;
  }
  return `${task.Task_Id}_${task.Emp_Id}_${assignDate}_${task.Sch_Time || ""}`;
};

const getWorkExistenceKey = (plan: todayplanData): string => {
  const planDate = plan.Task_Assign_dt ? getDateOnly(plan.Task_Assign_dt) : "";
  return plan.Sch_Id ? `${plan.Sch_Id}_${plan.Task_Id}_${planDate}_${plan.Emp_Id}` : "";
};

// ✅ SAME color logic as calendar view — reads from timerRunningKeys and hasWorkKeys
const getTaskBgColor = (
  plan: todayplanData,
  planRowKey: string,
  timerRunningKeys: Set<string>,
  hasWorkKeys: Set<string>
): string => {
  if (timerRunningKeys.has(planRowKey)) return "#e65100";
  const workKey = getWorkExistenceKey(plan);
  if ((workKey && hasWorkKeys.has(workKey)) || Number(plan.Schedule_Sch_Status) === 3 || plan.Ticket_Status === "Closed") return "#2e7d32";
  return "#ffffff";
};

const getTaskTextColor = (bgColor: string): string => {
  if (bgColor === "#ffffff") return "#000000";
  return "#ffffff";
};

const convertToTodayplanData = (task: AssignedTask): todayplanData => {
  return {
    Id: task.Id,
    AN_No: task.AN_No,
    Project_Id: task.Project_Id,
    Sch_Id: task.Sch_Id,
    Task_Levl_Id: task.Task_Levl_Id,
    Task_Id: task.Task_Id,
    Assigned_Emp_Id: task.Assigned_Emp_Id ? parseInt(task.Assigned_Emp_Id) : null,
    Emp_Id: task.Emp_Id,
    Task_Assign_dt: task.Task_Assign_dt,
    Sch_Period: task.Sch_Period,
    Sch_Time: task.Sch_Time,
    EN_Time: task.EN_Time,
    Ord_By: task.Ord_By ? parseInt(task.Ord_By) : null,
    Invovled_Stat: task.Invovled_Stat,
    Schedule_Task_Sch_Timer_Based: task.Schedule_Task_Sch_Timer_Based,
    Task_Desc: task.Task_Name || "",
    Task_Type_Id: task.Schedule_Task_Type_Id || 0,
    Task_Name: task.Task_Name || null,
    Ticket_Id: task.Ticket_Id,
    Ticket_Status: task.Ticket_Status,
    Ticket_Subject: task.Ticket_Subject,
    Emp_Name: task.Emp_Name || undefined,
    Project_Name: task.Project_Name || undefined,
    Schedule_Sch_No: task.Schedule_Sch_No || "",
    Schedule_Sch_Date: task.Schedule_Sch_Date || task.Task_Assign_dt,
    Schedule_Task_Type_Id: task.Schedule_Task_Type_Id || 0,
    Schedule_Sch_Plan_Id: task.Schedule_Sch_Plan_Id || 0,
    Schedule_Sch_Start_Date: task.Schedule_Sch_Start_Date || null,
    Schedule_Sch_End_Date: task.Schedule_Sch_End_Date || null,
    Schedule_Task_Sch_Duaration: task.Schedule_Task_Sch_Duaration || null,
    Schedule_Sch_Status: task.Schedule_Sch_Status || 0,
  };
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
  Sch_Period: string | null;
  Sch_Time: string;
  EN_Time: string;
  Ord_By: string | null;
  Invovled_Stat: number;
  Schedule_Task_Sch_Timer_Based: number;
  Schedule_Sch_No?: string;
  Schedule_Sch_Date?: string;
  Schedule_Task_Type_Id?: number;
  Schedule_Sch_Plan_Id?: number;
  Schedule_Sch_Start_Date?: string | null;
  Schedule_Sch_End_Date?: string | null;
  Schedule_Task_Sch_Duaration?: string | null;
  Schedule_Sch_Status?: number;
  Task_Name?: string;
  Emp_Name?: string;
  Project_Name?: string;
}

/* ================================================================
   MAIN COMPONENT
================================================================ */

const CreditListPage: React.FC<CreditListPageProps> = ({
  title = "Today's Tasks",
}) => {
  const { token, user, currentCompany, isSwitchingCompany } = useAuth();
  const effectiveCompanyId = currentCompany?.companyId ?? user?.Company_Id ?? null;
  const location = useLocation();
  const isComparisonPage = /\/comparisonreports\/?$/i.test(location.pathname);
  const initialSnapshot = useMemo(() => getDashboardCacheSnapshot(), []);

  const [collapseState, setCollapseState] = useState<{ navigationKey: string; collapsed: boolean } | null>(null);
  const collapsed = collapseState?.navigationKey === location.key ? collapseState.collapsed : false;
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [, setAllAssigned] = useState<AssignedTask[]>([]);
  const [, setAllExecuted] = useState<any[]>([]);
  const [scopedAssigned, setScopedAssigned] = useState<AssignedTask[]>([]);
  const [scopedExecuted, setScopedExecuted] = useState<any[]>([]);
  const [filteredPlans, setFilteredPlans] = useState<AssignedTask[]>([]);
  const [projectSchedules, setProjectSchedules] = useState<any[]>(() => initialSnapshot.projectSchedules || []);

  const [hasWorkKeys, setHasWorkKeys] = useState<Set<string>>(new Set());

  const [employees, setEmployees] = useState<Employee[]>(() => (initialSnapshot.employees as unknown as Employee[]) || []);
  const [projectsList, setProjectsList] = useState<projectData[]>(() => (initialSnapshot.projects as unknown as projectData[]) || []);
  const [selectedEmployee, setSelectedEmployee] = useState<string>("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<todayplanData | null>(null);
  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);

  // ✅ timerRunningKeys drives color change in-place — NO page refresh needed
  const [timerRunningKeys, setTimerRunningKeys] = useState<Set<string>>(new Set());

  const lastFetchedCompanyId = useRef<number | null | undefined>(undefined);
  const requestVersionRef = useRef(0);
  const isMounted = useRef(true);

  const loadData = useCallback(
    async (isRefresh = false, companyId?: number | null) => {
      if (!token) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const requestVersion = ++requestVersionRef.current;

      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        if (isMounted.current) setError(null);

        const todayStr = getCurrentDateFormatted();
        const [empRes, todayRes, workRes, projectsRes, schedulesRes] = await Promise.all([
          getEmployeeDropdown(companyId ?? undefined),
          getEnrichedTodayPlan({ from_Task_Assign_dt: todayStr, to_Task_Assign_dt: todayStr }, companyId),
          getEnrichedWorkMaster({ fromDate: todayStr, toDate: todayStr }, companyId),
          getProjectDropdown(companyId ?? undefined).catch(() => []),
          getProjectScheduleMaster().catch(() => []),
        ]);

        if (!isMounted.current || requestVersion !== requestVersionRef.current) return;

        setProjectsList((projectsRes || []) as unknown as projectData[]);
        setProjectSchedules(schedulesRes || []);

        let empList: Employee[] = [];
        if (Array.isArray(empRes)) empList = empRes as Employee[];
        else if ((empRes as any)?.data && Array.isArray((empRes as any).data)) empList = (empRes as any).data;
        else if ((empRes as any)?.items && Array.isArray((empRes as any).items)) empList = (empRes as any).items;

        setEmployees(empList);

        const allowedEmpIds = new Set<number>(empList.map((e) => Number(e.Emp_Id)));

        let todayItems: AssignedTask[] = [];
        if ((todayRes as any)?.data && Array.isArray((todayRes as any).data)) todayItems = (todayRes as any).data;
        else if ((todayRes as any)?.items && Array.isArray((todayRes as any).items)) todayItems = (todayRes as any).items;
        else if (Array.isArray(todayRes)) todayItems = todayRes as AssignedTask[];

        let workItems: any[] = [];
        if ((workRes as any)?.data?.items && Array.isArray((workRes as any).data.items)) workItems = (workRes as any).data.items;
        else if ((workRes as any)?.data && Array.isArray((workRes as any).data)) workItems = (workRes as any).data;
        else if ((workRes as any)?.items && Array.isArray((workRes as any).items)) workItems = (workRes as any).items;
        else if (Array.isArray(workRes)) workItems = workRes;

        const normalizedWork = workItems.map((task: any) => ({
          ...task,
          Task_Name: task.Ticket_Subject || task.Task_Name || task.taskDetails?.Task_Name || `Task ${task.Task_Id}`,
        }));
        const { assigned, executed: processedWork } = await getScheduleTickets(
          todayItems, normalizedWork, schedulesRes || [], companyId
        );
        if (!isMounted.current || requestVersion !== requestVersionRef.current) return;
        const uniqueAssigned = removeDuplicates(assigned, "assigned");
        const scopedA = allowedEmpIds.size > 0
          ? uniqueAssigned.filter((t) => allowedEmpIds.has(Number(t.Emp_Id)))
          : uniqueAssigned;
        const uniqueExecuted = removeDuplicates(processedWork, "executed");

        const scopedE =
          allowedEmpIds.size > 0
            ? uniqueExecuted.filter((t) => allowedEmpIds.has(Number(t.Emp_Id)))
            : uniqueExecuted;

        // O(A + W) indexing instead of O(A * W) nested scan
        const validEmpSet = new Set<number>();
        for (const t of scopedA) {
          if (t.Emp_Id != null) validEmpSet.add(t.Emp_Id);
        }
        const workKeys = new Set<string>();
        const runningBySchKeys = new Set<string>();
        const runningByTaskKeys = new Set<string>();

        for (const work of processedWork) {
          const workDate = work.Work_Dt ? getDateOnly(work.Work_Dt) : "";
          if (
            validEmpSet.has(work.Emp_Id) &&
            work.Sch_Id &&
            (work.Work_Status === "Completed" ||
              work.Work_Status === "Pending" ||
              work.Work_Status === "In Progress" ||
              work.Tot_Minutes > 0)
          ) {
            workKeys.add(`${work.Sch_Id}_${work.Task_Id}_${workDate}_${work.Emp_Id}`);
          }

          const isTimerRunning =
            work.Start_Time &&
            !work.End_Time &&
            (work.Work_Status === null ||
              work.Work_Status === undefined ||
              String(work.Work_Status) === "null" ||
              String(work.Work_Status) === "2" ||
              work.Work_Status === "In Progress");
          if (isTimerRunning && workDate) {
            if (work.Sch_Id) {
              runningBySchKeys.add(`${work.Sch_Id}_${work.Task_Id}_${workDate}_${work.Emp_Id}`);
            }
            runningByTaskKeys.add(`${work.Task_Id}_${workDate}_${work.Emp_Id}`);
          }
        }

        const runningKeys = new Set<string>();
        for (const plan of scopedA) {
          const planDate = plan.Task_Assign_dt ? getDateOnly(plan.Task_Assign_dt) : "";
          if (!planDate) continue;
          const schMatch = plan.Sch_Id && runningBySchKeys.has(`${plan.Sch_Id}_${plan.Task_Id}_${planDate}_${plan.Emp_Id}`);
          const taskMatch = runningByTaskKeys.has(`${plan.Task_Id}_${planDate}_${plan.Emp_Id}`);
          if (schMatch || (taskMatch && !(scheduleTicketId(plan) && Number(plan.Sch_Id) > 0))) {
            runningKeys.add(getAssignedTaskKey(convertToTodayplanData(plan)));
          }
        }

        if (isMounted.current && requestVersion === requestVersionRef.current) {
          setHasWorkKeys(workKeys);
          setTimerRunningKeys(runningKeys);
          setAllAssigned(uniqueAssigned);
          setScopedAssigned(scopedA);
          setAllExecuted(uniqueExecuted);
          setScopedExecuted(scopedE);
        }


      } catch (e) {
        if (requestVersion !== requestVersionRef.current) return;
        console.error("Error loading data:", e);
        if (isMounted.current) {
          setError("Failed loading tasks");
          if (isRefresh) toast.error("Failed to load tasks");
        }
      } finally {
        if (isMounted.current && requestVersion === requestVersionRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token]
  );

  // Company change effect
  useEffect(() => {
    isMounted.current = true;

    if (isSwitchingCompany) return;

    const newCompanyId = effectiveCompanyId;

    if (lastFetchedCompanyId.current === newCompanyId) return;
    lastFetchedCompanyId.current = newCompanyId;

    if (!token) {
      setLoading(false);
      return;
    }

    clearCaches(newCompanyId);
    setSelectedEmployee("");
    setAllAssigned([]);
    setAllExecuted([]);
    setScopedAssigned([]);
    setScopedExecuted([]);
    setHasWorkKeys(new Set());
    setError(null);
    setLoading(true);

    loadData(false, newCompanyId);

    return () => {
      isMounted.current = false;
    };
  }, [effectiveCompanyId, token, isSwitchingCompany, loadData]);

  const projectLookup = useMemo(() => {
    const byId = new Map<number, projectData>();
    const byName = new Map<string, projectData>();
    for (const p of projectsList) {
      if (p.Project_Id != null) byId.set(Number(p.Project_Id), p);
      if (p.Project_Name) byName.set(p.Project_Name.trim().toLowerCase(), p);
    }
    return { byId, byName };
  }, [projectsList]);

  /** Helper to check if project associated with task is active */
  const isProjectActive = useCallback((item: any) => {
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
  }, [projectLookup.byId, projectLookup.byName]);

  // Filter effect based on selected employee, active project status, and completed project schedule date hiding
  useEffect(() => {
    let filtered = scopedAssigned.filter((plan) => isProjectActive(plan));
    if (selectedEmployee) {
      filtered = filtered.filter((plan) => plan.Emp_Id === Number(selectedEmployee));
    }
    const todayStr = getCurrentDateFormatted();
    filtered = filtered.filter(
      (plan) => !isScheduleCompletedForNextDate(plan, projectSchedules, todayStr, scopedExecuted)
    );
    const listedTasks = new Set<string>();
    filtered = filtered.filter((plan) => {
      if (!Number(plan.Task_Id)) return true;
      const key = JSON.stringify([
        Number(plan.Task_Id),
        Number(plan.Project_Id) || 0,
        Number(plan.Sch_Id) || 0,
        scheduleTicketId(plan),
        Number(plan.Emp_Id) || 0,
        plan.Task_Assign_dt ? getDateOnly(plan.Task_Assign_dt) : "",
        formatTime(plan.Sch_Time),
        formatTime(plan.EN_Time),
      ]);
      if (listedTasks.has(key)) return false;
      listedTasks.add(key);
      return true;
    });
    filtered = [...filtered].sort((a, b) => {
      const startDiff = getTimeInSeconds(a.Sch_Time) - getTimeInSeconds(b.Sch_Time);
      if (startDiff !== 0) return startDiff;
      return getTimeInSeconds(a.EN_Time) - getTimeInSeconds(b.EN_Time);
    });
    setFilteredPlans(filtered);
  }, [selectedEmployee, scopedAssigned, isProjectActive, projectSchedules, scopedExecuted]);

  // Listen for work-created events
  useEffect(() => {
    const handleWorkCreated = () => {
      clearCaches(effectiveCompanyId);
      loadData(true, effectiveCompanyId);
    };
    window.addEventListener("work-created", handleWorkCreated);
    return () => {
      window.removeEventListener("work-created", handleWorkCreated);
    };
  }, [effectiveCompanyId, loadData]);

  // ✅ Listen for timer events from other tabs/components (same as calendar view)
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

  const handleEmployeeChange = (event: SelectChangeEvent) => {
    setSelectedEmployee(event.target.value);
  };

  const handleRefresh = () => {
    clearCaches(effectiveCompanyId);
    loadData(true, effectiveCompanyId);
  };

  const handleViewClick = (plan: AssignedTask) => {
    const convertedPlan = convertToTodayplanData(plan);
    const rowKey = getAssignedTaskKey(convertedPlan);
    setSelectedRowKey(rowKey);
    setSelectedPlan(convertedPlan);
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setSelectedPlan(null);
    setSelectedRowKey(null);

    const todayplanDataArray = scopedAssigned.map(convertToTodayplanData);
    fetchWorkStatuses(todayplanDataArray)
      .then((workKeys) => {
        if (isMounted.current) {
          setHasWorkKeys(workKeys);
        }
      })
      .catch((err) => console.error("Error refreshing work status:", err));
  };

  // ✅ SAME method as calendar view: update timerRunningKeys state AND dispatch window event
  const handleTimerStart = () => {
    if (!selectedRowKey) return;
    setTimerRunningKeys((prev) => new Set(prev).add(selectedRowKey));
    window.dispatchEvent(new CustomEvent("timer-start", { detail: { rowKey: selectedRowKey } }));
  };

  // ✅ SAME method as calendar view: update timerRunningKeys state AND dispatch window event
  const handleTimerStop = () => {
    if (!selectedRowKey) return;
    setTimerRunningKeys((prev) => {
      const next = new Set(prev);
      next.delete(selectedRowKey);
      return next;
    });
    window.dispatchEvent(new CustomEvent("timer-stop", { detail: { rowKey: selectedRowKey } }));
  };

  const todayDateForDisplay = useMemo(() => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${day}-${month}-${year}`;
  }, []);

  // The LoadingScreen now handles its own 3-spin minimum display natively!

  return (
    <Box width="100%" id="today-plan-inner">
      {(loading || isSwitchingCompany) && (
        <Box display="flex" justifyContent="center" py={4}>
          <CircularProgress />
        </Box>
      )}
      <Paper sx={{ borderRadius: 2, boxShadow: 3 }}>
        <Box
          sx={{
            p: 1.5,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            bgcolor: "#f5f5f5",
            borderTopLeftRadius: 8,
            borderTopRightRadius: 8,
            flexWrap: "wrap",
            gap: 1,
          }}
        >
          <Box display="flex" alignItems="center" gap={1} flexWrap="wrap">
            <TodayIcon color="primary" fontSize="small" />
            <Typography fontWeight={700} fontSize="0.95rem">{title}</Typography>
            <Chip label={todayDateForDisplay} size="small" color="primary" variant="outlined" />
          </Box>

          <Box display="flex" alignItems="center" gap={1} flexWrap="wrap">
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mr: 1 }}>
              <Tooltip title="Has Work Entry (Green)">
                <Box sx={{ width: 14, height: 14, borderRadius: "50%", backgroundColor: "#2e7d32" }} />
              </Tooltip>
              <Tooltip title="Timer Running (Dark Orange)">
                <Box sx={{ width: 14, height: 14, borderRadius: "50%", backgroundColor: "#e65100" }} />
              </Tooltip>
              <Tooltip title="New / Unstarted (White)">
                <Box sx={{ width: 14, height: 14, borderRadius: "50%", backgroundColor: "#ffffff", border: "1px solid #ccc" }} />
              </Tooltip>
            </Stack>

            <FormControl size="small" sx={{ minWidth: 160 }}>
              <SearchableSelect
                value={selectedEmployee}
                onChange={handleEmployeeChange}
                displayEmpty
                disabled={refreshing}
                sx={{ backgroundColor: "#fff", borderRadius: 1, fontSize: "0.85rem", height: 40 }}
                renderValue={(selected: any) => {
                  if (!selected || selected === "___empty___") return "All Employees";
                  const emp = employees.find((e) => String(e.Emp_Id) === selected);
                  return emp?.Emp_Name || selected;
                }}
                searchPlaceholder="Search employee..."
                allOptionLabel="All Employees"
                allOptionValue=""
                options={employees.map((emp: Employee) => ({
                  value: emp.Emp_Id.toString(),
                  label: emp.Emp_Name
                }))}
              />
            </FormControl>

            <Tooltip title="Refresh Data">
              <IconButton size="small" onClick={handleRefresh} disabled={refreshing || loading} sx={{ bgcolor: "#fff" }}>
                <RefreshIcon fontSize="small" />
              </IconButton>
            </Tooltip>

            <Button
              size="small"
              aria-label={collapsed ? "View more" : "View less"}
              aria-expanded={!collapsed}
              onClick={() => setCollapseState({ navigationKey: location.key, collapsed: !collapsed })}
              endIcon={collapsed ? <ExpandMoreIcon /> : <ExpandLessIcon />}
              sx={{ bgcolor: "#fff", textTransform: "none", whiteSpace: "nowrap" }}
            >
              {collapsed ? "View more" : "View less"}
            </Button>
          </Box>
        </Box>

        {!collapsed && (
          <Box sx={{ p: { xs: 0.75, sm: 1.5 } }}>
            {refreshing && (
              <Box display="flex" justifyContent="center" p={3}>
                <CircularProgress size={32} />
              </Box>
            )}

            {!refreshing && error && (
              <Alert severity="error" sx={{ mt: 1, mb: 1 }}>{error}</Alert>
            )}

            {!refreshing && !error && filteredPlans.length === 0 && (
              <Alert severity="info" sx={{ mt: 1, mb: 1 }}>
                {scopedAssigned.length === 0
                  ? `No tasks found for today (${todayDateForDisplay}) in ${currentCompany?.companyName || "this company"}`
                  : "No tasks match your filters"}
              </Alert>
            )}

            {!refreshing && !error && filteredPlans.length > 0 && (
              <TableContainer sx={{ mt: 1, maxHeight: { xs: "calc(100vh - 260px)", sm: 500 }, overflowX: "auto", width: "100%" }}>
                <Table size="small" stickyHeader sx={{ minWidth: 260 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ px: 0.75, py: 1 }}><strong>Task Name</strong></TableCell>
                      <TableCell sx={{ px: 0.75, py: 1, fontSize: "0.95rem" }}><strong>Time</strong></TableCell>
                      <TableCell align="center" sx={{ px: 0.75, py: 1, fontSize: "0.95rem" }}><strong>Action</strong></TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredPlans.map((plan) => {
                      const todayplanDataObj = convertToTodayplanData(plan);
                      const planRowKey = getAssignedTaskKey(todayplanDataObj);
                      const uniqueKey = planRowKey;

                      // ✅ Color computed inline from state — no refresh needed
                      const bgColor = getTaskBgColor(todayplanDataObj, planRowKey, timerRunningKeys, hasWorkKeys);
                      const textColor = getTaskTextColor(bgColor);

                      const startTime = formatTime(plan.Sch_Time);
                      const endTime = formatTime(plan.EN_Time);
                      const timeDisplay = startTime && endTime ? `${startTime} - ${endTime}` : startTime || endTime || "Time not set";
                      const displayTaskName = plan.Task_Name || `Task ${plan.Task_Id}`;

                      return (
                        <TableRow
                          key={uniqueKey}
                          sx={{
                            backgroundColor: bgColor,
                            // ✅ Smooth transition — no re-mount, no refresh
                            transition: "background-color 0.3s ease",
                            ...(!isComparisonPage && { "&:hover": { filter: "brightness(0.92)" } }),
                          }}
                        >
                          <TableCell sx={{ px: 0.75, py: 1 }}>
                            <Typography variant="body2" fontWeight={600} color={textColor} sx={{ fontSize: "1rem" }}>
                              {displayTaskName}
                            </Typography>
                          </TableCell>
                          <TableCell sx={{ px: 0.75, py: 1 }}>
                            <Tooltip
                              title={`Start: ${startTime || "Not set"} | End: ${endTime || "Not set"}`}
                              disableHoverListener={isComparisonPage}
                            >
                              <Typography variant="body2" color={textColor} sx={{ fontSize: "0.95rem" }}>{timeDisplay}</Typography>
                            </Tooltip>
                          </TableCell>
                          <TableCell align="center" sx={{ px: 0.75, py: 1 }}>
                            <Button
                              variant="contained"
                              size="small"
                              onClick={() => handleViewClick(plan)}
                              sx={{
                                textTransform: "none",
                                borderRadius: 30,
                                backgroundColor: "rgba(255,255,255,0.25)",
                                color: textColor,
                                fontWeight: 700,
                                minWidth: 50,
                                fontSize: "0.95rem",
                                "&:hover": {
                                  backgroundColor: isComparisonPage
                                    ? "rgba(255,255,255,0.25)"
                                    : "rgba(255,255,255,0.4)",
                                  ...(isComparisonPage && { boxShadow: "none" }),
                                },
                              }}
                            >
                              New
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>
        )}
      </Paper>

      <TodayTaskDialog
        open={dialogOpen}
        onClose={handleCloseDialog}
        onSuccess={() => {
          clearCaches(effectiveCompanyId);
          loadData(true, effectiveCompanyId);
          setDialogOpen(false);
          setSelectedPlan(null);
          setSelectedRowKey(null);
          window.dispatchEvent(new CustomEvent("work-created"));
        }}
        selectedPlan={selectedPlan}
        isEditMode={false}
        onTimerStart={handleTimerStart}
        onTimerStop={handleTimerStop}
      />
    </Box>
  );
};

export default CreditListPage;
