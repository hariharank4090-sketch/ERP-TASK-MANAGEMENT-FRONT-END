/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import { toast } from "react-toastify";
import { fetchLink } from "../../Components/customFetch";
import type {
    WorkMasterData,
    BasicApiResponse,
    WorkMasterQueryParams,
    EmployeeDropdown,
    TaskDropdown,
    ProjectDropdown
} from "./todayactivity.variable";

// Base API URLs
const workMasterAPI = "masters/workMaster";
const employeeAPI = "masters/employees";
const taskAPI = "masters/tasks";
const projectAPI = "masters/project";

// Cache for master data
let tasksCache: TaskDropdown[] = [];
let employeesCache: EmployeeDropdown[] = [];
let projectsCache: ProjectDropdown[] = [];
let tasksPromise: Promise<TaskDropdown[]> | null = null;
let employeesPromise: Promise<EmployeeDropdown[]> | null = null;
let projectsPromise: Promise<ProjectDropdown[]> | null = null;

export const clearTodayActivityCaches = () => {
    tasksCache = [];
    employeesCache = [];
    projectsCache = [];
    tasksPromise = null;
    employeesPromise = null;
    projectsPromise = null;
};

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
const parseApiDate = (dateStr: string | null): string | null => {
    if (!dateStr) return null;
    
    if (dateStr.includes(' ') && dateStr.includes('+')) {
        const parts = dateStr.split(' ');
        const datePart = parts[0];
        const timePart = parts[1].split('.')[0];
        return `${datePart}T${timePart}Z`;
    }
    
    if (dateStr.includes('T')) {
        return dateStr;
    }
    
    return dateStr;
};

// Process Work Master data

const processWorkMasterResponse = (data: any[]): WorkMasterData[] => {
    if (!data || !Array.isArray(data)) return [];
    
    return data.map(item => ({
        SNo: String(item.SNo || ''),
        Work_Id: String(item.Work_Id || ''),
        Sch_Id: String(item.Sch_Id || ''),
        Task_Id: String(item.Task_Id || ''),
        Task_Name: item.Task_Name || null,
        Project_Id: item.Project_Id ? String(item.Project_Id) : null,
        Project_Name: item.Project_Name || null,
        Emp_Id: Number(item.Emp_Id) || 0,
        Work_Dt: parseApiDate(item.Work_Dt) || '',
        Work_Done: item.Work_Done || null,
        Start_Time: parseApiDate(item.Start_Time),
        End_Time: parseApiDate(item.End_Time),
        Tot_Minutes: Number(item.Tot_Minutes) || 0,
        Work_Status: item.Work_Status || 'Pending',
        Entry_By: item.Entry_By || null,
        Entry_Date: parseApiDate(item.Entry_Date) || '',
        Update_By: item.Update_By || null,
        Update_Date: parseApiDate(item.Update_Date),
        Process_Id: item.Process_Id || null,
        parameters: item.parameters || [],
        Sch_Start_Date: item.Sch_Start_Date ? parseApiDate(item.Sch_Start_Date) : null,
        Sch_End_Date: item.Sch_End_Date ? parseApiDate(item.Sch_End_Date) : null
    }));
};

// Get all Employee dropdown (all users)
export const getAllEmployees = async (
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

    employeesPromise = (async () => {
        try {
            const [res, desRes] = await Promise.all([
                fetchLink<BasicApiResponse>({
                    address: employeeAPI,
                    method: "GET",
                    loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
                    loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined,
                    bypassCache: forceRefresh
                }),
                fetchLink<BasicApiResponse>({
                    address: "masters/employees/designations",
                    method: "GET",
                    bypassCache: forceRefresh
                })
            ]);

            if (res && res.success) {
                const apiData = (res.data as any[]) || [];
                const desData = desRes && desRes.success && Array.isArray(desRes.data) ? desRes.data : [];
                const desMap = new Map<number, string>(
                    desData.map((d: any) => [Number(d.Designation_Id), d.Designation])
                );

                employeesCache = apiData.map(item => ({
                    Emp_Id: item.Emp_Id,
                    Emp_Name: item.Emp_Name,
                    Department: item.Department || "",
                    BranchId: item.Branch || item.BranchId || item.Branch_Id || item.branch_id || item.branchId || item.branch || item.company_id || item.Company_id || "",
                    Designation: desMap.get(Number(item.Designation)) || "—"
                })) || [];
                return employeesCache;
            } else {
                toast.error(res?.message || "Failed to load Employees");
                return [];
            }
        } catch (e: unknown) {
            console.error("getAllEmployees Error:", e);
            toast.error("Network error loading Employees");
            return [];
        } finally {
            employeesPromise = null;
        }
    })();

    return employeesPromise;
};

