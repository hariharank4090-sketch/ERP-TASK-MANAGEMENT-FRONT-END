import { toast } from "react-toastify";
import { fetchLink } from "../../../Components/customFetch";
import type {
  LeaveRecord,
  LeaveCreateInput,
  LeaveUpdateInput,
  EmployeeDropdown,
  LeaveTypeDropdown,
  DepartmentDropdown,
  BasicApiResponse,
  DeletedLeaveNote,
  RequestKind,
} from "./Variables ";
import { dateForInput, getRecordKind, minutesBetween } from "./Variables ";

const leaveAPI = "masters/leave";
const leaveTypeAPI = "masters/leaveType/";
const userAPI = "masters/users";
const departmentAPI = "attendance/salesperson/departments";

const META_STORAGE_KEY = "leave_module_meta_v1";
const PENDING_META_STORAGE_KEY = "leave_module_pending_meta_v1";
const DELETED_NOTES_KEY = "leave_module_deleted_notes_v1";
const ASSIGNED_RECORDS_KEY = "leave_module_assigned_records_v1";

type LeaveUser = {
  Global_User_ID?: number | string;
  Local_User_ID?: number | string | null;
  UserId?: number | string | null;
  User_Id?: number | string | null;
  user_id?: number | string | null;
  Emp_Id?: number | string | null;
  emp_id?: number | string | null;
  Employee_Id?: number | string | null;
  Name: string;
  UserTypeId: number | string;
  Department?: string;
  Department_Name?: string;
  Dept?: string;
};

type EmployeeDepartment = {
  Emp_Id?: number | string | null;
  emp_id?: number | string | null;
  Emp_Name?: string | null;
  emp_name?: string | null;
  User_Mgt_Id?: number | string | null;
  user_mgt_id?: number | string | null;
  Department?: string | null;
  department?: string | null;
  Department_Name?: string | null;
};

type LeaveExtraMeta = {
  Kind?: RequestKind;
  FromTime?: string;
  ToTime?: string;
  Minutes?: number;
  Seen?: boolean;
  IncSeen?: boolean;
  InChargeNew?: number | null;
  EditSeen?: boolean;
  EditNote?: string;
};

type ApiCallOptions = {
  silent?: boolean;
  successMessage?: string;
};

// ─── Local Metadata / Notice Helpers ──────────────────────────────────────────
// Preserves Leave/Permission metadata & employee notification flags even if the
// backend table doesn't yet store those extra columns. Backend values always win
// when present on the API response.

const readJsonStorage = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

const writeJsonStorage = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
};

const getMetaMap = (): Record<string, LeaveExtraMeta> =>
  readJsonStorage<Record<string, LeaveExtraMeta>>(META_STORAGE_KEY, {});

const saveMetaEntry = (id: number | string, patch: LeaveExtraMeta): void => {
  const key = String(id);
  const map = getMetaMap();
  const cleanPatch: LeaveExtraMeta = {};
  (Object.keys(patch) as (keyof LeaveExtraMeta)[]).forEach((k) => {
    if (patch[k] !== undefined) {
      (cleanPatch as Record<string, unknown>)[k] = patch[k];
    }
  });
  map[key] = { ...map[key], ...cleanPatch };
  writeJsonStorage(META_STORAGE_KEY, map);
};

const deleteMetaEntry = (id: number | string): void => {
  const map = getMetaMap();
  if (String(id) in map) {
    delete map[String(id)];
    writeJsonStorage(META_STORAGE_KEY, map);
  }
};

const makeRecordSignature = (r: {
  User_Id?: number | string;
  FromDate?: string;
  ToDate?: string;
  Reason?: string;
}): string =>
  `${Number(r.User_Id) || 0}|${dateForInput(r.FromDate)}|${dateForInput(r.ToDate)}|${String(r.Reason || "").trim()}`;

const savePendingMeta = (sig: string, patch: LeaveExtraMeta): void => {
  const map = readJsonStorage<Record<string, LeaveExtraMeta>>(PENDING_META_STORAGE_KEY, {});
  map[sig] = patch;
  writeJsonStorage(PENDING_META_STORAGE_KEY, map);
};

