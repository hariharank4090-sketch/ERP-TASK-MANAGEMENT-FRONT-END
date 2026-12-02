import { toast } from "react-toastify";
import { fetchLink, clearFetchCache } from "../../Components/customFetch";
import type {
    WorkMasterData,
    BasicApiResponse,
    WorkMasterQueryParams,
    EmployeeDropdown,
    TaskDropdown,
    ProjectDropdown
} from "./variable";
import type { tasktypeData } from "../Master/Tasktype/variables";
import { getprojectschedule, clearProjectScheduleCache } from "../Master/Project Schedule/Project Schedule.api";
import { gettasktype } from "../Master/Tasktype/TaskType.api";

// Base API URLs
const workMasterAPI = "masters/workMaster";
const employeeAPI = "masters/employees";
const taskAPI = "masters/tasks";
const projectAPI = "masters/project";

// Cache for master data
let tasksCache: TaskDropdown[] = [];
let employeesCache: EmployeeDropdown[] = [];
let projectsCache: ProjectDropdown[] = [];
let workMasterCache: WorkMasterData[] = [];
let projectSchedulesCache: any = null;
let taskTypesCache: tasktypeData[] = [];
let scheduleEmpCache: any[] = [];
let scheduleEmpPairsCache: Array<{ Sch_Id: number; Emp_Id: number }> = [];

// Bounded sessionStorage snapshot helpers so F5 browser refresh hydrates immediately at 0ms
// while live background fetches still revalidate from the server.
const DASHBOARD_SESSION_PREFIX = "agy_dash_snapshot_v1::";
const DASHBOARD_SESSION_TTL_MS = 180_000;
const DASHBOARD_SESSION_MAX_ROWS = 8_000;
const DASHBOARD_SESSION_MAX_CHARS = 800_000;

type DashboardSliceName =
    | "projects"
    | "tasks"
    | "employees"
    | "taskTypes"
    | "projectSchedules"
    | "projectEmpSchedules"
    | "projectEmpPairs"
    | "workData";

const extractUniqueScheduleEmpPairs = (
    rows: unknown[]
): Array<{ Sch_Id: number; Emp_Id: number }> => {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const seen = new Set<string>();
    const pairs: Array<{ Sch_Id: number; Emp_Id: number }> = [];
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i] as Record<string, unknown> | null | undefined;
        if (!row) continue;
        const sId = Number(row.Sch_Id ?? row.sch_id ?? row.schId);
        const eId = Number(row.Emp_Id ?? row.emp_id ?? row.empId);
        if (sId > 0 && eId > 0) {
            const key = `${sId}:${eId}`;
            if (!seen.has(key)) {
                seen.add(key);
                pairs.push({ Sch_Id: sId, Emp_Id: eId });
            }
        }
    }
    return pairs;
};

const getDashboardScopeKey = (): string => {
    if (typeof localStorage === "undefined") return "anon";
    const token = localStorage.getItem("token") || "";
    const companyId = localStorage.getItem("companyId") || "";
    return `${token}::${companyId}`;
};

const clearDashboardSessionSnapshots = () => {
    if (typeof sessionStorage === "undefined") return;
    try {
        const keysToDelete: string[] = [];
        for (let i = 0; i < sessionStorage.length; i++) {
            const k = sessionStorage.key(i);
            if (k && k.startsWith(DASHBOARD_SESSION_PREFIX)) {
                keysToDelete.push(k);
            }
        }
        for (const k of keysToDelete) {
            sessionStorage.removeItem(k);
        }
    } catch {
        // Ignore sessionStorage restrictions
    }
};

const writeDashboardSessionSlice = (slice: DashboardSliceName, data: any[]) => {
    if (typeof sessionStorage === "undefined" || !Array.isArray(data) || data.length === 0) return;
    if (data.length > DASHBOARD_SESSION_MAX_ROWS) return;
    try {
        const key = `${DASHBOARD_SESSION_PREFIX}${getDashboardScopeKey()}::${slice}`;
        const payload = JSON.stringify({ ts: Date.now(), data });
        if (payload.length > DASHBOARD_SESSION_MAX_CHARS) return;
        try {
            sessionStorage.setItem(key, payload);
        } catch {
            clearDashboardSessionSnapshots();
            try {
                sessionStorage.setItem(key, payload);
            } catch {
                // Ignore if quota exceeded
            }
        }
    } catch {
        // Ignore serialization or storage errors
    }
};