// Get Projects by User ID or all users
export const getProjectsByUserId = async (
    userId: number | null,
    fromDate?: string,
    toDate?: string,
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<ProjectDropdown[]> => {
    try {
        const params: Record<string, string> = {};
        if (userId) {
            params.empId = String(userId);
        }
        if (fromDate) params.fromDate = fromDate;
        if (toDate) params.toDate = toDate;
        
        const workResponse = await getWorkMaster(params, loadingOn, loadingOff);
        
        if (!workResponse.success || workResponse.data.length === 0) {
            return [];
        }
        
        // Get unique project IDs from work records
        const uniqueProjectIds = new Set<string>();
        workResponse.data.forEach(work => {
            if (work.Project_Id) {
                uniqueProjectIds.add(work.Project_Id);
            }
        });
        
        // Get all projects and filter
        const allProjects = await getAllProjects(loadingOn, loadingOff);
        
        const filteredProjects = allProjects.filter(project => 
            uniqueProjectIds.has(String(project.Project_Id))
        );
        
        return filteredProjects;
    } catch (e: unknown) {
        console.error("getProjectsByUserId Error:", e);
        toast.error("Error loading projects for selected user");
        return [];
    }
};

// Get Tasks by User ID (or all users) and optionally Project ID
export const getTasksByUserAndProject = async (
    userId: number | null,
    projectId?: string,
    fromDate?: string,
    toDate?: string,
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<TaskDropdown[]> => {
    try {
        const params: Record<string, string> = {};
        if (userId) {
            params.empId = String(userId);
        }
        if (projectId) {
            params.projectId = projectId;
        }
        if (fromDate) params.fromDate = fromDate;
        if (toDate) params.toDate = toDate;
        
        const workResponse = await getWorkMaster(params, loadingOn, loadingOff);
        
        if (!workResponse.success || workResponse.data.length === 0) {
            return [];
        }
        
        // Get unique task IDs from work records
        const uniqueTaskIds = new Set<string>();
        workResponse.data.forEach(work => {
            if (work.Task_Id) {
                uniqueTaskIds.add(work.Task_Id);
            }
        });
        
        // Get all tasks and filter
        const allTasks = await getAllTasks(loadingOn, loadingOff);
        
        const filteredTasks = allTasks.filter(task => 
            uniqueTaskIds.has(String(task.Task_Id))
        );
        
        return filteredTasks;
    } catch (e: unknown) {
        console.error("getTasksByUserAndProject Error:", e);
        toast.error("Error loading tasks for selected criteria");
        return [];
    }
};

// Get all Task dropdown (unfiltered)
export const getAllTasks = async (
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
                tasksCache = (res.data as unknown as TaskDropdown[]) || [];
                return tasksCache;
            } else {
                toast.error(res?.message || "Failed to load Tasks");
                return [];
            }
        } catch (e: unknown) {
            console.error("getAllTasks Error:", e);
            toast.error("Network error loading Tasks");
            return [];
        } finally {
            tasksPromise = null;
        }
    })();

    return tasksPromise;
};

// Get all Project dropdown (unfiltered)
export const getAllProjects = async (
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
                projectsCache = (res.data as unknown as ProjectDropdown[]) || [];
                return projectsCache;
            } else {
                toast.error(res?.message || "Failed to load Projects");
                return [];
            }
        } catch (e: unknown) {
            console.error("getAllProjects Error:", e);
            return [];
        } finally {
            projectsPromise = null;
        }
    })();

    return projectsPromise;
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
        
        const res = await fetchLink<BasicApiResponse>({ 
            address: url,
            method: "GET",
            loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
            loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined
        });

        if (res && res.success) {
            
            const responseData = res.data as any;
            const items = Array.isArray(responseData) ? responseData : (responseData?.data || []);
            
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

// Get enriched Work Master data with employee names
export const getEnrichedWorkMaster = async (
    params?: WorkMasterQueryParams,
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<{
    success: boolean;
    message: string;
    data: WorkMasterData[];
}> => {
    try {
        const response = await getWorkMaster(params, loadingOn, loadingOff);
        
        if (!response.success) {
            return response;
        }

        const employees = await getAllEmployees();

        const employeeMap = new Map<number, string>();
        employees.forEach(e => {
            if (e.Emp_Id) {
                employeeMap.set(e.Emp_Id, e.Emp_Name);
            }
        });

        for (const item of response.data) {
            item.Emp_Name = employeeMap.get(item.Emp_Id) || '';
        }

        return {
            ...response,
            data: response.data
        };
    } catch (e: unknown) {
        console.error("getEnrichedWorkMaster Error:", e);
        return {
            success: false,
            message: "Error enriching Work Master data",
            data: []
        };
    }
};

// Clear cache function
export const clearMasterDataCache = () => {
    tasksCache = [];
    employeesCache = [];
    projectsCache = [];
};

export const getTaskDropdown = getAllTasks;
export const getEmployeeDropdown = getAllEmployees;
export const getProjectDropdown = getAllProjects;

// Get branch dropdown
export const getBranchDropdown = async (
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<any[]> => {
    try {
        const res = await fetchLink<BasicApiResponse>({ 
            address: "masters/branch",
            method: "GET",
            loadingOn,
            loadingOff
        });
        if (res && res.success) {
            return Array.isArray(res.data) ? res.data : [];
        }
        return [];
    } catch (error) {
        return [];
    }
};

// Get department list
export const getDepartmentList = async (
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<any[]> => {
    try {
        const res = await fetchLink<BasicApiResponse>({ 
            address: "attendance/department/list",
            method: "GET",
            loadingOn,
            loadingOff
        });
        if (res && res.success) {
            const departments = res.others?.department || [];
            return departments
                .filter((dept: any) => dept && dept.value !== null && dept.label !== null)
                .map((dept: any) => ({
                    value: dept.value,
                    label: dept.label
                }));
        }
        return [];
    } catch (error) {
        return [];
    }
};

// Get task types dropdown/list
export const getTaskTypes = async (
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<any> => {
    try {
        return await fetchLink<any>({ 
            address: "masters/taskType/",
            method: "GET",
            loadingOn,
            loadingOff
        });
    } catch (error) {
        return [];
    }
};

// Get designation list
export const getDesignationList = async (
    loadingOn?: () => void,
    loadingOff?: () => void
): Promise<any[]> => {
    try {
        const res = await fetchLink<BasicApiResponse>({ 
            address: "masters/employees/designations",
            method: "GET",
            loadingOn,
            loadingOff
        });
        if (res && res.success) {
            return Array.isArray(res.data) ? res.data : [];
        }
        return [];
    } catch (error) {
        return [];
    }
};