const consumePendingMeta = (sig: string): LeaveExtraMeta | undefined => {
  const map = readJsonStorage<Record<string, LeaveExtraMeta>>(PENDING_META_STORAGE_KEY, {});
  if (!(sig in map)) return undefined;
  const val = map[sig];
  delete map[sig];
  writeJsonStorage(PENDING_META_STORAGE_KEY, map);
  return val;
};

export const getDeletedLeaveNotes = (userId?: number): DeletedLeaveNote[] => {
  const all = readJsonStorage<DeletedLeaveNote[]>(DELETED_NOTES_KEY, []);
  if (userId === undefined) return all;
  return all.filter((n) => Number(n.User_Id) === Number(userId));
};

export const addDeletedLeaveNote = (note: DeletedLeaveNote): void => {
  const all = readJsonStorage<DeletedLeaveNote[]>(DELETED_NOTES_KEY, []);
  const filtered = all.filter((n) => Number(n.Id) !== Number(note.Id));
  filtered.unshift(note);
  writeJsonStorage(DELETED_NOTES_KEY, filtered.slice(0, 50));
};

export const dismissDeletedLeaveNote = (id: number): void => {
  const all = readJsonStorage<DeletedLeaveNote[]>(DELETED_NOTES_KEY, []);
  writeJsonStorage(
    DELETED_NOTES_KEY,
    all.filter((n) => Number(n.Id) !== Number(id))
  );
};

const getAssignedRecordsMap = (): Record<string, LeaveRecord> =>
  readJsonStorage<Record<string, LeaveRecord>>(ASSIGNED_RECORDS_KEY, {});

const syncAssignedRecordsCache = (
  records: LeaveRecord[],
  replaceAll = false
): void => {
  const map: Record<string, LeaveRecord> = replaceAll
    ? {}
    : getAssignedRecordsMap();
  records.forEach((r) => {
    const idKey = String(r.Id);
    const inc = Number(r.InCharge);
    const uid = Number(r.User_Id);
    if (inc > 0 && inc !== uid) {
      map[idKey] = r;
    } else if (idKey in map) {
      delete map[idKey];
    }
  });
  writeJsonStorage(ASSIGNED_RECORDS_KEY, map);
};

const upsertAssignedRecordFromUpdate = (body: LeaveUpdateInput): void => {
  const map = getAssignedRecordsMap();
  const idKey = String(body.Id);
  const existing = map[idKey];

  if (body.User_Id !== undefined || body.InCharge !== undefined) {
    const merged: LeaveRecord = {
      ...(existing ?? ({} as LeaveRecord)),
      ...(body as unknown as LeaveRecord),
      Id: body.Id,
    };
    const inc = Number(merged.InCharge);
    const uid = Number(merged.User_Id);
    if (inc > 0 && uid > 0 && inc !== uid) {
      map[idKey] = merged;
    } else if (idKey in map) {
      delete map[idKey];
    }
    writeJsonStorage(ASSIGNED_RECORDS_KEY, map);
  } else if (existing) {
    map[idKey] = {
      ...existing,
      ...(body as unknown as Partial<LeaveRecord>),
      Id: body.Id,
    };
    writeJsonStorage(ASSIGNED_RECORDS_KEY, map);
  }
};

const removeAssignedRecord = (id: number | string): void => {
  const map = getAssignedRecordsMap();
  const idKey = String(id);
  if (idKey in map) {
    delete map[idKey];
    writeJsonStorage(ASSIGNED_RECORDS_KEY, map);
  }
};

export const getCachedAssignedRecords = (userId: number): LeaveRecord[] => {
  const map = getAssignedRecordsMap();
  const list = Object.values(map);
  return normalizeRecords(list).filter(
    (r) => Number(r.InCharge) === Number(userId) && Number(r.User_Id) !== Number(userId)
  );
};

