/* eslint-disable @typescript-eslint/no-explicit-any */
import { matchesAssignmentSchedule } from "./scheduleTickets";
import { toast } from "react-toastify";
import { fetchLink, clearFetchCache } from "../../Components/customFetch";
import type {
    todayplanData,
    WorkMasterData,
    BasicApiResponse,
    ListApiResponse,
    WorkMasterApiResponse,
    TodayPlanQueryParams,
    WorkMasterQueryParams,
    EmployeeDropdown,
    TaskDropdown,
    ProjectDropdown,
    WorkStatistics
} from "./todayplan.variable";

// Base API URLs
const todayplanAPI = "masters/projectScheduleEmp/list";
const workMasterAPI = "masters/workMaster";
const employeeAPI = "masters/employees";
const taskAPI = "masters/tasks";
const projectAPI = "masters/project";
const workStatisticsAPI = "masters/workMaster/statistics";

// Cache for master data — keyed by companyId so switching companies never serves stale data
const tasksCache = new Map<string, TaskDropdown[]>();
const employeesCache = new Map<string, EmployeeDropdown[]>();
const projectsCache = new Map<string, ProjectDropdown[]>();

// Promise caches to avoid duplicate/overlapping API requests
const tasksPromises = new Map<string, Promise<TaskDropdown[]>>();
const employeesPromises = new Map<string, Promise<EmployeeDropdown[]>>();
const projectsPromises = new Map<string, Promise<ProjectDropdown[]>>();

// Track the last company so we can detect a switch
let lastCompanyId: string | null = null;

// ✅ FIX: Clear all caches completely (for logout)
export const clearAllCaches = () => {
    clearFetchCache();
    tasksCache.clear();
    employeesCache.clear();
    projectsCache.clear();
    tasksPromises.clear();
    employeesPromises.clear();
    projectsPromises.clear();
    lastCompanyId = null;
};

// ✅ FIX: Call this whenever the active company changes (called from CreditListPage useEffect)
export const clearCaches = (companyId?: number | null) => {
    const key = companyId != null ? String(companyId) : "__default__";
    if (lastCompanyId !== null && lastCompanyId !== key) {
        // Company actually changed — wipe all cached data
        clearFetchCache();
        tasksCache.clear();
        employeesCache.clear();
        projectsCache.clear();
        tasksPromises.clear();
        employeesPromises.clear();
        projectsPromises.clear();
    }
    lastCompanyId = key;
};

// Helper to build query string from params
const buildQueryString = (params?: TodayPlanQueryParams | WorkMasterQueryParams): string => {
    if (!params) return '';
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
            queryParams.append(key, String(value));
        }
    });
    const queryString = queryParams.toString();
    return queryString ? `?${queryString}` : '';
};

// Helper to extract time from ISO string
export const extractTimeFromISO = (isoString: string): string => {
    if (!isoString) return "";
    try {
        const date = new Date(isoString);
        if (isNaN(date.getTime())) return "";
        const hours = date.getUTCHours();
        const minutes = date.getUTCMinutes().toString().padStart(2, '0');
        const ampm = hours >= 12 ? 'PM' : 'AM';
        const hour12 = hours % 12 || 12;
        return `${hour12}:${minutes} ${ampm}`;
    } catch {
        return "";
    }
};

