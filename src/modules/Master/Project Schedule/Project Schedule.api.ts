/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from "react-toastify";
import { fetchLink, clearFetchCache } from "../../../Components/customFetch";
import type {
  projectscheduleData,
  projectscheduleCreateInput,
  projectscheduleUpdateInput,
  BasicApiResponse,
  ProjectDropdown,
  taskDropdown,
  taskTypeDropdown,
  schedulePlanDropdown,
  ProjectScheduleExtension
} from "./Project Schedule.variables";

// API endpoints
const ProjectScheduleAPI = "masters/projectSchedule/";
const projectAPI = "masters/project/dropdown/";
const taskAPI = "masters/tasks/project/";
const taskTypeAPI = "masters/taskType/dropdown/";
const schedulePlansAPI = "masters/projectSchedule/plans/dropdown";

// Cache for task types and project schedules to avoid redundant API calls
let taskTypeCache: Record<number, string> | null = null;
let scheduleCacheToken: string | null = null;
const projectScheduleCache = new Map<string, { data: projectscheduleData[]; totalPages: number }>();
const projectScheduleInFlight = new Map<string, Promise<{ data: projectscheduleData[]; totalPages: number }>>();

const syncScheduleCacheAuth = () => {
  const token =
    typeof window !== "undefined" ? window.localStorage?.getItem("token") : null;
  if (token !== scheduleCacheToken) {
    scheduleCacheToken = token;
    taskTypeCache = null;
    projectScheduleCache.clear();
    projectScheduleInFlight.clear();
  }
};

export const clearProjectScheduleCache = () => {
  clearFetchCache();
  taskTypeCache = null;
  projectScheduleCache.clear();
  projectScheduleInFlight.clear();
};

export const getCachedProjectSchedulesSync = (): projectscheduleData[] | null => {
  syncScheduleCacheAuth();
  for (const cached of projectScheduleCache.values()) {
    if (cached.data && cached.data.length > 0 && cached.totalPages <= 1) {
      return cached.data;
    }
  }
  return null;
};

const parseSchType = (val: any): number | undefined => {
  if (val == null) return undefined;
  const str = String(val).trim().toLowerCase().replace(/^"|"$/g, '');
  if (str === "1" || str === "onetime" || str === "one-time" || str === "one time") return 1;
  if (str === "2" || str === "repetitive") return 2;
  const num = Number(str);
  if (!isNaN(num) && num !== 0) return num;
  return undefined;
};

// Helper function to fetch and cache task types
const getTaskTypeMap = async (): Promise<Record<number, string>> => {
  if (taskTypeCache && Object.keys(taskTypeCache).length > 0) {
    return taskTypeCache;
  }

  try {
    const res = await fetchLink<BasicApiResponse>({
      address: taskTypeAPI,
      method: "GET"
    });

    const taskTypeMap: Record<number, string> = {};

    if (res && res.success) {
      const data = res.data as any;
      let items: any[] = [];

      if (Array.isArray(data)) {
        items = data;
      } else if (data && Array.isArray(data.data)) {
        items = data.data;
      } else if (data && Array.isArray(data.items)) {
        items = data.items;
      }

      items.forEach((item: any) => {
        const id = Number(item.Task_Type_Id || item.Type_Id || item.value || item.typeId || item.Id || item.id);
        const rawName = item.Task_Type || item.Type_Name || item.label || item.typeName || item.TaskType || item.Name || item.name;
        const name = rawName ? String(rawName).replace(/^"|"$/g, "").trim() : "";
        if (id && name) {
          taskTypeMap[id] = name;
        }
      });
    }

    if (Object.keys(taskTypeMap).length > 0) {
      taskTypeCache = taskTypeMap;
    }
    return taskTypeMap;
  } catch (error) {
    console.error("Error fetching task types:", error);
    return {};
  }
};