const readDashboardSessionSlice = <T = any>(slice: DashboardSliceName): T[] => {
    if (typeof sessionStorage === "undefined") return [];
    try {
        const key = `${DASHBOARD_SESSION_PREFIX}${getDashboardScopeKey()}::${slice}`;
        const raw = sessionStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw) as { ts?: number; data?: T[] };
        if (!parsed || typeof parsed.ts !== "number" || !Array.isArray(parsed.data)) {
            sessionStorage.removeItem(key);
            return [];
        }
        if (Date.now() - parsed.ts > DASHBOARD_SESSION_TTL_MS) {
            sessionStorage.removeItem(key);
            return [];
        }
        return parsed.data;
    } catch {
        return [];
    }
};

// In-flight promises to deduplicate simultaneous requests
let tasksPromise: Promise<TaskDropdown[]> | null = null;
let employeesPromise: Promise<EmployeeDropdown[]> | null = null;
let projectsPromise: Promise<ProjectDropdown[]> | null = null;
let workMasterPromise: Promise<{
    success: boolean;
    message: string;
    data: WorkMasterData[];
    pagination?: any;
}> | null = null;
let projectSchedulesPromise: Promise<any> | null = null;
let taskTypesPromise: Promise<tasktypeData[]> | null = null;
let scheduleEmpPromise: Promise<any[]> | null = null;
let cacheGeneration = 0;

// Clear caches (called on login/logout/company switch/CRUD actions)
export const clearDashboardCaches = () => {
    cacheGeneration++;
    clearFetchCache();
    clearProjectScheduleCache?.();
    clearDashboardSessionSnapshots();
    tasksCache = [];
    employeesCache = [];
    projectsCache = [];
    workMasterCache = [];
    projectSchedulesCache = null;
    taskTypesCache = [];
    scheduleEmpCache = [];
    scheduleEmpPairsCache = [];
    tasksPromise = null;
    employeesPromise = null;
    projectsPromise = null;
    workMasterPromise = null;
    projectSchedulesPromise = null;
    taskTypesPromise = null;
    scheduleEmpPromise = null;
};

export const clearTasksCache = () => {
    tasksCache = [];
    tasksPromise = null;
};

export const clearEmployeesCache = () => {
    employeesCache = [];
    employeesPromise = null;
};

export const clearProjectsCache = () => {
    projectsCache = [];
    projectsPromise = null;
};

export const invalidateTasksCache = clearTasksCache;
export const invalidateEmployeesCache = clearEmployeesCache;
export const invalidateProjectsCache = clearProjectsCache;
export const invalidateDashboardCache = clearDashboardCaches;