// Process Work Master data
const processWorkMasterResponse = (items: any[]): WorkMasterData[] => {
    if (!items || !Array.isArray(items)) return [];
    return items.map(item => {
        const projId = item.Project_Id
            ?? item.project_id
            ?? item.Project_ID
            ?? item.Sch_Project_Id
            ?? item.sch_project_id
            ?? item.taskDetails?.Project_Id
            ?? item.projectDetails?.Project_Id;
        const projName = item.Project_Name
            ?? item.project_name
            ?? item.Project_NAME
            ?? item.Sch_Project_Name
            ?? item.sch_project_name
            ?? item.taskDetails?.Project_Name
            ?? item.projectDetails?.Project_Name;
        return {
            ...item,
            SNo: String(item.SNo || ''),
            Work_Id: String(item.Work_Id || ''),
            Sch_Id: String(item.Sch_Id || ''),
            Task_Id: String(item.Task_Id || ''),
            Emp_Id: Number(item.Emp_Id) || 0,
            Work_Dt: item.Work_Dt || '',
            Work_Done: item.Work_Done || null,
            Start_Time: item.Start_Time || '',
            End_Time: item.End_Time || '',
            Tot_Minutes: Number(item.Tot_Minutes) || 0,
            Work_Status: item.Work_Status || 'Pending',
            Entry_By: item.Entry_By || null,
            Entry_Date: item.Entry_Date || '',
            Update_By: item.Update_By || null,
            Update_Date: item.Update_Date || null,
            Process_Id: item.Process_Id || null,
            parameters: item.parameters || [],
            Sch_No: item.Sch_No || null,
            Sch_Date: item.Sch_Date || null,
            Sch_Start_Date: item.Sch_Start_Date || null,
            Sch_End_Date: item.Sch_End_Date || null,
            Task_Type_Id: item.Task_Type_Id || null,
            Sch_Plan_Id: item.Sch_Plan_Id || null,
            Task_Sch_Timer_Based: item.Task_Sch_Timer_Based || null,
            Sch_Est_Start_Time: item.Sch_Est_Start_Time || null,
            Sch_Est_End_Time: item.Sch_Est_End_Time || null,
            Task_Sch_Duaration: item.Task_Sch_Duaration || null,
            Sch_Status: item.Sch_Status || null,
            Task_Name: item.Task_Name || item.taskDetails?.Task_Name || null,
            Project_Id: projId != null && projId !== "" ? String(projId) : null,
            Project_Name: projName != null ? String(projName) : null
        };
    });
};

// ✅ FIX: Accept companyId as cache key; always bypass cache on company switch
export const getTaskDropdown = async (
    companyId?: number | null,
    loadingOn?: () => void,
    loadingOff?: () => void,
    forceRefresh: boolean = false
): Promise<TaskDropdown[]> => {
    const key = (companyId != null ? String(companyId) : lastCompanyId) || "__default__";
    if (tasksCache.has(key) && !forceRefresh) {
        return tasksCache.get(key)!;
    }
    if (tasksPromises.has(key) && !forceRefresh) {
        return tasksPromises.get(key)!;
    }
    const promise = (async () => {
        try {
            const res = await fetchLink<BasicApiResponse>({
                address: taskAPI,
                method: "GET",
                loadingOn,
                loadingOff,
                bypassCache: forceRefresh
            });
            if (res && res.success) {
                const data = (res.data as unknown as TaskDropdown[]) || [];
                tasksCache.set(key, data);
                return data;
            } else {
                toast.error(res?.message || "Failed to load Tasks");
                return [];
            }
        } catch (e: unknown) {
            console.error("getTaskDropdown Error:", e);
            toast.error("Network error loading Tasks");
            return [];
        } finally {
            tasksPromises.delete(key);
        }
    })();
    tasksPromises.set(key, promise);
    return promise;
};

// ✅ FIX: Accept companyId as cache key; always bypass cache on company switch
export const getEmployeeDropdown = async (
    companyId?: number | null,
    loadingOn?: () => void,
    loadingOff?: () => void,
    forceRefresh: boolean = false
): Promise<EmployeeDropdown[]> => {
    const key = (companyId != null ? String(companyId) : lastCompanyId) || "__default__";
    if (employeesCache.has(key) && !forceRefresh) {
        return employeesCache.get(key)!;
    }
    if (employeesPromises.has(key) && !forceRefresh) {
        return employeesPromises.get(key)!;
    }
    const promise = (async () => {
        try {
            const res = await fetchLink<BasicApiResponse>({
                address: employeeAPI,
                method: "GET",
                loadingOn,
                loadingOff,
                bypassCache: forceRefresh
            });
            if (res && res.success) {
                const data = (res.data as unknown as EmployeeDropdown[]) || [];
                employeesCache.set(key, data);
                return data;
            } else {
                toast.error(res?.message || "Failed to load Employees");
                return [];
            }
        } catch (e: unknown) {
            console.error("getEmployeeDropdown Error:", e);
            toast.error("Network error loading Employees");
            return [];
        } finally {
            employeesPromises.delete(key);
        }
    })();
    employeesPromises.set(key, promise);
    return promise;
};