// Get all project schedules with pagination
export const getprojectschedule = async (
  page: number = 1,
  limit: number = 20,
  sortBy: string = "Sch_Id",
  sortOrder: string = "DESC",
  filters?: {
    status?: number;
    planType?: number;
    taskId?: number;
    taskTypeId?: number;
    dateFrom?: string;
    dateTo?: string;
  },
  loadingOn?: () => void,
  loadingOff?: () => void,
  taskTypeMapSource?: Promise<Record<number, string>>,
  forceRefresh: boolean = false
): Promise<{ data: projectscheduleData[]; totalPages: number }> => {
  syncScheduleCacheAuth();

  let url = `${ProjectScheduleAPI}?page=${page}&limit=${limit}&sortBy=${sortBy}&sortOrder=${sortOrder}`;

  if (filters) {
    if (filters.status !== undefined) url += `&status=${filters.status}`;
    if (filters.planType !== undefined) url += `&planType=${filters.planType}`;
    if (filters.taskId !== undefined) url += `&taskId=${filters.taskId}`;
    if (filters.taskTypeId !== undefined) url += `&taskTypeId=${filters.taskTypeId}`;
    if (filters.dateFrom) url += `&dateFrom=${filters.dateFrom}`;
    if (filters.dateTo) url += `&dateTo=${filters.dateTo}`;
  }

  const isUnfilteredFullList = !filters && page === 1 && sortBy === "Sch_Id" && sortOrder === "DESC";

  if (!forceRefresh) {
    const exactCached = projectScheduleCache.get(url);
    if (exactCached) {
      return exactCached;
    }
    // Reuse a cached full list (e.g. limit=100000 or totalPages===1) across Dashboard/Task/Schedule pages
    if (isUnfilteredFullList) {
      for (const cached of projectScheduleCache.values()) {
        if (cached.data.length > 0 && cached.totalPages <= 1) {
          return cached;
        }
      }
    }
    const existingPromise = projectScheduleInFlight.get(url);
    if (existingPromise) {
      return existingPromise;
    }
  } else {
    projectScheduleCache.delete(url);
  }

  const requestPromise = (async (): Promise<{ data: projectscheduleData[]; totalPages: number }> => {
    try {
      if (typeof loadingOn === 'function') loadingOn();

      // Fire the main schedule request and task type mapping in PARALLEL
      const [res, providedTaskTypeMap] = await Promise.all([
        fetchLink<BasicApiResponse>({
          address: url,
          method: "GET",
          bypassCache: forceRefresh
        }),
        taskTypeMapSource ?? getTaskTypeMap()
      ]);

      if (res && res.success) {

        let responseData: any[] = [];
        let totalPages = 1;

        if (res.data && typeof res.data === 'object') {

          if ('data' in res.data && Array.isArray((res.data as any).data)) {
            responseData = (res.data as any).data;
            totalPages = (res.data as any).totalPages || res.pagination?.totalPages || res.totalPages || 1;
          } else if (Array.isArray(res.data)) {
            responseData = res.data;
            totalPages = res.pagination?.totalPages || res.totalPages || 1;
          }
        }

        const taskTypeMap =
          responseData.length === 0 ||
          (providedTaskTypeMap && Object.keys(providedTaskTypeMap).length > 0)
            ? (providedTaskTypeMap || {})
            : await getTaskTypeMap();

        // Properly map all fields including taskTypeId and taskType
        const transformedData = responseData.map(item => {
          // Get task type ID from various possible field names
          const taskTypeId = Number(
            item.TaskTypeId ||
            item.taskTypeId ||
            item.Task_Type_Id ||
            item.task_type_id ||
            0
          );

          const currentSchId = item.schId || item.Sch_Id;

          const rawTicketId =
            item.Ticket_Id ??
            item.ticketId ??
            item.TicketId ??
            item.ticket_id ??
            item.Schedule_Ticket_Id;
          let parsedTicketId: number | null = null;
          if (
            rawTicketId !== null &&
            rawTicketId !== undefined &&
            String(rawTicketId).trim() !== "" &&
            String(rawTicketId).trim().toLowerCase() !== "null" &&
            String(rawTicketId).trim().toLowerCase() !== "undefined" &&
            !isNaN(Number(rawTicketId)) &&
            Number(rawTicketId) > 0
          ) {
            parsedTicketId = Number(rawTicketId);
          } else {
            const schNoStr = String(item.schNo || item.Sch_No || "").trim();
            const tckMatch = schNoStr.match(/TCK-0*(\d+)/i);
            if (tckMatch?.[1]) {
              parsedTicketId = Number(tckMatch[1]);
            }
          }

          return {
            schId: currentSchId,
            schNo: item.schNo || item.Sch_No,
            schDate: item.schDate || item.Sch_Date,
            taskId: item.taskId || item.Task_Id,
            taskName: item.taskName || item.Task_Name,
            taskTypeId: taskTypeId,
            taskType: taskTypeMap[taskTypeId] ||
              item.Task_Type ||
              item.taskType ||
              item.task_type ||
              item.Type_Name ||
              item.typeName ||
              `Type ${taskTypeId}`,
            schPlanId: item.schPlanId || item.Sch_Plan_Id,
            planType: item.planType || item.Plan_Type,
            schStartDate: item.schStartDate || item.Sch_Start_Date,
            schEndDate: item.schEndDate || item.Sch_End_Date,
            schFirstStartDate: item.schFirstStartDate || item.Sch_First_Start_Date || item.sch_first_start_date || item.SchFirstStartDate || item.schfirststartdate || null,
            schFirstEndDate: item.schFirstEndDate || item.Sch_First_End_Date || item.sch_first_end_date || item.SchFirstEndDate || item.schfirstenddate || null,
            taskSchTimerBased: item.taskSchTimerBased || item.Task_Sch_Timer_Based,
            schEstStartTime: item.schEstStartTime || item.Sch_Est_Start_Time,
            schEstEndTime: item.schEstEndTime || item.Sch_Est_End_Time,
            taskSchDuration: item.taskSchDuration || item.Task_Sch_Duaration,
            schStatus: item.schStatus || item.Sch_Status ||
              (parsedTicketId ? item.sch_status || item.Schedule_Sch_Status : undefined),
            entryBy: item.entryBy || item.Entry_By,
            entryDate: item.entryDate || item.Entry_Date,
            updateBy: item.updateBy || item.Update_By,
            updateDate: item.updateDate || item.Update_Date,
            projectName: item.projectName || item.Project_Name,
            Project_Id: item.Project_Id ?? item.projectId ?? item.project_id ?? null,
            schType: parseSchType(item.schType || item.Sch_Type || item.Sch_Type_Id || item.schTypeId),
            empCount: item.empCount || item.Emp_Count || item.EmployeeCount || item.Employee_Count || item.employeeCount || item.employee_count || item.assignedEmployees || 0,
            hasExtension: item.hasExtension || item.Has_Extension || 0,
            Ticket_Id: parsedTicketId,
            ticketId: parsedTicketId,

            taskDates: (item.taskDates || item.Task_Dates || item.task_dates || [])?.map((td: any) => {
              if (typeof td === "string" || td instanceof Date) {
                return {
                  aId: 0, schId: currentSchId,
                  taskWorkDate: td instanceof Date ? td.toISOString() : td,
                  taskStartTime: "", taskEndTime: "", remarks: "",
                  assignedBy: "", taskStatus: "", taskDateId: 0
                };
              }
              return {
                aId: td.aId || td.A_Id || td.a_id,
                schId: td.schId || td.Sch_Id || td.sch_id,
                taskWorkDate: td.taskWorkDate || td.Task_Work_Date || td.task_work_date,
                taskStartTime: td.taskStartTime || td.Task_Start_Time || td.task_start_time,
                taskEndTime: td.taskEndTime || td.Task_End_Time || td.task_end_time,
                remarks: td.remarks || td.Remarks || '',
                assignedBy: td.assignedBy || td.Assigned_By || '',
                taskStatus: td.taskStatus || td.Task_Status || td.task_status || '',
                taskDateId: td.taskDateId || td.Task_Date_Id || td.task_date_id || 0
              };
            }) || [],

            planDetails: (item.planDetails || item.Plan_Details || item.plan_details || [])?.map((pd: any) => {
              if (typeof pd === "number" || typeof pd === "string") {
                return { planMonth: null, planDay: Number(pd) };
              }
              return {
                planMonth: pd.planMonth || pd.Plan_Month || pd.plan_month,
                planDay: pd.planDay || pd.Plan_Day || pd.plan_day
              };
            }) || []
          };
        });

        const result = {
          data: transformedData,
          totalPages: totalPages
        };
        if (transformedData.length > 0) {
          projectScheduleCache.set(url, result);
        }
        return result;
      } else {
        toast.error(res?.message || "Failed to load project schedules");
        return { data: [], totalPages: 1 };
      }
    } catch (e: unknown) {
      console.error("getprojectschedule Error:", e);
      toast.error("Network error loading project schedules");
      return { data: [], totalPages: 1 };
    } finally {
      projectScheduleInFlight.delete(url);
      if (typeof loadingOff === 'function') loadingOff();
    }
  })();

  projectScheduleInFlight.set(url, requestPromise);
  return requestPromise;
};