// Helper to build query string from params
const buildQueryString = (params?: WorkMasterQueryParams): string => {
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

// Helper to parse date formats from your API
const parseApiDate = (dateStr: string): string => {
    if (!dateStr) return new Date().toISOString();

    // Handle format: "2026-04-22T05:30:00.000Z"
    if (dateStr.includes('T')) {
        return dateStr;
    }

    // Handle format: "2026-03-11 11:40:28.704 +05:30"
    if (dateStr.includes(' ') && dateStr.includes('+')) {
        const parts = dateStr.split(' ');
        const datePart = parts[0];
        const timePart = parts[1].split('.')[0];
        return `${datePart}T${timePart}Z`;
    }

    return dateStr;
};

// Process Work Master data - FIXED for your API structure
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const processWorkMasterResponse = (items: any[]): WorkMasterData[] => {
    if (!items || !Array.isArray(items)) return [];

    return items.map(item => {
        return {
            SNo: String(item.SNo || ''),
            Work_Id: String(item.Work_Id || ''),
            Sch_Id: String(item.Sch_Id || ''),
            Task_Id: String(item.Task_Id || ''),
            Emp_Id: Number(item.Emp_Id) || 0,
            Work_Dt: parseApiDate(item.Work_Dt || ''),
            Work_Desc: item.Work_Done || null, // Work_Done is the description
            Work_Done: item.Work_Done || null,
            Start_Time: item.Start_Time || null,
            End_Time: item.End_Time || null,
            Tot_Minutes: Number(item.Tot_Minutes) || 0,
            Work_Status: item.Work_Status || 'Pending',
            Entry_By: item.Entry_By || null,
            Entry_Date: parseApiDate(item.Entry_Date || ''),
            Update_By: item.Update_By || null,
            Update_Date: item.Update_Date ? parseApiDate(item.Update_Date) : null,
            Process_Id: item.Process_Id || null,
            parameters: item.parameters || [],
            // These fields come directly from API response at root level
            Task_Name: item.Task_Name || '',
            Project_Name: item.Project_Name || '',
            Project_Id: item.Project_Id || null,
            // For backward compatibility
            taskDetails: {
                Task_Name: item.Task_Name || '',
                Project_Name: item.Project_Name || '',
                Project_Id: item.Project_Id || null
            }
        };
    });
};

// Get Task dropdown 
export const getTaskDropdown = async (
    loadingOn?: () => void,
    loadingOff?: () => void,
    forceRefresh: boolean = false
): Promise<TaskDropdown[]> => {
    if (forceRefresh) {
        tasksCache = [];
        tasksPromise = null;
    }
    if (tasksCache.length > 0) {
        return tasksCache;
    }
    if (tasksPromise) {
        return tasksPromise;
    }

    const generation = cacheGeneration;
    tasksPromise = (async () => {
        try {
            const res = await fetchLink<BasicApiResponse>({
                address: taskAPI,
                method: "GET",
                loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
                loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined,
                bypassCache: forceRefresh
            });

            if (res && res.success) {
                const data = (res.data as unknown as TaskDropdown[]) || [];
                if (generation === cacheGeneration) {
                    tasksCache = data;
                    writeDashboardSessionSlice("tasks", data);
                }
                return data;
            } else {
                toast.error(res?.message || "Failed to load Tasks");
                if (generation === cacheGeneration) tasksPromise = null;
                return [];
            }
        } catch (e: unknown) {
            console.error("getTaskDropdown Error:", e);
            toast.error("Network error loading Tasks");
            if (generation === cacheGeneration) tasksPromise = null;
            return [];
        }
    })();

    return tasksPromise;
};

// Get Employee dropdown 
export const getEmployeeDropdown = async (
    loadingOn?: () => void,
    loadingOff?: () => void,
    forceRefresh: boolean = false
): Promise<EmployeeDropdown[]> => {
    if (forceRefresh) {
        employeesCache = [];
        employeesPromise = null;
    }
    if (employeesCache.length > 0) {
        return employeesCache;
    }
    if (employeesPromise) {
        return employeesPromise;
    }

    const generation = cacheGeneration;
    employeesPromise = (async () => {
        try {
            const res = await fetchLink<BasicApiResponse>({
                address: employeeAPI,
                method: "GET",
                loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
                loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined,
                bypassCache: forceRefresh
            });

            if (res && res.success) {
                const data = (res.data as unknown as EmployeeDropdown[]) || [];
                if (generation === cacheGeneration) {
                    employeesCache = data;
                    writeDashboardSessionSlice("employees", data);
                }
                return data;
            } else {
                toast.error(res?.message || "Failed to load Employees");
                if (generation === cacheGeneration) employeesPromise = null;
                return [];
            }
        } catch (e: unknown) {
            console.error("getEmployeeDropdown Error:", e);
            toast.error("Network error loading Employees");
            if (generation === cacheGeneration) employeesPromise = null;
            return [];
        }
    })();

    return employeesPromise;
};

// Get Project dropdown
// Returns full project data including IsActive so the UI can filter by active/inactive
export const getProjectDropdown = async (
    loadingOn?: () => void,
    loadingOff?: () => void,
    forceRefresh: boolean = false
): Promise<ProjectDropdown[]> => {
    if (forceRefresh) {
        projectsCache = [];
        projectsPromise = null;
    }
    if (projectsCache.length > 0) {
        return projectsCache;
    }
    if (projectsPromise) {
        return projectsPromise;
    }

    const generation = cacheGeneration;
    projectsPromise = (async () => {
        try {
            const res = await fetchLink<BasicApiResponse>({
                address: projectAPI,
                method: "GET",
                loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
                loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined,
                bypassCache: forceRefresh
            });

            if (res && res.success) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const rawData = (res.data as unknown as any[]) || [];
                // Map the full API response into ProjectDropdown, preserving IsActive and all fields
                const data = rawData.map((item) => ({
                    Project_Id: item.Project_Id != null ? Number(item.Project_Id) : null,
                    Project_Name: item.Project_Name || '',
                    Project_Desc: item.Project_Desc || '',
                    Company_Id: item.Company_Id != null ? Number(item.Company_Id) : undefined,
                    Project_Head: item.Project_Head != null ? Number(item.Project_Head) : undefined,
                    Est_Start_Dt: item.Est_Start_Dt || undefined,
                    Est_End_Dt: item.Est_End_Dt || undefined,
                    Project_Status: item.Project_Status != null ? Number(item.Project_Status) : undefined,
                    Entry_By: item.Entry_By != null ? Number(item.Entry_By) : undefined,
                    Entry_Date: item.Entry_Date || undefined,
                    Update_By: item.Update_By != null ? Number(item.Update_By) : undefined,
                    Update_Date: item.Update_Date || undefined,
                    IsActive: item.IsActive != null ? Number(item.IsActive) : undefined,
                    statusText: item.statusText || undefined,
                    projectStatusText: item.projectStatusText || undefined,
                }));
                if (generation === cacheGeneration) {
                    projectsCache = data;
                    writeDashboardSessionSlice("projects", data);
                }
                return data;
            } else {
                toast.error(res?.message || "Failed to load Projects");
                if (generation === cacheGeneration) projectsPromise = null;
                return [];
            }
        } catch (e: unknown) {
            console.error("getProjectDropdown Error:", e);
            if (generation === cacheGeneration) projectsPromise = null;
            return [];
        }
    })();

    return projectsPromise;
};