// ✅ FIX: Accept companyId as cache key; always bypass cache on company switch
export const getProjectDropdown = async (
    companyId?: number | null,
    loadingOn?: () => void,
    loadingOff?: () => void,
    forceRefresh: boolean = false
): Promise<ProjectDropdown[]> => {
    const key = (companyId != null ? String(companyId) : lastCompanyId) || "__default__";
    if (projectsCache.has(key) && !forceRefresh) {
        return projectsCache.get(key)!;
    }
    if (projectsPromises.has(key) && !forceRefresh) {
        return projectsPromises.get(key)!;
    }
    const promise = (async () => {
        try {
            const res = await fetchLink<BasicApiResponse>({
                address: projectAPI,
                method: "GET",
                loadingOn,
                loadingOff,
                bypassCache: forceRefresh
            });
            if (res && res.success) {
                const data = (res.data as unknown as ProjectDropdown[]) || [];
                projectsCache.set(key, data);
                return data;
            } else {
                toast.error(res?.message || "Failed to load Projects");
                return [];
            }
        } catch (e: unknown) {
            console.error("getProjectDropdown Error:", e);
            return [];
        } finally {
            projectsPromises.delete(key);
        }
    })();
    projectsPromises.set(key, promise);
    return promise;
};

// Date helper
export const getDateOnly = (dateInput: string | Date | null | undefined): string => {
    if (!dateInput) return "";
    if (typeof dateInput === "string") {
        const s = dateInput.trim();
        if (s.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
        if (/^\d{2}-\d{2}-\d{4}/.test(s)) {
            const parts = s.slice(0, 10).split("-");
            return `${parts[2]}-${parts[1]}-${parts[0]}`;
        }
        if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) {
            const parts = s.slice(0, 10).split("/");
            return `${parts[2]}-${parts[1]}-${parts[0]}`;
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

// Fetch Project Schedule Master list (http://localhost:5001/api/masters/projectSchedule/)
export const getProjectScheduleMaster = async (
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<any[]> => {
    try {
        const res = await fetchLink<BasicApiResponse>({
            address: "masters/projectSchedule/",
            method: "GET",
            loadingOn,
            loadingOff
        });
        if (res && res.success) {
            let items: any[] = [];
            if (res.data && Array.isArray(res.data)) {
                items = res.data;
            } else if (res.data && (res.data as any).data && Array.isArray((res.data as any).data)) {
                items = (res.data as any).data;
            } else if (res.data && (res.data as any).items && Array.isArray((res.data as any).items)) {
                items = (res.data as any).items;
            } else if (Array.isArray(res)) {
                items = res as any[];
            }
            return items;
        }
        return [];
    } catch (e: unknown) {
        console.error("getProjectScheduleMaster Error:", e);
        return [];
    }
};

/**
 * Checks whether a task schedule card should be HIDDEN on future dates
 * after the schedule itself has been completed.
 * Note: Completing work date and saving Task Process in TodayTaskDialog
 * does NOT hide this card. Only when the schedule itself is completed
 * (Status 3 = Completed) will future date cards be hidden.
 *
 * Example: Schedule assigned for 12-10-2026 and 13-10-2026:
 * - When schedule is completed for 12-10-2026:
 *   - 12-10-2026 card remains visible (assignDate <= completionDate)
 *   - 13-10-2026 card is hidden from view (assignDate > completionDate)
 */
const scheduleIndexCache = new WeakMap<any[], Map<string, any>>();
const executedCompletionIndexCache = new WeakMap<
    any[],
    { byEmpSch: Map<string, string>; byEmpTask: Map<string, string> }
>();

const getScheduleIndex = (projectSchedules: any[]): Map<string, any> => {
    let map = scheduleIndexCache.get(projectSchedules);
    if (!map) {
        map = new Map<string, any>();
        for (const s of projectSchedules) {
            const id = String(s?.schId ?? s?.Sch_Id ?? s?.id ?? "").trim();
            if (id && !map.has(id)) {
                map.set(id, s);
            }
        }
        scheduleIndexCache.set(projectSchedules, map);
    }
    return map;
};

const getExecutedCompletionIndex = (executedWorks: any[]) => {
    let cached = executedCompletionIndexCache.get(executedWorks);
    if (!cached) {
        const byEmpSch = new Map<string, string>();
        const byEmpTask = new Map<string, string>();
        for (const w of executedWorks) {
            const empId = Number(w?.Emp_Id ?? w?.empId ?? 0);
            if (empId <= 0) continue;
            const isTaskProcess = Number(w?.Process_Id ?? w?.Task_Process ?? w?.process_id ?? 0) === 1;
            if (!isTaskProcess) continue;
            const isWorkCompleted =
                Number(w?.Work_Status) === 3 ||
                String(w?.Work_Status ?? "").trim().toLowerCase() === "completed";
            if (!isWorkCompleted) continue;

            const dt = getDateOnly(w?.Work_Dt || w?.workDt);
            if (!dt) continue;

            const wSchId = String(w?.Sch_Id ?? w?.schId ?? "").trim();
            const wTaskId = String(w?.Task_Id ?? w?.taskId ?? "").trim();
            if (wSchId) {
                const schKey = `${empId}::${wSchId}::${wTaskId}`;
                const prev = byEmpSch.get(schKey);
                if (!prev || dt < prev) byEmpSch.set(schKey, dt);
            }
            if (wTaskId) {
                const taskKey = `${empId}::${wTaskId}`;
                const prev = byEmpTask.get(taskKey);
                if (!prev || dt < prev) byEmpTask.set(taskKey, dt);
            }
        }
        cached = { byEmpSch, byEmpTask };
        executedCompletionIndexCache.set(executedWorks, cached);
    }
    return cached;
};

export const isScheduleCompletedForNextDate = (
    plan: any,
    projectSchedules: any[],
    targetDate?: string | Date,
    executedWorks?: any[]
): boolean => {
    if (!plan) return false;

    const assignDate = getDateOnly(
        plan.Task_Assign_dt ||
        plan.Schedule_Sch_Date ||
        plan.Sch_Date ||
        plan.Schedule_Sch_Start_Date ||
        plan.rawAssignedDate ||
        plan.rawWorkDate ||
        plan.Work_Dt ||
        plan.date ||
        plan.dateObj ||
        plan.dateStr
    );
    if (!assignDate && !targetDate) return false;

    const rawSchId = plan.Sch_Id ?? plan.schId ?? plan.Schedule_Sch_Id;
    const rawSchStr = rawSchId != null ? String(rawSchId).trim() : "";
    const schId =
        rawSchStr !== "" &&
        rawSchStr !== "0" &&
        rawSchStr !== "null" &&
        rawSchStr !== "undefined"
            ? rawSchStr
            : "";

    // Check per-employee Task Process (Process_Id === 1) + Completed status in executedWorks.
    // Only hides future date cards for the specific employee who completed it.
    if (executedWorks && Array.isArray(executedWorks) && executedWorks.length > 0) {
        const planEmpId = Number(plan.Emp_Id ?? plan.empId ?? 0);
        const planTaskId = String(plan.Task_Id ?? plan.taskId ?? "").trim();
        if (planEmpId > 0 && (schId || planTaskId)) {
            const idx = getExecutedCompletionIndex(executedWorks);
            const empCompletionDate = schId
                ? idx.byEmpSch.get(`${planEmpId}::${schId}::${planTaskId}`)
                : (planTaskId ? idx.byEmpTask.get(`${planEmpId}::${planTaskId}`) : undefined);

            if (empCompletionDate) {
                const checkDt = targetDate ? getDateOnly(targetDate) : "";
                if (
                    (checkDt && checkDt > empCompletionDate) ||
                    (assignDate && assignDate > empCompletionDate)
                ) {
                    return true;
                }
            }
        }
    }

    // 1. Find matching master schedule from masters/projectSchedule/ (O(1) WeakMap lookup)
    const schedule =
        schId && Array.isArray(projectSchedules) && projectSchedules.length > 0
            ? getScheduleIndex(projectSchedules).get(schId) ?? null
            : null;
    const masterSch = matchesAssignmentSchedule(plan, schedule) ? schedule : null;

    // Check if the SCHEDULE itself is completed (Status 3 = Completed)
    const isMasterCompleted = masterSch
        ? (Number(masterSch.schStatus ?? masterSch.Sch_Status ?? masterSch.status) === 3 ||
            String(masterSch.schStatus ?? masterSch.Sch_Status ?? masterSch.status).toLowerCase() === "completed")
        : (Number(plan.Schedule_Sch_Status) === 3 || String(plan.Schedule_Sch_Status).toLowerCase() === "completed");

    // Check if the TICKET itself is closed (Ticket_Status === 'closed' or Status === 'closed')
    const rawTicketStatus = String(
        plan.Ticket_Status ??
        plan.ticket_status ??
        plan.ticketStatus ??
        (plan.Ticket_Id || plan.ticketId || plan.Schedule_Ticket_Id ? plan.Status : undefined) ??
        masterSch?.Ticket_Status ??
        masterSch?.ticket_status ??
        masterSch?.ticketStatus ??
        (masterSch?.Ticket_Id || masterSch?.ticketId ? masterSch?.Status : "") ??
        ""
    ).trim().toLowerCase();
    const isTicketClosed = rawTicketStatus === "closed";

    const isCompletedOrClosed = isMasterCompleted || isTicketClosed;

    // Start date of the schedule / task
    const startDate = getDateOnly(
        plan.Schedule_Sch_Start_Date ||
        plan.Schedule_Sch_Date ||
        plan.Task_Assign_dt ||
        plan.Sch_Date ||
        plan.rawAssignedDate ||
        plan.rawWorkDate ||
        plan.Work_Dt ||
        plan.date ||
        plan.dateObj ||
        plan.dateStr ||
        masterSch?.schStartDate ||
        masterSch?.schDate ||
        masterSch?.Sch_Start_Date ||
        masterSch?.Sch_Date
    );

    // If schedule is NOT completed AND ticket is NOT closed:
    // It MUST display on next next days (from startDate onwards).
    // Only hide if targetDate is strictly before startDate.
    if (!isCompletedOrClosed) {
        if (targetDate && startDate) {
            const checkDt = getDateOnly(targetDate);
            if (checkDt && checkDt < startDate) {
                return true;
            }
        }
        return false;
    }

    // 2. Determine completion date of the schedule or closed ticket
    let completionDate = getDateOnly(
        masterSch?.schCompDate ||
        masterSch?.Sch_Comp_Date ||
        masterSch?.Sch_Comp_date ||
        plan.Sch_Comp_Date ||
        plan.Schedule_Sch_Comp_Date
    );

    if (!completionDate && masterSch) {
        completionDate = getDateOnly(
            masterSch.updateDate ||
            masterSch.Update_Date ||
            masterSch.schEndDate ||
            masterSch.Sch_End_Date ||
            masterSch.schDate ||
            masterSch.Sch_Date
        );
    }

    if (!completionDate) {
        completionDate = getDateOnly(
            plan.Task_Assign_dt ||
            plan.Schedule_Sch_Date ||
            plan.Sch_Date ||
            plan.Schedule_Sch_Start_Date ||
            plan.rawAssignedDate ||
            plan.rawWorkDate ||
            plan.Work_Dt ||
            new Date()
        );
    }

    // When schedule is completed:
    // - On dates from startDate up to completionDate (startDate <= checkDt <= completionDate):
    //   Assign details display (returns false)
    // - On next next date (checkDt > completionDate):
    //   No display (returns true -> hidden from view)
    // - Before startDate (checkDt < startDate):
    //   No display (returns true -> hidden from view)
    if (targetDate) {
        const checkDt = getDateOnly(targetDate);
        if (checkDt) {
            if (startDate && checkDt < startDate) {
                return true;
            }
            if (completionDate && checkDt > completionDate) {
                return true;
            }
            return false;
        }
    }

    if (assignDate) {
        if (startDate && assignDate < startDate) {
            return true;
        }
        if (completionDate && assignDate > completionDate) {
            return true;
        }
    }

    return false;
};


// Get work statistics
export const getWorkStatistics = async (
    empId?: number,
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<WorkStatistics[]> => {
    try {
        const queryString = empId ? `?empId=${empId}` : '';
        const url = `${workStatisticsAPI}${queryString}`;
        const res = await fetchLink<BasicApiResponse>({
            address: url,
            method: "GET",
            loadingOn,
            loadingOff
        });
        if (res && res.success && res.data) {
            return res.data as unknown as WorkStatistics[];
        }
        return [];
    } catch (e: unknown) {
        console.error("getWorkStatistics Error:", e);
        return [];
    }
};

// Get Work Master data
export const getWorkMaster = async (
    params?: WorkMasterQueryParams,
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<{
    success: boolean;
    message: string;
    data: WorkMasterData[];
}> => {
    try {
        const queryString = buildQueryString(params);
        const url = `${workMasterAPI}${queryString}`;
        const res = await fetchLink<WorkMasterApiResponse>({
            address: url,
            method: "GET",
            loadingOn,
            loadingOff
        });
        if (res && res.success) {
            let items: any[] = [];
            if (res.data && Array.isArray(res.data)) {
                items = res.data;
            } else if (res.data && (res.data as any).data && Array.isArray((res.data as any).data)) {
                items = (res.data as any).data;
            } else if (res.data && (res.data as any).items && Array.isArray((res.data as any).items)) {
                items = (res.data as any).items;
            }
            return {
                success: true,
                message: res.message || 'Success',
                data: processWorkMasterResponse(items)
            };
        } else {
            toast.error(res?.message || "Failed to load Work Master data");
            return {
                success: false,
                message: res?.message || "Failed to load Work Master data",
                data: []
            };
        }
    } catch (e: unknown) {
        console.error("getWorkMaster Error:", e);
        toast.error("Network error loading Work Master data");
        return {
            success: false,
            message: "Network error loading Work Master data",
            data: []
        };
    }
};

// Get enriched Work Master data
export const getEnrichedWorkMaster = async (
    params?: WorkMasterQueryParams,
    companyId?: number | null,
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<{
    success: boolean;
    message: string;
    data: WorkMasterData[];
}> => {
    try {
        const [response, employees, projects] = await Promise.all([
            getWorkMaster(params, loadingOn, loadingOff),
            getEmployeeDropdown(companyId),
            getProjectDropdown(companyId).catch(() => [])
        ]);
        if (!response.success) return response;
        if (response.data.length === 0) return response;

        // ✅ FIX: pass companyId so it uses the cached dropdown data already requested
        const employeeMap = new Map(employees.map(e => [String(e.Emp_Id), e.Emp_Name]));
        const projectMap = new Map(projects.map(p => [String(p.Project_Id), p.Project_Name]));

        for (const item of response.data) {
            const pId = item.Project_Id || (item as any).project_id || (item as any).Sch_Project_Id;
            const pName = item.Project_Name || (pId ? projectMap.get(String(pId)) : undefined);
            item.Emp_Name = employeeMap.get(String(item.Emp_Id)) || `Employee ${item.Emp_Id}`;
            item.Project_Id = pId ? String(pId) : item.Project_Id;
            item.Project_Name = pName || item.Project_Name;
        }
        return response;
    } catch (e: unknown) {
        console.error("getEnrichedWorkMaster Error:", e);
        return {
            success: false,
            message: "Error enriching Work Master data",
            data: []
        };
    }
};

// ✅ FIX: Accept companyId so dropdowns are fetched with correct company context
export const getEnrichedTodayPlan = async (
    params?: TodayPlanQueryParams,
    companyId?: number | null,
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<ListApiResponse> => {
    try {
        const queryString = buildQueryString(params);
        const url = `${todayplanAPI}${queryString}`;
        const [res, employees, projects] = await Promise.all([
            fetchLink<BasicApiResponse>({
                address: url,
                method: "GET",
                loadingOn,
                loadingOff
            }),
            getEmployeeDropdown(companyId),
            getProjectDropdown(companyId)
        ]);

        if (res && res.success) {
            const responseData = res.data as any;
            let dataArray: any[] = [];

            if (responseData && typeof responseData === 'object' && 'data' in responseData) {
                dataArray = Array.isArray(responseData.data) ? responseData.data : [];
            } else if (Array.isArray(responseData)) {
                dataArray = responseData;
            } else if (responseData && Array.isArray(responseData.items)) {
                dataArray = responseData.items;
            } else if (Array.isArray(res.data)) {
                dataArray = res.data;
            }

            const employeeMap = new Map(employees.map(e => [String(e.Emp_Id), e.Emp_Name]));
            const projectMap = new Map(projects.map(p => [String(p.Project_Id), p.Project_Name]));

            const enrichedData: todayplanData[] = dataArray.map((item: any) => {
                const projIdStr = String(item.Project_Id || '');
                const empIdNum = Number(item.Emp_Id) || 0;
                return {
                    Id: String(item.Id || ''),
                    AN_No: Number(item.AN_No) || 0,
                    Project_Id: projIdStr,
                    Sch_Id: String(item.Sch_Id || ''),
                    Task_Levl_Id: item.Task_Levl_Id ? String(item.Task_Levl_Id) : null,
                    Task_Id: String(item.Task_Id || ''),
                    Assigned_Emp_Id: item.Assigned_Emp_Id ? Number(item.Assigned_Emp_Id) : null,
                    Emp_Id: empIdNum,
                    Task_Assign_dt: item.Task_Assign_dt || '',
                    Sch_Period: item.Sch_Period || null,
                    Sch_Time: item.Sch_Time || '',
                    EN_Time: item.EN_Time || '',
                    Ord_By: item.Ord_By ? Number(item.Ord_By) : null,
                    Invovled_Stat: Number(item.Invovled_Stat) || 0,
                    Schedule_Task_Sch_Timer_Based: item.Schedule_Task_Sch_Timer_Based ?? 0,
                    Schedule_Sch_No: item.Schedule_Sch_No || '',
                    Schedule_Sch_Date: item.Schedule_Sch_Date || '',
                    Schedule_Task_Type_Id: item.Schedule_Task_Type_Id || 0,
                    Schedule_Sch_Plan_Id: item.Schedule_Sch_Plan_Id || 0,
                    Schedule_Sch_Start_Date: item.Schedule_Sch_Start_Date || null,
                    Schedule_Sch_End_Date: item.Schedule_Sch_End_Date || null,
                    Schedule_Task_Sch_Duaration: item.Schedule_Task_Sch_Duaration || null,
                    Schedule_Sch_Status: item.Schedule_Sch_Status || 0,
                    Schedule_Sch_Comp_Date: item.Schedule_Sch_Comp_Date || null,
                    Schedule_Sch_Est_Start_Time: item.Schedule_Sch_Est_Start_Time || item.Sch_Est_Start_Time || null,
                    Schedule_Sch_Est_End_Time: item.Schedule_Sch_Est_End_Time || item.Sch_Est_End_Time || null,
                    Sch_Est_Start_Time: item.Sch_Est_Start_Time || item.Schedule_Sch_Est_Start_Time || null,
                    Sch_Est_End_Time: item.Sch_Est_End_Time || item.Schedule_Sch_Est_End_Time || null,
                    Ticket_Id: item.Ticket_Id || item.Schedule_Ticket_Id || item.ticketId || null,
                    Ticket_Status: item.Ticket_Status || item.ticketStatus || item.ticket_status || null,
                    Ticket_Subject: item.Ticket_Subject || item.ticketSubject || null,
                    Task_Name: item.Task_Name || null,
                    Task_Desc: item.Task_Desc || null,
                    Task_Type_Id: item.Task_Type_Id ?? null,
                    Task_Type: item.Task_Type || null,
                    Sch_Type: item.Sch_Type ?? item.schType ?? item.Sch_Type_Id ?? item.schTypeId ?? item.Schedule_Sch_Type ?? null,
                    Sch_Type_Id: item.Sch_Type_Id ?? item.schTypeId ?? item.Sch_Type ?? item.schType ?? null,
                    Sch_Plan_Id: item.Sch_Plan_Id ?? item.schPlanId ?? item.Schedule_Sch_Plan_Id ?? null,
                    Emp_Name: employeeMap.get(String(empIdNum)) || `Employee ${empIdNum}`,
                    Project_Name: projectMap.get(projIdStr) || `Project ${projIdStr}`
                };
            });

            return {
                success: true,
                message: res.message || 'Success',
                data: enrichedData,
                metadata: {
                    totalRecords: enrichedData.length,
                    currentPage: params?.page || 1,
                    totalPages: 1,
                    pageSize: params?.limit || 10
                }
            };
        } else {
            toast.error(res?.message || "Failed to load todayplan");
            return {
                success: false,
                message: res?.message || "Failed to load todayplan",
                data: [],
                metadata: {
                    totalRecords: 0,
                    currentPage: params?.page || 1,
                    totalPages: 0,
                    pageSize: params?.limit || 10
                }
            };
        }
    } catch (e: unknown) {
        console.error("getEnrichedTodayPlan Error:", e);
        toast.error("Network error loading todayplan");
        return {
            success: false,
            message: "Network error loading todayplan",
            data: [],
            metadata: {
                totalRecords: 0,
                currentPage: params?.page || 1,
                totalPages: 0,
                pageSize: params?.limit || 10
            }
        };
    }
};