// Get extension history for a schedule
export const getScheduleExtensions = async (
  schId: number,
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<ProjectScheduleExtension[]> => {
  try {
    const res = await fetchLink<BasicApiResponse>({
      address: `${ProjectScheduleAPI}${schId}/extensions`,
      method: "GET",
      loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
      loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined
    });

    if (res && res.success && res.data) {
      if (Array.isArray(res.data)) return res.data as unknown as ProjectScheduleExtension[];
      if (Array.isArray((res.data as any).data)) return (res.data as any).data as unknown as ProjectScheduleExtension[];
      return [];
    } else {
      return [];
    }
  } catch (e: unknown) {
    console.error("getScheduleExtensions Error:", e);
    return [];
  }
};

// Get project dropdown
export const getprojectDropdown = async (
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<ProjectDropdown[]> => {
  try {
    const res = await fetchLink<BasicApiResponse>({
      address: projectAPI,
      method: "GET",
      loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
      loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined
    });

    if (res && res.success) {

      const data = res.data as any;
      if (Array.isArray(data)) {
        return data.map(item => ({
          value: Number(item.Project_Id || item.value || item.projectId),
          label: item.Project_Name || item.label || item.projectName,
        }));
      } else if (data && data.data && Array.isArray(data.data)) {

        return data.data.map((item: any) => ({
          value: Number(item.Project_Id || item.value || item.projectId),
          label: item.Project_Name || item.label || item.projectName,
        }));
      }
      return [];
    } else {
      toast.error(res?.message || "Failed to load Projects");
      return [];
    }
  } catch (e: unknown) {
    console.error("getProjectDropdown Error:", e);
    toast.error("Network error loading Projects");
    return [];
  }
};

// Get task dropdown by project ID
export const gettaskDropdown = async (
  projectId: number,
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<taskDropdown[]> => {
  if (!projectId || projectId === 0) {
    return [];
  }

  try {
    const res = await fetchLink<BasicApiResponse>({
      address: `${taskAPI}${projectId}`,
      method: "GET",
      loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
      loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined
    });

    if (res && res.success) {

      const data = res.data as any;
      if (Array.isArray(data)) {
        return data.map(item => ({
          value: Number(item.Task_Id || item.value || item.taskId),
          label: item.Task_Name || item.label || item.taskName,
          Task_Type_Id: item.Task_Type_Id ? Number(item.Task_Type_Id) : (item.taskTypeId ? Number(item.taskTypeId) : undefined),
        }));
      } else if (data && data.data && Array.isArray(data.data)) {

        return data.data.map((item: any) => ({
          value: Number(item.Task_Id || item.value || item.taskId),
          label: item.Task_Name || item.label || item.taskName,
          Task_Type_Id: item.Task_Type_Id ? Number(item.Task_Type_Id) : (item.taskTypeId ? Number(item.taskTypeId) : undefined),
        }));
      }
      return [];
    } else {
      toast.error(res?.message || "Failed to load tasks");
      return [];
    }
  } catch (e: unknown) {
    console.error("gettaskDropdown Error:", e);
    toast.error("Network error loading tasks");
    return [];
  }
};

// Get task type dropdown
export const gettaskTypeDropdown = async (
  projectId?: number,
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<taskTypeDropdown[]> => {
  try {
    const res = await fetchLink<BasicApiResponse>({
      address: taskTypeAPI,
      method: "GET",
      loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
      loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined
    });

    if (res && res.success) {

      const data = res.data as any;

      let taskTypes: any[] = [];

      if (Array.isArray(data)) {
        taskTypes = data;
      } else if (data && data.data && Array.isArray(data.data)) {
        taskTypes = data.data;
      }

      // Filter by Project_Id if projectId is provided
      let filteredTaskTypes = taskTypes;
      if (projectId && projectId > 0) {
        filteredTaskTypes = taskTypes.filter(
          (item) => item.Project_Id === projectId
        );
      }

      return filteredTaskTypes.map(item => ({
        Task_Type_Id: Number(item.Type_Id || item.Task_Type_Id || item.value || item.typeId),
        Task_Type: item.Type_Name || item.Task_Type || item.label || item.typeName || '',
        Project_Id: item.Project_Id ? Number(item.Project_Id) : null,
      }));
    } else {
      toast.error(res?.message || "Failed to load task types");
      return [];
    }
  } catch (e: unknown) {
    console.error("gettaskTypeDropdown Error:", e);
    toast.error("Network error loading task types");
    return [];
  }
};

// Get schedule plan dropdown
export const getschedulePlanDropdown = async (
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<schedulePlanDropdown[]> => {
  try {
    const res = await fetchLink<BasicApiResponse>({
      address: schedulePlansAPI,
      method: "GET",
      loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
      loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined
    });

    if (res && res.success) {

      const data = res.data as any;
      if (Array.isArray(data)) {

        return data.map((item: any) => ({
          value: Number(item.Plan_Id || item.value || item.planId),
          label: item.Plan_Type || item.label || item.planType
        }));
      } else if (data && data.data && Array.isArray(data.data)) {

        return data.data.map((item: any) => ({
          value: Number(item.Plan_Id || item.value || item.planId),
          label: item.Plan_Type || item.label || item.planType
        }));
      }
      return [];
    } else {
      toast.error(res?.message || "Failed to load schedule plans");
      return [];
    }
  } catch (e: unknown) {
    console.error("getschedulePlanDropdown Error:", e);
    toast.error("Network error loading schedule plans");
    return [];
  }
};

// Helper function to format date for SQL
const formatDateForSQL = (date: Date | string | null): string | null => {
  if (!date) return null;
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return null;
  
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  
  return `${year}-${month}-${day}`;
};

// Helper function to format time
const formatTimeForSQL = (time: string): string => {
  if (!time) return '00:00';
  return time;
};

// Create project schedule
export const createprojectschedule = async (
  body: projectscheduleCreateInput,
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<boolean> => {
  try {
    const selectedDaysToSend = body.selectedDays?.map(day => Number(day)) || [];

    const cleanBody = {
      Sch_No: body.Sch_No,
      Sch_Date: formatDateForSQL(body.Sch_Date || new Date()),
      Task_Id: Number(body.Task_Id),
      Task_Type_Id: Number(body.Task_Type_Id),
      Sch_Plan_Id: Number(body.Sch_Plan_Id),
      Sch_Start_Date: formatDateForSQL(body.Sch_Start_Date),
      Sch_End_Date: formatDateForSQL(body.Sch_End_Date),
      Task_Sch_Timer_Based: Boolean(body.Task_Sch_Timer_Based),
      Sch_Est_Start_Time: formatTimeForSQL(body.Sch_Est_Start_Time),
      Sch_Est_End_Time: formatTimeForSQL(body.Sch_Est_End_Time),
      Task_Sch_Duaration: body.Task_Sch_Duaration ? Number(body.Task_Sch_Duaration) : null,
      Sch_Status: Number(body.Sch_Status),
      Sch_Comp_Date: body.Sch_Comp_Date !== undefined ? (body.Sch_Comp_Date ? formatDateForSQL(body.Sch_Comp_Date) : null) : undefined,
      Entry_By: Number(body.Entry_By),
      Project_Id: body.Project_Id ? Number(body.Project_Id) : null,
      Sch_Type: body.Sch_Type ? Number(body.Sch_Type) : null, // Send user selected value
      Ticket_Id: null,
      planDetails: body.planDetails ? {
        Plan_Month: body.planDetails.Plan_Month !== null && body.planDetails.Plan_Month !== undefined
          ? Number(body.planDetails.Plan_Month)
          : null,
        Plan_Day: body.planDetails.Plan_Day !== null && body.planDetails.Plan_Day !== undefined
          ? Number(body.planDetails.Plan_Day)
          : null
      } : null,
      selectedDays: selectedDaysToSend,
      specificDates: body.specificDates || []
    };

    console.log("Creating schedule with data:", cleanBody);

    const res = await fetchLink<BasicApiResponse>({
      address: ProjectScheduleAPI,
      method: "POST",
      bodyData: cleanBody,
      loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
      loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined
    });

    if (res && res.success) {
      clearProjectScheduleCache();
      toast.success(res.message || "Project schedule created successfully");
      return true;
    } else {
      toast.error(res?.message || "Failed to create project schedule");
      console.error("Create schedule error response:", res);
      return false;
    }
  } catch (e: unknown) {
    console.error("createprojectschedule Error:", e);
    toast.error("Network error creating project schedule");
    return false;
  }
};

// Update project schedule
export const updateprojectschedule = async (
  body: projectscheduleUpdateInput,
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<boolean> => {
  try {
    if (!body.schId) {
      toast.error("Schedule ID is required for update");
      return false;
    }

    const selectedDaysToSend = body.selectedDays?.map(day => Number(day));


    const cleanBody: any = {
      Update_By: Number(body.Update_By)
    };

    if (body.Sch_No) cleanBody.Sch_No = body.Sch_No;
    if (body.Sch_Date) cleanBody.Sch_Date = formatDateForSQL(body.Sch_Date);
    if (body.Task_Id !== undefined) cleanBody.Task_Id = Number(body.Task_Id);
    if (body.Task_Type_Id !== undefined) cleanBody.Task_Type_Id = Number(body.Task_Type_Id);
    if (body.Sch_Plan_Id !== undefined) cleanBody.Sch_Plan_Id = Number(body.Sch_Plan_Id);
    if (body.Sch_Start_Date) cleanBody.Sch_Start_Date = formatDateForSQL(body.Sch_Start_Date);
    if (body.Sch_End_Date) cleanBody.Sch_End_Date = formatDateForSQL(body.Sch_End_Date);
    if (body.Task_Sch_Timer_Based !== undefined) cleanBody.Task_Sch_Timer_Based = Boolean(body.Task_Sch_Timer_Based);
    if (body.Sch_Est_Start_Time) cleanBody.Sch_Est_Start_Time = formatTimeForSQL(body.Sch_Est_Start_Time);
    if (body.Sch_Est_End_Time) cleanBody.Sch_Est_End_Time = formatTimeForSQL(body.Sch_Est_End_Time);
    if (body.Task_Sch_Duaration !== undefined) cleanBody.Task_Sch_Duaration = body.Task_Sch_Duaration ? Number(body.Task_Sch_Duaration) : null;
    if (body.Sch_Status !== undefined) cleanBody.Sch_Status = Number(body.Sch_Status);
    if (body.Sch_Comp_Date !== undefined) cleanBody.Sch_Comp_Date = body.Sch_Comp_Date ? formatDateForSQL(body.Sch_Comp_Date) : null;
    if (body.Project_Id !== undefined) cleanBody.Project_Id = Number(body.Project_Id);
    if (body.Sch_Type !== undefined) cleanBody.Sch_Type = Number(body.Sch_Type);
    if (body.Ticket_Id !== undefined) {
      if (body.Ticket_Id !== null && body.Ticket_Id !== "" && !isNaN(Number(body.Ticket_Id)) && Number(body.Ticket_Id) > 0) {
        cleanBody.Ticket_Id = Number(body.Ticket_Id);
      } else {
        cleanBody.Ticket_Id = null;
      }
    } else if (body.Sch_No) {
      const m = String(body.Sch_No).match(/TCK-0*(\d+)/i);
      if (m?.[1]) {
        cleanBody.Ticket_Id = Number(m[1]);
      } else {
        cleanBody.Ticket_Id = null;
      }
    } else {
      cleanBody.Ticket_Id = null;
    }
    if (body.Sch_First_Start_Date !== undefined) {
      const formatted = body.Sch_First_Start_Date ? formatDateForSQL(body.Sch_First_Start_Date) : null;
      cleanBody.Sch_First_Start_Date = formatted;
      cleanBody.schFirstStartDate = formatted;
      cleanBody.sch_first_start_date = formatted;
      cleanBody.Sch_first_start_date = formatted;
      cleanBody.SchFirstStartDate = formatted;
      cleanBody.schfirststartdate = formatted;
    }
    if (body.Sch_First_End_Date !== undefined) {
      const formatted = body.Sch_First_End_Date ? formatDateForSQL(body.Sch_First_End_Date) : null;
      cleanBody.Sch_First_End_Date = formatted;
      cleanBody.schFirstEndDate = formatted;
      cleanBody.sch_first_end_date = formatted;
      cleanBody.Sch_first_end_date = formatted;
      cleanBody.SchFirstEndDate = formatted;
      cleanBody.schfirstenddate = formatted;
    }

    if (body.planDetails) {
      cleanBody.planDetails = {
        Plan_Month: body.planDetails.Plan_Month !== null && body.planDetails.Plan_Month !== undefined
          ? Number(body.planDetails.Plan_Month)
          : null,
        Plan_Day: body.planDetails.Plan_Day !== null && body.planDetails.Plan_Day !== undefined
          ? Number(body.planDetails.Plan_Day)
          : null
      };
    }

    if (selectedDaysToSend !== undefined) {
      cleanBody.selectedDays = selectedDaysToSend;
    }

    if (body.specificDates) {
      cleanBody.specificDates = body.specificDates;
    }

    if (body.isExtension !== undefined) {
      cleanBody.isExtension = body.isExtension;
      if (body.isExtension) {
        cleanBody.Sch_Id = body.schId;
        if (body.Sch_Start_Date) cleanBody.Sch_EX_Start_Date = formatDateForSQL(body.Sch_Start_Date);
        if (body.Sch_End_Date) cleanBody.Sch_EX_End_Date = formatDateForSQL(body.Sch_End_Date);
      }
    }

    console.log("Updating schedule with data:", cleanBody);

    const res = await fetchLink<BasicApiResponse>({
      address: `${ProjectScheduleAPI}${body.schId}`,
      method: "PUT",
      bodyData: cleanBody,
      loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
      loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined
    });

    if (res?.success) {
      clearProjectScheduleCache();
      toast.success(res.message || "Project schedule updated successfully");
      return true;
    } else {
      toast.error(res?.message || "Failed to update project schedule");
      return false;
    }
  } catch (e: unknown) {
    console.error("updateprojectschedule Error:", e);
    toast.error("Network error updating project schedule");
    return false;
  }
};

// Delete project schedule
export const deleteprojectschedule = async (
  id: number,
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<boolean> => {
  try {
    const res = await fetchLink<BasicApiResponse>({
      address: `${ProjectScheduleAPI}${id}`,
      method: "DELETE",
      loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
      loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined
    });

    if (res && res.success) {
      clearProjectScheduleCache();
      toast.success(res.message || "Project schedule deleted successfully");
      return true;
    } else {
      toast.error(res?.message || "Failed to delete project schedule");
      return false;
    }
  } catch (e: unknown) {
    console.error("DELETE projectschedule Error:", e);
    toast.error("Network error deleting project schedule");
    return false;
  }
};

export const getprojectscheduleextensions = async (
  id: number,
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<any[]> => {
  try {
    const res = await fetchLink<BasicApiResponse>({
      address: `${ProjectScheduleAPI}${id}/extensions`,
      method: "GET",
      loadingOn: typeof loadingOn === 'function' ? loadingOn : undefined,
      loadingOff: typeof loadingOff === 'function' ? loadingOff : undefined
    });

    if (res?.success) {
      return res.data || [];
    } else {
      toast.error(res?.message || "Failed to fetch extension history");
      return [];
    }
  } catch (e: unknown) {
    console.error("getprojectscheduleextensions Error:", e);
    toast.error("Network error fetching extensions");
    return [];
  }
};