// Get Work Master data - FIXED for your API structure (data is direct array, not nested in items)
export const getWorkMaster = async (
    params?: WorkMasterQueryParams,
    loadingOn?: () => void,
    loadingOff?: () => void,
    bypassCache: boolean = false
): Promise<{
    success: boolean;
    message: string;
    data: WorkMasterData[];
    pagination?: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}> => {
    try {
        const queryString = buildQueryString(params);
        const url = `${workMasterAPI}${queryString}`;

        const res = await fetchLink<BasicApiResponse>({
            address: url,
            method: "GET",
            loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
            loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined,
            bypassCache
        });

        if (res && res.success) {
            // Your API returns data directly as an array, not nested in items
            const items = Array.isArray(res.data) ? res.data : [];

            return {
                success: true,
                message: res.message || 'Success',
                data: processWorkMasterResponse(items),
                pagination: undefined // Your API doesn't return pagination in this response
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

// Get enriched Work Master data with employee names
export const getEnrichedWorkMaster = async (
    params?: WorkMasterQueryParams,
    loadingOn?: () => void,
    loadingOff?: () => void,
    forceRefresh: boolean = false
): Promise<{
    success: boolean;
    message: string;
    data: WorkMasterData[];
    pagination?: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}> => {
    const isDefaultQuery = !params || Object.keys(params).length === 0;
    if (forceRefresh && isDefaultQuery) {
        workMasterCache = [];
        workMasterPromise = null;
    }
    if (isDefaultQuery && workMasterCache.length > 0) {
        return {
            success: true,
            message: 'Success',
            data: workMasterCache
        };
    }
    if (isDefaultQuery && workMasterPromise) {
        return workMasterPromise;
    }

    const generation = cacheGeneration;
    const promise = (async () => {
        try {
            // Fetch main data and employees in parallel
            const [response, employees] = await Promise.all([
                getWorkMaster(params, loadingOn, loadingOff, forceRefresh),
                getEmployeeDropdown(undefined, undefined, forceRefresh)
            ]);

            if (!response.success) {
                if (isDefaultQuery && generation === cacheGeneration) workMasterPromise = null;
                return response;
            }

            // Create lookup map for employees
            const employeeMap = new Map(employees.map(e => [String(e.Emp_Id), e.Emp_Name]));

            // Enrich freshly created objects in place (avoids cloning large arrays twice)
            for (const item of response.data) {
                item.Emp_Name = employeeMap.get(String(item.Emp_Id)) || '';
                item.Project_Name = item.Project_Name || item.taskDetails?.Project_Name || '';
                item.Task_Name = item.Task_Name || item.taskDetails?.Task_Name || '';
            }

            if (isDefaultQuery && generation === cacheGeneration) {
                workMasterCache = response.data;
                writeDashboardSessionSlice("workData", response.data);
            }

            return response;
        } catch (e: unknown) {
            console.error("getEnrichedWorkMaster Error:", e);
            if (isDefaultQuery && generation === cacheGeneration) workMasterPromise = null;
            return {
                success: false,
                message: "Error enriching Work Master data",
                data: []
            };
        }
    })();

    if (isDefaultQuery) {
        workMasterPromise = promise;
    }

    return promise;
};

// Cached Project Schedules for Dashboard
export const getDashboardProjectSchedules = async (
    forceRefresh: boolean = false,
    taskTypesSource?: Promise<tasktypeData[]>
): Promise<any> => {
    if (forceRefresh) {
        projectSchedulesCache = null;
        projectSchedulesPromise = null;
    }
    if (projectSchedulesCache && Array.isArray(projectSchedulesCache.data) && projectSchedulesCache.data.length > 0) {
        return projectSchedulesCache;
    }
    if (projectSchedulesPromise) {
        return projectSchedulesPromise;
    }
    const generation = cacheGeneration;
    const taskTypeMapSource = taskTypesSource?.then(types => {
        const map: Record<number, string> = {};
        types.forEach(type => {
            if (type.Task_Type_Id && type.Task_Type) {
                map[Number(type.Task_Type_Id)] = type.Task_Type;
            }
        });
        return map;
    });
    projectSchedulesPromise = getprojectschedule(
        1, 1000, "Sch_Id", "DESC", undefined, undefined, undefined, taskTypeMapSource, forceRefresh
    )
        .then(async res => {
            const rows = res?.data ?? [];
            const needsTaskDetails = rows.some(row => row.ticketId && (!row.taskName || !row.taskTypeId));
            const tasks = needsTaskDetails && generation === cacheGeneration ? await getTaskDropdown() : [];
            const tasksById = new Map(tasks.map(task => [Number(task.Task_Id), task]));
            const taskTypes = needsTaskDetails ? await taskTypeMapSource : undefined;
            const dashboardSchedules = res && {
                ...res,
                data: rows.map(row => {
                    if (!row.ticketId) return row;
                    const task = tasksById.get(Number(row.taskId));
                    const taskTypeId = row.taskTypeId || Number(task?.Task_Type_Id) || 0;
                    return {
                        ...row,
                        schDate: row.schStartDate || row.schFirstStartDate || row.taskDates?.[0]?.taskWorkDate || row.schDate,
                        taskName: row.taskName || task?.Task_Name,
                        taskTypeId,
                        taskType: taskTypes?.[taskTypeId] || row.taskType,
                    };
                }),
            };
            if (generation === cacheGeneration) {
                if (dashboardSchedules?.data.length) {
                    projectSchedulesCache = dashboardSchedules;
                    writeDashboardSessionSlice("projectSchedules", dashboardSchedules.data);
                } else {
                    projectSchedulesPromise = null;
                }
            }
            return dashboardSchedules || { data: [] };
        })
        .catch(() => {
            if (generation === cacheGeneration) projectSchedulesPromise = null;
            return { data: [] };
        });
    return projectSchedulesPromise;
};

// Cached Task Types for Dashboard
export const getDashboardTaskTypes = async (
    forceRefresh: boolean = false
): Promise<tasktypeData[]> => {
    if (forceRefresh) {
        taskTypesCache = [];
        taskTypesPromise = null;
    }
    if (taskTypesCache.length > 0) {
        return taskTypesCache;
    }
    if (taskTypesPromise) {
        return taskTypesPromise;
    }
    const generation = cacheGeneration;
    taskTypesPromise = gettasktype()
        .then(res => {
            const data = res || [];
            if (generation === cacheGeneration) {
                if (data.length > 0) {
                    taskTypesCache = data;
                    writeDashboardSessionSlice("taskTypes", data);
                } else {
                    taskTypesPromise = null;
                }
            }
            return data;
        })
        .catch(() => {
            if (generation === cacheGeneration) taskTypesPromise = null;
            return [];
        });
    return taskTypesPromise;
};

// Cached Project Schedule Employees (direct single API call, eliminates waterfall delay)
export const getDashboardProjectScheduleEmp = async (
    forceRefresh: boolean = false
): Promise<any[]> => {
    if (forceRefresh) {
        scheduleEmpCache = [];
        scheduleEmpPromise = null;
    }
    if (scheduleEmpCache.length > 0) {
        return scheduleEmpCache;
    }
    if (scheduleEmpPromise) {
        return scheduleEmpPromise;
    }
    const generation = cacheGeneration;
    scheduleEmpPromise = fetchLink<BasicApiResponse>({
        address: "masters/projectScheduleEmp/list",
        method: "GET",
        bypassCache: forceRefresh
    }).then(res => {
        if (res && res.success && Array.isArray(res.data)) {
            if (generation === cacheGeneration) {
                if (res.data.length > 0) {
                    scheduleEmpCache = res.data;
                    writeDashboardSessionSlice("projectEmpSchedules", res.data);
                    const pairs = extractUniqueScheduleEmpPairs(res.data);
                    if (pairs.length > 0) {
                        scheduleEmpPairsCache = pairs;
                        writeDashboardSessionSlice("projectEmpPairs", pairs);
                    }
                } else {
                    scheduleEmpPairsCache = [];
                    scheduleEmpPromise = null;
                }
            }
            return res.data;
        }
        if (generation === cacheGeneration) scheduleEmpPromise = null;
        return [];
    }).catch(err => {
        console.error("getDashboardProjectScheduleEmp Error:", err);
        if (generation === cacheGeneration) scheduleEmpPromise = null;
        return [];
    });
    return scheduleEmpPromise;
};

// Synchronously patch cached (Sch_Id, Emp_Id) pairs after an assignment correction
// so Staff Members / Staff counts stay accurate across refreshes without waiting on full list refetch.
export const patchDashboardScheduleEmpPairs = (schId: number, empIds: number[]) => {
    const targetSchId = Number(schId);
    if (!targetSchId || isNaN(targetSchId)) return;
    const basePairs =
        scheduleEmpPairsCache.length > 0
            ? scheduleEmpPairsCache
            : scheduleEmpCache.length > 0
                ? extractUniqueScheduleEmpPairs(scheduleEmpCache)
                : readDashboardSessionSlice<{ Sch_Id: number; Emp_Id: number }>("projectEmpPairs");
    const nextPairs = basePairs.filter(p => Number(p.Sch_Id) !== targetSchId);
    const seenEmp = new Set<number>();
    for (let i = 0; i < (empIds || []).length; i++) {
        const eId = Number(empIds[i]);
        if (eId > 0 && !seenEmp.has(eId)) {
            seenEmp.add(eId);
            nextPairs.push({ Sch_Id: targetSchId, Emp_Id: eId });
        }
    }
    scheduleEmpPairsCache = nextPairs;
    writeDashboardSessionSlice("projectEmpPairs", nextPairs);
};

// Synchronous snapshot of currently cached dashboard datasets for instant hydration
// Falls back to bounded sessionStorage snapshots right after F5 browser refresh.
export const getDashboardCacheSnapshot = () => {
    const projects = projectsCache.length > 0 ? projectsCache : readDashboardSessionSlice<ProjectDropdown>("projects");
    const tasks = tasksCache.length > 0 ? tasksCache : readDashboardSessionSlice<TaskDropdown>("tasks");
    const employees = employeesCache.length > 0 ? employeesCache : readDashboardSessionSlice<EmployeeDropdown>("employees");
    const taskTypes = taskTypesCache.length > 0 ? taskTypesCache : readDashboardSessionSlice<tasktypeData>("taskTypes");
    const projectSchedules =
        Array.isArray(projectSchedulesCache?.data) && projectSchedulesCache.data.length > 0
            ? projectSchedulesCache.data
            : readDashboardSessionSlice("projectSchedules");
    const projectEmpSchedules =
        scheduleEmpCache.length > 0 ? scheduleEmpCache : readDashboardSessionSlice("projectEmpSchedules");
    const projectEmpPairs =
        scheduleEmpPairsCache.length > 0
            ? scheduleEmpPairsCache
            : scheduleEmpCache.length > 0
                ? extractUniqueScheduleEmpPairs(scheduleEmpCache)
                : readDashboardSessionSlice<{ Sch_Id: number; Emp_Id: number }>("projectEmpPairs");
    const workData =
        workMasterCache.length > 0 ? workMasterCache : readDashboardSessionSlice<WorkMasterData>("workData");

    return {
        projects,
        tasks,
        employees,
        taskTypes,
        projectSchedules,
        projectEmpSchedules,
        projectEmpPairs,
        workData,
        hasProjects: projects.length > 0,
        isCoreReady: projects.length > 0 && Array.isArray(projectSchedules) && projectSchedules.length > 0,
    };
};

// Warm the same caches used by All while its route code is still loading.
// Prioritize Wave 1 (schedules & schedule-employees FIRST for Actual End Date, Staff Members & Status) before secondary workMaster/employees.
export const prefetchDashboardData = async (): Promise<void> => {
    const types = getDashboardTaskTypes();
    const schedules = getDashboardProjectSchedules(false, types);
    const scheduleEmp = getDashboardProjectScheduleEmp();
    const projects = getProjectDropdown();
    const tasks = getTaskDropdown();
    await Promise.all([
        schedules,
        scheduleEmp,
        projects,
        tasks,
        types,
    ]);
    await Promise.all([
        getEmployeeDropdown(),
        getEnrichedWorkMaster(),
    ]);
};