const normalizeRecords = (data: unknown): LeaveRecord[] => {
  if (!Array.isArray(data)) return [];
  const metaMap = getMetaMap();

  return data
    .filter((row) => {
      const flag = row.Del_Flag ?? row.del_flag;
      return flag !== 1 && flag !== "1" && flag !== true;
    })
    .map((raw) => {
      const row = raw as LeaveRecord;
      const idKey = String(row.Id);
      let meta = metaMap[idKey];

      if (!meta) {
        const pending = consumePendingMeta(makeRecordSignature(row));
        if (pending) {
          meta = pending;
          saveMetaEntry(row.Id, pending);
        }
      }

      const merged: LeaveRecord = {
        ...row,
        Kind: row.Kind ?? meta?.Kind,
        FromTime: row.FromTime ?? meta?.FromTime,
        ToTime: row.ToTime ?? meta?.ToTime,
        Minutes: row.Minutes ?? meta?.Minutes,
        Seen: row.Seen !== undefined ? Boolean(row.Seen) : meta?.Seen ?? true,
        IncSeen: row.IncSeen !== undefined ? Boolean(row.IncSeen) : meta?.IncSeen,
        InChargeNew: row.InChargeNew ?? meta?.InChargeNew,
        EditSeen: row.EditSeen !== undefined ? Boolean(row.EditSeen) : meta?.EditSeen,
        EditNote: row.EditNote ?? meta?.EditNote,
      };

      const kind = getRecordKind(merged);
      const mins =
        kind === "Permission"
          ? Number(merged.Minutes) || minutesBetween(merged.FromTime, merged.ToTime)
          : merged.Minutes;

      return {
        ...merged,
        Kind: kind,
        Minutes: mins,
        Status: merged.Status || "Pending",
        Approver_Reason: merged.Approver_Reason ?? "",
      };
    });
};

// ─── Fetch Leave List ─────────────────────────────────────────────────────────

export const getLeaveList = async (
  params: {
    UserId?: number | string;
    FromDate?: string;
    ToDate?: string;
    UserTypeId?: number;
  },
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<LeaveRecord[]> => {
  try {
    if (typeof loadingOn === "function") loadingOn();

    const query = new URLSearchParams();

    if (
      params.UserId !== undefined &&
      params.UserId !== "0" &&
      params.UserId !== 0
    ) {
      query.set("UserId", String(params.UserId));
    }
    if (params.FromDate) query.set("FromDate", params.FromDate);
    if (params.ToDate) query.set("ToDate", params.ToDate);
    if (params.UserTypeId !== undefined) {
      query.set("UserTypeId", String(params.UserTypeId));
    }

    const queryString = query.toString();
    const address = queryString ? `${leaveAPI}?${queryString}` : leaveAPI;

    const res = await fetchLink<BasicApiResponse>({
      address,
      method: "GET",
      bypassCache: true,
    });

    if (!res?.success) throw new Error(res?.message || "Failed to load leave list");
    const normalized = normalizeRecords(res.data);
    if (!params.UserId && !params.FromDate && !params.ToDate) {
      syncAssignedRecordsCache(normalized, false);
    }
    return normalized;
  } catch (e: unknown) {
    console.error("getLeaveList Error:", e);
    throw e;
  } finally {
    if (typeof loadingOff === "function") loadingOff();
  }
};

export const getAssignedLeaveList = async (userId: number): Promise<LeaveRecord[]> => {
  const res = await fetchLink<BasicApiResponse>({
    address: `${leaveAPI}/approve-data?userId=${encodeURIComponent(userId)}`,
    method: "GET",
    bypassCache: true,
  });
  if (!res?.success) throw new Error(res?.message || "Failed to load assigned leave records");
  return normalizeRecords(res.data);
};

// ─── Create Leave / Permission ────────────────────────────────────────────────

export const createLeave = async (
  body: LeaveCreateInput,
  loadingOn?: () => void,
  loadingOff?: () => void,
  options?: ApiCallOptions
): Promise<boolean> => {
  try {
    if (typeof loadingOn === "function") loadingOn();

    const res = await fetchLink<BasicApiResponse>({
      address: leaveAPI,
      method: "POST",
      bodyData: body,
    });

    if (res && res.success) {
      const extraMeta: LeaveExtraMeta = {
        Kind: body.Kind,
        FromTime: body.FromTime,
        ToTime: body.ToTime,
        Minutes: body.Minutes,
        Seen: body.Seen ?? true,
        IncSeen: body.IncSeen,
        InChargeNew: body.InChargeNew,
      };
      const createdObj =
        res.data && typeof res.data === "object" && !Array.isArray(res.data)
          ? (res.data as unknown as Record<string, unknown>)
          : null;
      const createdId = Number(createdObj?.Id ?? createdObj?.id ?? createdObj?.insertId);
      if (createdId > 0) {
        saveMetaEntry(createdId, extraMeta);
        syncAssignedRecordsCache(
          [
            {
              ...(body as unknown as LeaveRecord),
              Id: createdId,
              Status: body.Status || "Pending",
              Approver_Reason: body.Approver_Reason || "",
            },
          ],
          false
        );
      } else {
        savePendingMeta(makeRecordSignature(body), extraMeta);
      }

      if (!options?.silent) {
        toast.success(options?.successMessage || res.message || "Request saved");
      }
      return true;
    } else {
      if (!options?.silent) {
        toast.error(res?.message || "Failed to save request");
      }
      return false;
    }
  } catch (e: unknown) {
    console.error("createLeave Error:", e);
    if (!options?.silent) {
      toast.error("Network error saving request");
    }
    return false;
  } finally {
    if (typeof loadingOff === "function") loadingOff();
  }
};

// ─── Update Leave / Permission ────────────────────────────────────────────────

export const updateLeave = async (
  body: LeaveUpdateInput,
  loadingOn?: () => void,
  loadingOff?: () => void,
  options?: ApiCallOptions
): Promise<boolean> => {
  try {
    if (typeof loadingOn === "function") loadingOn();

    if (!body.Id) {
      if (!options?.silent) toast.error("Leave ID is required for update");
      return false;
    }

    const res = await fetchLink<BasicApiResponse>({
      address: leaveAPI,
      method: "PUT",
      bodyData: body,
    });

    if (res?.success) {
      saveMetaEntry(body.Id, {
        Kind: body.Kind,
        FromTime: body.FromTime,
        ToTime: body.ToTime,
        Minutes: body.Minutes,
        Seen: body.Seen,
        IncSeen: body.IncSeen,
        InChargeNew: body.InChargeNew,
        EditSeen: body.EditSeen,
        EditNote: body.EditNote,
      });
      upsertAssignedRecordFromUpdate(body);
      if (!options?.silent) {
        toast.success(options?.successMessage || res.message || "Updated successfully");
      }
      return true;
    } else {
      if (!options?.silent) {
        toast.error(res?.message || "Failed to update request");
      }
      return false;
    }
  } catch (e: unknown) {
    console.error("updateLeave Error:", e);
    if (!options?.silent) {
      toast.error("Network error updating request");
    }
    return false;
  } finally {
    if (typeof loadingOff === "function") loadingOff();
  }
};

export const markLeaveNoticeSeen = async (
  id: number,
  patch: Pick<LeaveUpdateInput, "Seen" | "IncSeen" | "EditSeen">
): Promise<boolean> => {
  saveMetaEntry(id, patch);
  return true;
};

// ─── Delete Leave / Cancel Request ────────────────────────────────────────────

export const deleteLeaveRecord = async (
  id: number,
  loadingOn?: () => void,
  loadingOff?: () => void,
  options?: ApiCallOptions
): Promise<boolean> => {
  try {
    if (typeof loadingOn === "function") loadingOn();

    const res = await fetchLink<BasicApiResponse>({
      address: leaveAPI,
      method: "DELETE",
      bodyData: { Id: id },
    });

    if (res?.success) {
      deleteMetaEntry(id);
      removeAssignedRecord(id);
      if (!options?.silent) {
        toast.success(options?.successMessage || res.message || "Done");
      }
      return true;
    } else {
      if (!options?.silent) {
        toast.error(res?.message || "Failed to delete request");
      }
      return false;
    }
  } catch (e: unknown) {
    console.error("deleteLeaveRecord Error:", e);
    if (!options?.silent) {
      toast.error("Network error deleting request");
    }
    return false;
  } finally {
    if (typeof loadingOff === "function") loadingOff();
  }
};

// ─── Employee Dropdown ────────────────────────────────────────────────────────

export const getEmployeeDropdown = async (
  _companyId?: number,
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<EmployeeDropdown[]> => {
  try {
    if (typeof loadingOn === "function") loadingOn();

    const res = await fetchLink<LeaveUser>({
      address: userAPI,
      method: "GET",
    });

    if (!res?.success || !Array.isArray(res.data)) {
      toast.error(res?.message || "Failed to load employees");
      return [];
    }

    const employeeResponse = await fetchLink<EmployeeDepartment>({
      address: "masters/employees",
      method: "GET",
    }).catch(() => null);
    const departmentsByUser = new Map<number, string>();
    const departmentsByEmployee = new Map<number, string>();
    const departmentsByName = new Map<string, string>();
    if (employeeResponse?.success && Array.isArray(employeeResponse.data)) {
      for (const employee of employeeResponse.data) {
        const userId = Number(employee.User_Mgt_Id) || Number(employee.user_mgt_id);
        const employeeId = Number(employee.Emp_Id) || Number(employee.emp_id);
        const department = [employee.Department, employee.department, employee.Department_Name]
          .map((value) => String(value ?? "").trim())
          .find(Boolean) ?? "";
        const name = String(employee.Emp_Name || employee.emp_name || "").trim().toLowerCase();
        if (userId > 0 && department) departmentsByUser.set(userId, department);
        if (employeeId > 0 && department) departmentsByEmployee.set(employeeId, department);
        if (name) departmentsByName.set(name, departmentsByName.has(name) ? "" : department);
      }
    }

    return res.data
      .filter((user) => Number(user.Global_User_ID) > 0)
      .map((user) => ({
        value: Number(user.Global_User_ID),
        label: user.Name,
        userTypeId: Number(user.UserTypeId),
        dept: [user.Emp_Id, user.emp_id, user.Employee_Id]
          .map((id) => departmentsByEmployee.get(Number(id))).find(Boolean) ||
          [user.Local_User_ID, user.UserId, user.User_Id, user.user_id]
            .map((id) => departmentsByUser.get(Number(id))).find(Boolean) ||
          departmentsByUser.get(Number(user.Global_User_ID)) ||
          [user.Department, user.Department_Name, user.Dept]
            .map((department) => String(department ?? "").trim())
            .find(Boolean) ||
          departmentsByName.get(String(user.Name ?? "").trim().toLowerCase()) ||
          "",
      }));
  } catch (e: unknown) {
    console.error("getEmployeeDropdown Error:", e);
    toast.error("Network error loading employees");
    return [];
  } finally {
    if (typeof loadingOff === "function") loadingOff();
  }
};

// ─── Leave Type Dropdown ──────────────────────────────────────────────────────

export const getLeaveTypeDropdown = async (
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<LeaveTypeDropdown[]> => {
  try {
    if (typeof loadingOn === "function") loadingOn();

    const res = await fetchLink<BasicApiResponse>({
      address: leaveTypeAPI,
      method: "GET",
    });

    if (res && res.success) {
      return (res.data as unknown as LeaveTypeDropdown[]) ?? [];
    } else {
      toast.error(res?.message || "Failed to load leave types");
      return [];
    }
  } catch (e: unknown) {
    console.error("getLeaveTypeDropdown Error:", e);
    toast.error("Network error loading leave types");
    return [];
  } finally {
    if (typeof loadingOff === "function") loadingOff();
  }
};

// ─── Department Dropdown ──────────────────────────────────────────────────────

export const getDepartmentDropdown = async (
  _companyId?: number,
  loadingOn?: () => void,
  loadingOff?: () => void
): Promise<DepartmentDropdown[]> => {
  try {
    if (typeof loadingOn === "function") loadingOn();

    const res = await fetchLink<BasicApiResponse>({
      address: departmentAPI,
      method: "GET",
    });

    if (res && res.success && Array.isArray(res.data)) {
      return res.data as unknown as DepartmentDropdown[];
    } else {
      toast.error(res?.message || "Failed to load departments");
      return [];
    }
  } catch (e: unknown) {
    console.error("getDepartmentDropdown Error:", e);
    toast.error("Network error loading departments");
    return [];
  } finally {
    if (typeof loadingOff === "function") loadingOff();
  }
};
