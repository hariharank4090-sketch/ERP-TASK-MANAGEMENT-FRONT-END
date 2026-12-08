import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Alert, Box, IconButton, Tooltip, Typography } from "@mui/material";
import { Refresh } from "@mui/icons-material";
import { toast } from "react-toastify";
import FilterButton from "../../../Components/FilterButton";
import FilterSideSlider from "../../../Components/FilterSideSlider";

import { useAuth, type User } from "../../../auth/authContext";
import type { PageProps } from "../../../routes/indexRouter";
import { LeaveDialog } from "./Leavemasterdialog";

import {
  getLeaveList,
  getAssignedLeaveList,
  createLeave,
  updateLeave,
  deleteLeaveRecord,
  getEmployeeDropdown,
  getLeaveTypeDropdown,
  getDepartmentDropdown,
  getDeletedLeaveNotes,
  addDeletedLeaveNote,
  dismissDeletedLeaveNote,
  markLeaveNoticeSeen,
} from "./Leavemaster.api";

import type {
  LeaveRecord,
  EmployeeDropdown,
  LeaveTypeDropdown,
  DepartmentDropdown,
  LeaveFormState,
  LeaveFilterState,
  LeaveDialogMode,
  ConfirmActionState,
  DeletedLeaveNote,
  RequestKind,
  RequestStatus,
} from "./Variables ";

import {
  emptyLeaveForm,
  PERM_MAX_MINUTES,
  PERM_MAX_PER_MONTH,
  getLocalIsoDate,
  dateForInput,
  fmtDate,
  minutesBetween,
  getLeaveTypeTotal,
  getRecordKind,
  spanText,
} from "./Variables ";

// ─── Date Range Helper ────────────────────────────────────────────────────────

const createInitialFilters = (): LeaveFilterState => {
  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - 10);

  return {
    employeeId: 0,
    fromDate: getLocalIsoDate(start),
    toDate: getLocalIsoDate(today),
    kind: "All",
    status: "All",
  };
};

const overlapsDateRange = (record: LeaveRecord, from: string, to: string): boolean => {
  if (!from && !to) return true;
  const start = dateForInput(record.FromDate);
  const end = dateForInput(record.ToDate) || start;
  return Boolean(start) && (!from || end >= from) && (!to || start <= to);
};

// ─── Styling Constants (matching the Leave & Permission HTML design) ──────────

const C = {
  bg: "#f6f4f0",
  card: "#ffffff",
  ink: "#26221c",
  mute: "#6f675b",
  line: "#e2dccf",
  brand: "#c99f65",
  brandDark: "#b8894d",
  blue: "#1976d2",
  ok: "#1d7a46",
  okBg: "#e2f4ea",
  warn: "#9a6200",
  warnBg: "#fdf1d8",
  bad: "#b3261e",
  badBg: "#fbe4e2",
  perm: "#5b4bb5",
  permBg: "#ebe8fa",
};

const normalizeStatus = (status?: string) => {
  const value = status?.trim() || "Pending";
  switch (value.toLowerCase()) {
    case "approve":
    case "approved":
      return "Approved";
    case "reject":
    case "rejected":
      return "Rejected";
    case "pending":
      return "Pending";
    case "cancelled":
      return "Cancelled";
    default:
      return value;
  }
};

const statusColors = (status: string) => {
  switch ((status || "Pending").toLowerCase()) {
    case "approved":
      return { bg: C.okBg, color: C.ok };
    case "rejected":
      return { bg: C.badBg, color: C.bad };
    case "cancelled":
      return { bg: C.bg, color: C.mute };
    default:
      return { bg: C.warnBg, color: C.warn };
  }
};

const miniBtnStyle = (
  variant: "ok" | "red" | "blue" | "out"
): React.CSSProperties => {
  const base: React.CSSProperties = {
    fontFamily: "inherit",
    fontWeight: 600,
    cursor: "pointer",
    borderRadius: "8px",
    height: "30px",
    padding: "0 10px",
    fontSize: "0.8rem",
    border: "none",
    whiteSpace: "nowrap",
  };
  if (variant === "ok") return { ...base, background: C.ok, color: "#fff" };
  if (variant === "red") return { ...base, background: C.bad, color: "#fff" };
  if (variant === "blue") return { ...base, background: C.blue, color: "#fff" };
  return {
    ...base,
    background: "transparent",
    color: C.ink,
    border: `1px solid ${C.line}`,
  };
};


const drawerFieldStyle: React.CSSProperties = {
  fontFamily: "inherit",
  fontSize: "0.95rem",
  padding: "8px 10px",
  border: `1px solid ${C.line}`,
  borderRadius: "8px",
  background: C.card,
  color: C.ink,
  height: "48px",
  width: "100%",
  boxSizing: "border-box",
};

// ─── Main Screen Component ────────────────────────────────────────────────────

const LeaveMasterScreen: React.FC<PageProps & { user: User | null }> = ({
  loadingOn,
  loadingOff,
  user,
}) => {
  const userId = Number(user?.Global_User_ID ?? user?.id);
  const role = Number(user?.UserTypeId ?? user?.userType ?? -1);
  const isAdmin = role === 0 || role === 1;
  const canApprove = isAdmin || role === 2;
  const companyId = user?.Company_Id ?? undefined;
  const userName = user?.Name ?? user?.name ?? "";
  const today = useMemo(() => getLocalIsoDate(), []);

  // ── Data State ────────────────────────────────────────────────────────────
  const [allRecords, setAllRecords] = useState<LeaveRecord[]>([]);
  const [deletedNotes, setDeletedNotes] = useState<DeletedLeaveNote[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isLoadingDropdowns, setIsLoadingDropdowns] = useState(false);

  // ── Dropdowns ─────────────────────────────────────────────────────────────
  const [allEmployees, setAllEmployees] = useState<EmployeeDropdown[]>([]);
  const [leaveTypeOptions, setLeaveTypeOptions] = useState<LeaveTypeDropdown[]>([]);
  const [departments, setDepartments] = useState<DepartmentDropdown[]>([]);

  // ── Search & Filter Drawer State (with snapshot/restore on cancel) ────────
  const [searchTerm, setSearchTerm] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<LeaveFilterState>(createInitialFilters);
  const [draftFilters, setDraftFilters] = useState<LeaveFilterState>(createInitialFilters);
  const invalidDateRange = Boolean(
    draftFilters.fromDate && draftFilters.toDate && draftFilters.fromDate > draftFilters.toDate
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  // ── Dialog State ──────────────────────────────────────────────────────────
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<LeaveDialogMode>("form");
  const [editingRecord, setEditingRecord] = useState<LeaveRecord | null>(null);
  const [deleteRecord, setDeleteRecord] = useState<LeaveRecord | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmActionState | null>(null);
  const [formState, setFormState] = useState<LeaveFormState>(emptyLeaveForm);
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ── Derived Employee Helpers ──────────────────────────────────────────────

  const defaultAdmin = useMemo(() => {
    return (
      allEmployees.find((e) => e.userTypeId === 1) ??
      allEmployees.find((e) => e.userTypeId === 0) ??
      null
    );
  }, [allEmployees]);

  const defaultAdminId = defaultAdmin?.value ?? 0;

  const staffEmployees = useMemo(() => {
    const nonAdmin = allEmployees.filter(
      (e) => e.userTypeId !== 0 && e.userTypeId !== 1
    );
    return nonAdmin.length > 0 ? nonAdmin : allEmployees;
  }, [allEmployees]);

  const empName = useCallback(
    (id?: number | string | null): string => {
      if (id === null || id === undefined || id === "") return "--";
      const found = allEmployees.find((e) => Number(e.value) === Number(id));
      return found?.label ?? `User #${id}`;
    },
    [allEmployees]
  );

  const typeName = useCallback(
    (id?: number | string | null): string => {
      if (id === null || id === undefined || id === "") return "--";
      const found = leaveTypeOptions.find((t) => Number(t.Id) === Number(id));
      return found?.LeaveType ?? "--";
    },
    [leaveTypeOptions]
  );

  const mgrMode = useCallback(
    (rec?: LeaveRecord | null): boolean =>
      isAdmin || (Boolean(rec) && Number(rec!.User_Id) !== userId),
    [isAdmin, userId]
  );

  const refresh = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  // ── Load Dropdowns ────────────────────────────────────────────────────────

  useEffect(() => {
    if (!(userId > 0)) return;
    let active = true;
    setIsLoadingDropdowns(true);
    Promise.all([
      getEmployeeDropdown(companyId),
      getLeaveTypeDropdown(),
      getDepartmentDropdown(companyId),
    ])
      .then(([empList, leaveTypes, deptList]) => {
        if (!active) return;
        const hasSelf = empList.some((e) => Number(e.value) === userId);
        const mergedEmps = hasSelf
          ? empList
          : [...empList, { value: userId, label: userName || `User #${userId}`, userTypeId: role }];
        setAllEmployees(mergedEmps);
        setLeaveTypeOptions(leaveTypes);
        setDepartments(deptList);
      })
      .catch(() => {
        if (active) setError("Failed to load dropdown data");
      })
      .finally(() => {
        if (active) setIsLoadingDropdowns(false);
      });
    return () => {
      active = false;
    };
  }, [userId, companyId, userName, role]);

  // ── Load Leave / Permission Records ───────────────────────────────────────

  useEffect(() => {
    if (!(userId > 0)) return;
    let active = true;
    setIsLoadingList(true);

    const loadPromise = isAdmin
      ? getLeaveList({})
      : canApprove
        ? Promise.all([
            getLeaveList({}).catch(() => getLeaveList({ UserId: userId })),
            getAssignedLeaveList(userId).catch(() => [] as LeaveRecord[]),
          ]).then(([list, assignedList]) => {
            const map = new Map<string, LeaveRecord>();
            list.forEach((r) => {
              if (Number(r.User_Id) === userId || Number(r.InCharge) === userId) {
                map.set(String(r.Id), r);
              }
            });
            assignedList.forEach((r) => {
              if (!map.has(String(r.Id))) map.set(String(r.Id), r);
            });
            return Array.from(map.values());
          })
        : getLeaveList({})
            .then((records) =>
              records.filter(
                (r) =>
                  Number(r.User_Id) === userId || Number(r.InCharge) === userId
              )
            )
            .catch(() => getLeaveList({ UserId: userId }));

    loadPromise
      .then((records) => {
        if (!active) return;
        setAllRecords(records);
        if (!isAdmin) {
          setDeletedNotes(getDeletedLeaveNotes(userId));
        }
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load leave records"
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingList(false);
      });

    return () => {
      active = false;
    };
  }, [userId, isAdmin, canApprove, reloadTick]);

  // ── Resolve Records ───────────────────────────────────────────────────────

  const resolvedRecords = useMemo<LeaveRecord[]>(() => {
    return allRecords.map((r) => {
      const kind = getRecordKind(r);
      const inChargeName =
        allEmployees.find((employee) => Number(employee.value) === Number(r.InCharge))?.label ||
        r.InChargeName ||
        empName(r.InCharge);
      return {
        ...r,
        Kind: kind,
        UserName: empName(r.User_Id),
        LeaveType: kind === "Leave" ? typeName(r.LeaveType_Id) : "--",
        InChargeName: inChargeName,
        ApproverName: r.Approved_By ? empName(r.Approved_By) : r.ApproverName,
        Status: normalizeStatus(r.Status),
        Approver_Reason: r.Approver_Reason ?? "",
      };
    });
  }, [allRecords, allEmployees, empName, typeName]);

  // ── Balance & Permission Quota Calculations (exact HTML methods) ──────────

  const usedDays = useCallback(
    (uid: number, typeId: number, ignoreId?: number | string): number =>
      resolvedRecords
        .filter(
          (r) =>
            getRecordKind(r) === "Leave" &&
            Number(r.User_Id) === Number(uid) &&
            Number(r.LeaveType_Id) === Number(typeId) &&
            (r.Status || "Pending") !== "Rejected" &&
            r.Status !== "Cancelled" &&
            (ignoreId === undefined || Number(r.Id) !== Number(ignoreId))
        )
        .reduce((sum, r) => sum + (Number(r.NoOfDays) || 0), 0),
    [resolvedRecords]
  );

  const permCount = useCallback(
    (uid: number, dateStr: string, ignoreId?: number | string): number => {
      const monthKey = (dateStr || today).slice(0, 7);
      return resolvedRecords.filter(
        (r) =>
          getRecordKind(r) === "Permission" &&
          Number(r.User_Id) === Number(uid) &&
          dateForInput(r.FromDate).startsWith(monthKey) &&
          (r.Status || "Pending") !== "Rejected" &&
          r.Status !== "Cancelled" &&
          (ignoreId === undefined || Number(r.Id) !== Number(ignoreId))
      ).length;
    },
    [resolvedRecords, today]
  );

  // ── Admin Stats & Filtered Rows ───────────────────────────────────────────

  const adminRows = useMemo(() => {
    const { employeeId, fromDate, toDate, kind, status } = appliedFilters;
    const term = searchTerm.trim().toLowerCase();
    return resolvedRecords.filter((r) => {
      const recKind = getRecordKind(r);
      if (employeeId > 0 && Number(r.User_Id) !== employeeId) return false;
      if (!overlapsDateRange(r, fromDate, toDate)) return false;
      if (kind !== "All" && recKind !== kind) return false;
      if (status !== "All" && (r.Status || "Pending") !== status) return false;
      if (term) {
        const hay = [
          r.UserName,
          recKind,
          r.LeaveType,
          r.Status,
          r.Reason,
          r.Department,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [resolvedRecords, appliedFilters, searchTerm]);

  // ── Employee Stats, Notifications & Filtered Rows ─────────────────────────

  const myRecords = useMemo(
    () => resolvedRecords.filter((r) => Number(r.User_Id) === userId),
    [resolvedRecords, userId]
  );

  const summaryCards = useMemo(() => {
    const records = isAdmin ? resolvedRecords : myRecords;
    const leaveCount = records.filter((r) => getRecordKind(r) === "Leave").length;
    const leaveCard = { label: "Leave", value: leaveCount };
    return isAdmin
      ? [{ label: "Approved", value: records.filter((r) => r.Status === "Approved").length }, leaveCard]
      : [leaveCard, { label: "Permission", value: records.length - leaveCount }];
  }, [isAdmin, resolvedRecords, myRecords]);

  const inChargeOtherRecords = useMemo(
    () =>
      resolvedRecords.filter(
        (r) => Number(r.InCharge) === userId && Number(r.User_Id) !== userId
      ),
    [resolvedRecords, userId]
  );

  const employeeRows = useMemo(() => {
    const { fromDate, toDate, kind, status } = appliedFilters;
    return [...myRecords, ...inChargeOtherRecords].filter((r) => {
      const recKind = getRecordKind(r);
      if (kind !== "All" && recKind !== kind) return false;
      if (status !== "All" && (r.Status || "Pending") !== status) return false;
      return overlapsDateRange(r, fromDate, toDate);
    });
  }, [myRecords, inChargeOtherRecords, appliedFilters]);

  const myDept = useMemo(() => {
    const emp = allEmployees.find((e) => Number(e.value) === userId);
    if (emp?.dept) return emp.dept;
    const latestWithDept = myRecords.find((r) => r.Department);
    return latestWithDept?.Department || "";
  }, [allEmployees, userId, myRecords]);

  // ── Filter Drawer Handlers (snapshot / cancel / apply) ────────────────────

  const openDrawer = () => {
    setDraftFilters(appliedFilters);
    setDrawerOpen(true);
  };

  const cancelDrawer = () => {
    setDraftFilters(appliedFilters);
    setDrawerOpen(false);
  };

  const applyDrawer = () => {
    if (invalidDateRange) return;
    setAppliedFilters(draftFilters);
    setDrawerOpen(false);
  };

  const resetFiltersAndRefresh = () => {
    const defaults = createInitialFilters();
    setSearchTerm("");
    setDraftFilters(defaults);
    setAppliedFilters(defaults);
    setDrawerOpen(false);
    refresh();
    toast.info("Page filters reset and refreshed");
  };


  // ── Dialog Openers ────────────────────────────────────────────────────────

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingRecord(null);
    setDeleteRecord(null);
    setConfirmState(null);
    setFormError("");
    setFormState(emptyLeaveForm);
  };

  const openForm = (kind: RequestKind, rec?: LeaveRecord | null) => {
    const editing = rec ?? null;
    const admin = mgrMode(editing);
    const k: RequestKind = editing ? getRecordKind(editing) : kind;

    const defaultOwner = admin
      ? staffEmployees[0] ?? allEmployees[0] ?? { value: userId, label: userName }
      : allEmployees.find((e) => Number(e.value) === userId) ?? {
          value: userId,
          label: userName,
        };

    const ownerId = editing ? Number(editing.User_Id) : Number(defaultOwner.value);
    const ownerObj = allEmployees.find((e) => Number(e.value) === ownerId) ?? defaultOwner;

    const matchedLeaveType = editing
      ? leaveTypeOptions.find((t) => Number(t.Id) === Number(editing.LeaveType_Id)) ?? null
      : leaveTypeOptions[0] ?? null;

    const targetDeptName = editing?.Department || ownerObj?.dept || "";
    const matchedDept =
      departments.find(
        (d) =>
          String(d.label).toLowerCase() === targetDeptName.toLowerCase() ||
          String(d.value).toLowerCase() === targetDeptName.toLowerCase()
      ) ??
      (editing?.Department
        ? { value: editing.Department, label: editing.Department }
        : departments[0] ?? null);

    const targetIncId = editing
      ? Number(editing.InCharge)
      : defaultAdminId;
    const matchedInc =
      allEmployees.find((e) => Number(e.value) === targetIncId) ??
      (targetIncId > 0
        ? { value: targetIncId, label: editing?.InChargeName || empName(targetIncId) }
        : null);

    setEditingRecord(editing);
    setDeleteRecord(null);
    setConfirmState(null);
    setFormError("");
    setFormState({
      kind: k,
      employeeApply: {
        EmpId: ownerId,
        Name: ownerObj?.label || `User #${ownerId}`,
      },
      fromDate: editing ? dateForInput(editing.FromDate) : today,
      toDate: editing ? dateForInput(editing.ToDate) : today,
      session: editing?.Session && editing.Session !== "Permission" ? editing.Session : "Full",
      noOfDays: editing ? Number(editing.NoOfDays) || 1 : 1,
      fromTime: editing?.FromTime || emptyLeaveForm.fromTime,
      toTime: editing?.ToTime || "10:30",
      leaveType: matchedLeaveType,
      selectedDepartment: matchedDept,
      selectedInCharge: matchedInc
        ? { value: Number(matchedInc.value), label: matchedInc.label }
        : null,
      reason: editing?.Reason || "",
      status: editing ? editing.Status || "Pending" : admin ? "Approved" : "Pending",
      approverReason: editing?.Approver_Reason || "",
    });
    setDialogMode("form");
    setDialogOpen(true);
  };

  const openConfirm = (rec: LeaveRecord, status: "Approved" | "Rejected") => {
    setEditingRecord(null);
    setDeleteRecord(null);
    setFormError("");
    setConfirmState({
      id: Number(rec.Id),
      status,
      record: rec,
      comment: "",
    });
    setDialogMode("confirm");
    setDialogOpen(true);
  };

  const openDelete = (rec: LeaveRecord) => {
    setEditingRecord(null);
    setConfirmState(null);
    setFormError("");
    setDeleteRecord(rec);
    setDialogMode("delete");
    setDialogOpen(true);
  };

  // ── Submit Handlers (exact HTML validation & logic) ───────────────────────

  const handleSaveForm = async () => {
    if (!(userId > 0) || isSubmitting) return;
    const admin = mgrMode(editingRecord);
    const k = formState.kind;
    const uid = Number(formState.employeeApply.EmpId);
    const from = formState.fromDate;
    const reason = formState.reason.trim();

    if (!(uid > 0)) {
      setFormError("Choose an employee.");
      return;
    }
    if (!from) {
      setFormError("Choose a date.");
      return;
    }
    if (!reason) {
      setFormError("Reason is required.");
      return;
    }

    if (!admin && !editingRecord && !defaultAdmin) {
      setFormError("No admin is available to assign as In-Charge.");
      return;
    }

    const baseBody: Record<string, unknown> = {
      Kind: k,
      User_Id: uid,
      FromDate: from,
      Department: formState.selectedDepartment?.label || "",
      Reason: reason,
      Created_By: admin ? userId : userId,
    };
    const selectedInChargeId = Number(formState.selectedInCharge?.value);
    if (!editingRecord) {
      const inChargeId = admin ? selectedInChargeId || defaultAdminId : defaultAdminId;
      baseBody.InCharge = inChargeId > 0 ? inChargeId : null;
    }

    if (k === "Leave") {
      const to = formState.toDate;
      if (!to || to < from) {
        setFormError("To date must be on or after From date.");
        return;
      }
      const lt = formState.leaveType;
      if (!lt || !lt.Id) {
        setFormError("Choose a leave type.");
        return;
      }
      const days = Number(formState.noOfDays);
      if (!(days > 0)) {
        setFormError("Choose a valid date range.");
        return;
      }
      const total = getLeaveTypeTotal(lt);
      const left = total - usedDays(uid, Number(lt.Id), editingRecord?.Id);
      if (days > left) {
        setFormError(`Only ${Math.max(0, left)} day(s) left in ${lt.LeaveType}.`);
        return;
      }
      Object.assign(baseBody, {
        ToDate: to,
        Session: formState.session || "Full",
        NoOfDays: days,
        LeaveType_Id: Number(lt.Id),
      });
    } else {
      const ft = formState.fromTime;
      const tt = formState.toTime;
      const mins = minutesBetween(ft, tt);
      if (mins <= 0) {
        setFormError("To time must be after From time.");
        return;
      }
      if (mins > PERM_MAX_MINUTES) {
        setFormError(
          "A permission can be at most 2 hours. Apply for leave instead."
        );
        return;
      }
      if (permCount(uid, from, editingRecord?.Id) >= PERM_MAX_PER_MONTH) {
        setFormError(
          `Monthly limit of ${PERM_MAX_PER_MONTH} permissions reached.`
        );
        return;
      }
      Object.assign(baseBody, {
        ToDate: from,
        FromTime: ft,
        ToTime: tt,
        Minutes: mins,
        Session: "Permission",
        NoOfDays: 0,
        LeaveType_Id: null,
      });
    }

    if (admin) {
      const newStatus = formState.status || "Pending";
      const prevStatus = editingRecord?.Status;
      Object.assign(baseBody, {
        Status: newStatus,
        Approver_Reason: formState.approverReason,
        Approved_By:
          newStatus === "Pending"
            ? null
            : newStatus === prevStatus
              ? editingRecord?.Approved_By ?? null
              : userId,
      });
      if (newStatus !== "Pending" && newStatus !== prevStatus) {
        baseBody.Seen = false;
      }
      const prevInc = editingRecord
        ? Number(editingRecord.InCharge) || null
        : defaultAdminId;
      if (selectedInChargeId > 0 && selectedInChargeId !== prevInc) {
        baseBody.InCharge = selectedInChargeId;
        baseBody.InChargeNew = selectedInChargeId;
        baseBody.InChargePrev = prevInc;
        baseBody.IncSeen = false;
      }
      if (editingRecord) {
        const changes: string[] = [];
        if (baseBody.FromDate !== dateForInput(editingRecord.FromDate)) {
          changes.push("from date");
        }
        if (baseBody.ToDate !== dateForInput(editingRecord.ToDate)) {
          changes.push("to date");
        }
        if (
          k === "Leave" &&
          baseBody.Session !== (editingRecord.Session || "Full")
        ) {
          changes.push("session");
        }
        if (
          k === "Leave" &&
          Number(baseBody.LeaveType_Id) !== Number(editingRecord.LeaveType_Id)
        ) {
          changes.push("leave type");
        }
        if (k === "Permission" && baseBody.FromTime !== (editingRecord.FromTime || "")) {
          changes.push("from time");
        }
        if (k === "Permission" && baseBody.ToTime !== (editingRecord.ToTime || "")) {
          changes.push("to time");
        }
        if (baseBody.Department !== (editingRecord.Department || "")) {
          changes.push("department");
        }
        if (baseBody.Reason !== (editingRecord.Reason || "")) {
          changes.push("reason");
        }
        if (changes.length > 0) {
          baseBody.EditSeen = false;
          baseBody.EditNote = changes.join(", ");
        }
      }
    } else if (!editingRecord) {
      Object.assign(baseBody, {
        Status: "Pending",
        Approver_Reason: "",
        Approved_By: null,
        Seen: true,
      });
    }

    const verifyReassignment = isAdmin && editingRecord && baseBody.InChargeNew !== undefined;
    setIsSubmitting(true);
    try {
      const ok = editingRecord
        ? await updateLeave(
            { ...(baseBody as Record<string, unknown>), Id: Number(editingRecord.Id) },
            loadingOn,
            loadingOff,
            verifyReassignment ? { silent: true } : { successMessage: "Updated successfully" }
          )
        : await createLeave(
            baseBody as Parameters<typeof createLeave>[0],
            loadingOn,
            loadingOff,
            {
              successMessage: admin
                ? "Request saved"
                : `${k} sent to admin for approval`,
            }
          );

      if (verifyReassignment) {
        if (!ok) {
          setFormError("Could not save the In-Charge change.");
          return;
        }
        const savedRecords = await getLeaveList({}).catch(() => null);
        if (!savedRecords) {
          setFormError("Could not verify the saved In-Charge. Refresh the list to check the assignment.");
          return;
        }
        setAllRecords(savedRecords);
        const savedRecord = savedRecords.find((record) => Number(record.Id) === Number(editingRecord.Id));
        if (!savedRecord || Number(savedRecord.InCharge) !== selectedInChargeId) {
          setFormError("The backend did not return the selected In-Charge for this request.");
          return;
        }
        toast.success("In-Charge updated successfully");
        closeDialog();
      } else if (ok) {
        closeDialog();
        refresh();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDecision = async () => {
    if (!confirmState || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const ok = await updateLeave(
        {
          Id: confirmState.id,
          Status: confirmState.status,
          Approver_Reason: confirmState.comment,
          Approved_By: userId,
          Seen: false,
        },
        loadingOn,
        loadingOff,
        { successMessage: `Request ${confirmState.status.toLowerCase()}` }
      );
      if (ok) {
        closeDialog();
        refresh();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteRecord = async () => {
    if (!deleteRecord || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const id = Number(deleteRecord.Id);
      const isManager = mgrMode(deleteRecord);
      const ok = isManager
        ? await deleteLeaveRecord(id, loadingOn, loadingOff, { successMessage: "Done" })
        : await updateLeave(
            { Id: id, Status: "Cancelled" },
            loadingOn,
            loadingOff,
            { successMessage: "Request cancelled" }
          );
      if (ok) {
        if (isManager) {
          addDeletedLeaveNote({
            Id: Number(deleteRecord.Id),
            User_Id: Number(deleteRecord.User_Id),
            Kind: getRecordKind(deleteRecord),
            FromDate: dateForInput(deleteRecord.FromDate),
          });
        } else {
          setAllRecords((records) => records.map((record) =>
            Number(record.Id) === id ? { ...record, Status: "Cancelled" } : record
          ));
        }
        closeDialog();
        refresh();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDialogSubmit = () => {
    if (dialogMode === "confirm") {
      void handleConfirmDecision();
    } else if (dialogMode === "delete") {
      void handleDeleteRecord();
    } else {
      void handleSaveForm();
    }
  };

  // ── Mark Notification As Read Handlers ────────────────────────────────────

  const handleMarkNotice = async (
    id: number,
    patch: { Seen?: boolean; IncSeen?: boolean; EditSeen?: boolean }
  ) => {
    await markLeaveNoticeSeen(id, patch);
    setAllRecords((prev) =>
      prev.map((r) => (Number(r.Id) === id ? { ...r, ...patch } : r))
    );
  };

  const handleDismissDeletedNote = (id: number) => {
    dismissDeletedLeaveNote(id);
    setDeletedNotes((prev) => prev.filter((d) => Number(d.Id) !== id));
  };

  const isLoading = isLoadingList || isLoadingDropdowns;

  const permUsedForForm = useMemo(() => {
    const uid = Number(formState.employeeApply.EmpId) || userId;
    return permCount(uid, formState.fromDate || today, editingRecord?.Id);
  }, [formState.employeeApply.EmpId, formState.fromDate, editingRecord?.Id, permCount, userId, today]);

  const dialogEmployees = useMemo(() => {
    const admin = mgrMode(editingRecord);
    if (editingRecord) {
      return [
        {
          value: Number(editingRecord.User_Id),
          label: editingRecord.UserName || empName(editingRecord.User_Id),
        },
      ];
    }
    if (admin) return staffEmployees;
    const self = allEmployees.find((e) => Number(e.value) === userId);
    return self ? [self] : [{ value: userId, label: userName || `User #${userId}` }];
  }, [editingRecord, mgrMode, staffEmployees, allEmployees, userId, userName, empName]);

  const dialogInChargeOptions = useMemo(() => {
    const selected = formState.selectedInCharge;
    if (mgrMode(editingRecord)) {
      return selected && !allEmployees.some((employee) => employee.value === selected.value)
        ? [...allEmployees, selected]
        : allEmployees;
    }
    if (editingRecord) return selected ? [selected] : [];
    return defaultAdmin ? [defaultAdmin] : [];
  }, [editingRecord, formState.selectedInCharge, mgrMode, allEmployees, defaultAdmin]);

  // ── Shared Table Cell Styles ──────────────────────────────────────────────

  const thStyle: React.CSSProperties = {
    padding: "10px 8px",
    textAlign: "left",
    borderBottom: `1px solid ${C.line}`,
    color: C.mute,
    fontWeight: 600,
    background: C.bg,
    whiteSpace: "nowrap",
    fontSize: "0.9rem",
  };

  const tdStyle: React.CSSProperties = {
    padding: "10px 8px",
    textAlign: "left",
    borderBottom: `1px solid ${C.line}`,
    verticalAlign: "middle",
    fontSize: "0.92rem",
    color: C.ink,
  };

  // ── Render Filter Drawer (shared by Admin & Employee screens) ─────────────

  const renderFilterActions = () => (
    <>
      <FilterButton onClick={openDrawer} />
      <Tooltip title="Reset Filters & Refresh">
        <span>
          <IconButton
            aria-label="Reset Filters & Refresh"
            onClick={resetFiltersAndRefresh}
            disabled={isLoading}
            sx={{
              color: "#000",
              backgroundColor: "#fff",
              border: "1.5px solid #000",
              width: 36,
              height: 36,
              p: 0,
              boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
              "&:hover": { backgroundColor: "#f5f5f5" },
            }}
          >
            <Refresh sx={{ fontSize: 20 }} />
          </IconButton>
        </span>
      </Tooltip>
    </>
  );

  const renderFilterDrawer = () => (
    <FilterSideSlider
      open={drawerOpen}
      onClose={cancelDrawer}
      onSubmit={applyDrawer}
      submitDisabled={invalidDateRange}
    >
      <Box sx={{ display: "grid", gap: 2, pt: 1 }}>
        {/* Employee Filter (Admin Only) */}
        {isAdmin && (
          <Box sx={{ position: "relative" }}>
            <label
              htmlFor="leaveFilterEmp"
              style={{
                position: "absolute",
                top: "-9px",
                left: "12px",
                padding: "0 5px",
                background: C.card,
                color: C.mute,
                fontSize: "0.78rem",
                zIndex: 1,
              }}
            >
              Employee
            </label>
            <select
              id="leaveFilterEmp"
              value={draftFilters.employeeId}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  employeeId: Number(e.target.value),
                }))
              }
              style={drawerFieldStyle}
            >
              <option value={0}>ALL</option>
              {allEmployees.map((emp) => (
                <option key={emp.value} value={emp.value}>
                  {emp.label}
                </option>
              ))}
            </select>
          </Box>
        )}

        {/* From Date */}
        <Box sx={{ position: "relative" }}>
          <label
            htmlFor="leaveFilterFrom"
            style={{
              position: "absolute",
              top: "-9px",
              left: "12px",
              padding: "0 5px",
              background: C.card,
              color: C.mute,
              fontSize: "0.78rem",
              zIndex: 1,
            }}
          >
            From date
          </label>
          <input
            id="leaveFilterFrom"
            type="date"
            value={draftFilters.fromDate}
            onChange={(e) =>
              setDraftFilters((prev) => ({ ...prev, fromDate: e.target.value }))
            }
            style={drawerFieldStyle}
          />
        </Box>

        {/* To Date */}
        <Box sx={{ position: "relative" }}>
          <label
            htmlFor="leaveFilterTo"
            style={{
              position: "absolute",
              top: "-9px",
              left: "12px",
              padding: "0 5px",
              background: C.card,
              color: C.mute,
              fontSize: "0.78rem",
              zIndex: 1,
            }}
          >
            To date
          </label>
          <input
            id="leaveFilterTo"
            type="date"
            value={draftFilters.toDate}
            onChange={(e) =>
              setDraftFilters((prev) => ({ ...prev, toDate: e.target.value }))
            }
            style={drawerFieldStyle}
          />
        </Box>

        {invalidDateRange && <Alert severity="error">To date must be on or after From date.</Alert>}

        {/* Request Type */}
        <Box sx={{ position: "relative" }}>
          <label
            htmlFor="leaveFilterKind"
            style={{
              position: "absolute",
              top: "-9px",
              left: "12px",
              padding: "0 5px",
              background: C.card,
              color: C.mute,
              fontSize: "0.78rem",
              zIndex: 1,
            }}
          >
            Request type
          </label>
          <select
            id="leaveFilterKind"
            value={draftFilters.kind}
            onChange={(e) =>
              setDraftFilters((prev) => ({
                ...prev,
                kind: e.target.value as "All" | RequestKind,
              }))
            }
            style={drawerFieldStyle}
          >
            <option value="All">All</option>
            <option value="Leave">Leave</option>
            <option value="Permission">Permission</option>
          </select>
        </Box>

        {/* Status */}
        <Box sx={{ position: "relative" }}>
          <label
            htmlFor="leaveFilterStatus"
            style={{
              position: "absolute",
              top: "-9px",
              left: "12px",
              padding: "0 5px",
              background: C.card,
              color: C.mute,
              fontSize: "0.78rem",
              zIndex: 1,
            }}
          >
            Status
          </label>
          <select
            id="leaveFilterStatus"
            value={draftFilters.status}
            onChange={(e) =>
              setDraftFilters((prev) => ({
                ...prev,
                status: e.target.value as "All" | RequestStatus,
              }))
            }
            style={drawerFieldStyle}
          >
            <option value="All">All</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </Box>
      </Box>
    </FilterSideSlider>
  );

  // ── Render Kind & Status Badges ───────────────────────────────────────────

  const renderKindBadge = (kind: RequestKind) => (
    <span
      style={{
        padding: "2px 8px",
        borderRadius: "6px",
        fontSize: "0.8rem",
        fontWeight: 600,
        background: kind === "Permission" ? C.permBg : C.warnBg,
        color: kind === "Permission" ? C.perm : C.warn,
        display: "inline-block",
      }}
    >
      {kind}
    </span>
  );

  const renderStatusChip = (record: LeaveRecord) => {
    const normalized = record.Status || "Pending";
    const { bg, color } = statusColors(normalized);
    const pending = normalized === "Pending";
    const decided = normalized === "Approved" || normalized === "Rejected";
    const name = pending ? record.InChargeName : record.ApproverName;
    const label = pending ? "In-Charge" : `${normalized} by`;
    return (
      <>
        <span
          style={{
            display: "inline-block",
            minWidth: "80px",
            textAlign: "center",
            padding: "2px 8px",
            borderRadius: "14px",
            fontSize: "0.82rem",
            fontWeight: 600,
            background: bg,
            color,
          }}
        >
          {normalized}
        </span>
        {(pending || decided) && name && name !== "--" && (
          <small
            style={
              normalized === "Approved"
                ? {
                    display: "block",
                    width: "fit-content",
                    marginTop: 4,
                    padding: "2px 8px",
                    borderRadius: "14px",
                    fontSize: "0.82rem",
                    background: C.warnBg,
                    color: "#805521",
                    fontWeight: 700,
                  }
                : { display: "block", marginTop: 4, color: C.mute }
            }
          >
            {label}: {name}
          </small>
        )}
      </>
    );
  };

  // ── Render Employee Progress Tracker ──────────────────────────────────────

  const renderProgressTracker = (r: LeaveRecord, own: boolean) => {
    const pending = (r.Status || "Pending") === "Pending";
    const approved = r.Status === "Approved";
    const rejected = r.Status === "Rejected";
    const inChargeChanged =
      (own || Number(r.InCharge) === userId) &&
      r.InChargeNew != null &&
      Number(r.InChargeNew) === Number(r.InCharge);
    const unreadInChargeChange = inChargeChanged && r.IncSeen === false;

    const dot = (color: string): React.CSSProperties => ({
      width: "10px",
      height: "10px",
      borderRadius: "50%",
      background: color,
      display: "inline-block",
      flexShrink: 0,
    });

    const stepStyle: React.CSSProperties = {
      display: "inline-flex",
      alignItems: "center",
      gap: "4px",
    };

    return (
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          gap: "6px",
          alignItems: "center",
          fontSize: "0.78rem",
          color: C.mute,
        }}
      >
        <span style={stepStyle}>
          <i style={dot(C.ok)} />
          <b style={{ fontWeight: 600 }}>Sent</b>
        </span>
        <span style={stepStyle}>
          <i style={dot(pending || unreadInChargeChange ? C.warn : C.ok)} />
          <b style={{ fontWeight: 600 }}>
            {inChargeChanged ? "In-Charge changed to " : "In-Charge: "}
            {r.InChargeName}
          </b>
        </span>
        <span style={stepStyle}>
          <i
            style={dot(
              pending ? C.line : approved ? C.ok : rejected ? C.bad : C.line
            )}
          />
          <b style={{ fontWeight: 600 }}>{pending ? "Decision" : r.Status}</b>
        </span>
        {own && r.EditSeen === false && (
          <span style={stepStyle}>
            <i style={dot(C.warn)} />
            <b style={{ fontWeight: 600 }}>Edited by Admin</b>
          </span>
        )}
      </Box>
    );
  };

  // ── Render Notifications Banner (Employee Screen) ─────────────────────────

  const renderEmployeeNotifications = () => {
    const unreadDecisions = myRecords.filter(
      (r) => (r.Status === "Approved" || r.Status === "Rejected") && r.Seen === false
    );
    const unreadIncChanges = myRecords.filter((r) => r.IncSeen === false);
    const unreadEdits = myRecords.filter((r) => r.EditSeen === false);

    if (
      unreadDecisions.length === 0 &&
      unreadIncChanges.length === 0 &&
      unreadEdits.length === 0 &&
      deletedNotes.length === 0
    ) {
      return null;
    }

    const noteStyle = (tone: "Approved" | "Rejected" | "Pending"): React.CSSProperties => {
      const { bg, color } = statusColors(tone);
      return {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "10px",
        padding: "10px 14px",
        borderRadius: "10px",
        fontSize: "0.92rem",
        background: bg,
        color,
      };
    };

    const noteBtnStyle: React.CSSProperties = {
      height: "28px",
      padding: "0 10px",
      fontSize: "0.8rem",
      fontWeight: 600,
      background: "transparent",
      color: "inherit",
      border: "1px solid currentColor",
      borderRadius: "8px",
      cursor: "pointer",
      whiteSpace: "nowrap",
    };

    return (
      <Box
        aria-live="polite"
        sx={{ display: "grid", gap: "8px", mb: "18px" }}
      >
        {unreadDecisions.map((r) => {
          const k = getRecordKind(r);
          const tone = r.Status === "Approved" ? "Approved" : "Rejected";
          return (
            <div key={`seen-${r.Id}`} style={noteStyle(tone)}>
              <span>
                <b>
                  {k} on {fmtDate(r.FromDate)} was {r.Status.toLowerCase()}.
                </b>
                {r.Approver_Reason ? ` Admin: ${r.Approver_Reason}` : ""}
              </span>
              <button
                type="button"
                style={noteBtnStyle}
                onClick={() => void handleMarkNotice(Number(r.Id), { Seen: true })}
              >
                Mark as read
              </button>
            </div>
          );
        })}

        {unreadIncChanges.map((r) => (
          <div key={`inc-${r.Id}`} style={noteStyle("Pending")}>
            <span>
              <b>
                In-Charge for your {getRecordKind(r)} on {fmtDate(r.FromDate)}{" "}
                was changed to {empName(r.InChargeNew)}.
              </b>
            </span>
            <button
              type="button"
              style={noteBtnStyle}
              onClick={() =>
                void handleMarkNotice(Number(r.Id), { IncSeen: true })
              }
            >
              Mark as read
            </button>
          </div>
        ))}

        {unreadEdits.map((r) => (
          <div key={`edit-${r.Id}`} style={noteStyle("Pending")}>
            <span>
              <b>
                Admin edited your {getRecordKind(r)} on {fmtDate(r.FromDate)}.
              </b>{" "}
              Changed: {r.EditNote}
            </span>
            <button
              type="button"
              style={noteBtnStyle}
              onClick={() =>
                void handleMarkNotice(Number(r.Id), { EditSeen: true })
              }
            >
              Mark as read
            </button>
          </div>
        ))}

        {deletedNotes.map((d) => (
          <div key={`del-${d.Id}`} style={noteStyle("Rejected")}>
            <span>
              <b>
                Admin deleted your {d.Kind} request on {fmtDate(d.FromDate)}.
              </b>
            </span>
            <button
              type="button"
              style={noteBtnStyle}
              onClick={() => handleDismissDeletedNote(d.Id)}
            >
              Mark as read
            </button>
          </div>
        ))}
      </Box>
    );
  };

  // ── Main Render ───────────────────────────────────────────────────────────

  const renderSummaryCards = () =>
    summaryCards.map((stat) => (
      <Box
        key={stat.label}
        sx={{
          bgcolor: C.card,
          border: `1px solid ${C.line}`,
          borderRadius: "10px",
          p: "12px 14px",
        }}
      >
        <small style={{ color: C.mute, display: "block" }}>
          {stat.label}
        </small>
        <b
          style={{
            display: "block",
            fontSize: "1.6rem",
            lineHeight: 1.15,
            marginTop: "2px",
          }}
        >
          {stat.value}
        </b>
      </Box>
    ));

  return (
    <Box
      sx={{
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: "15px",
        lineHeight: 1.5,
        color: C.ink,
        bgcolor: C.bg,
        minHeight: "calc(100vh - 100px)",
        p: { xs: "14px", sm: "20px 24px" },
        borderRadius: "10px",
      }}
    >
      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2, fontSize: "15px" }}
          onClose={() => setError(null)}
        >
          {error}
        </Alert>
      )}

      {renderFilterDrawer()}

      {/* ═══════════════════════ ADMIN SCREEN ═══════════════════════ */}
      {isAdmin ? (
        <Box>
          {/* Stats */}
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "12px",
              mb: "18px",
            }}
          >
            {renderSummaryCards()}
          </Box>

          {/* Records Card */}
          <Box
            sx={{
              bgcolor: C.card,
              border: `1px solid ${C.line}`,
              borderRadius: "10px",
              overflow: "hidden",
            }}
          >
            <Box
              sx={{
                px: "16px",
                py: "12px",
                bgcolor: C.brand,
                color: "#ffffff",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <Typography
                component="h2"
                sx={{ m: 0, fontSize: "1.3rem", fontWeight: 700, color: "#fff" }}
              >
                All employee records
              </Typography>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search employee, type, reason..."
                  aria-label="Search"
                  style={{
                    fontFamily: "inherit",
                    fontSize: "0.92rem",
                    padding: "6px 10px",
                    border: "none",
                    borderRadius: "8px",
                    background: C.card,
                    color: C.ink,
                    height: "34px",
                    width: "260px",
                    maxWidth: "100%",
                  }}
                />
                {renderFilterActions()}
                <button
                  type="button"
                  onClick={() => openForm("Leave")}
                  disabled={isLoading || !(userId > 0)}
                  style={{
                    fontFamily: "inherit",
                    fontWeight: 600,
                    cursor: isLoading ? "not-allowed" : "pointer",
                    border: "none",
                    borderRadius: "8px",
                    height: "40px",
                    padding: "0 20px",
                    background: "rgba(255,255,255,0.25)",
                    color: "#ffffff",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
                  }}
                >
                  + Apply
                </button>
              </Box>
            </Box>

            <Box sx={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "0.92rem",
                }}
              >
                <thead>
                  <tr>
                    <th style={thStyle}>#</th>
                    <th style={thStyle}>Employee</th>
                    <th style={thStyle}>Type</th>
                    <th style={thStyle}>Leave type</th>
                    <th style={thStyle}>From</th>
                    <th style={thStyle}>To</th>
                    <th style={thStyle}>Days / Time</th>
                    <th style={thStyle}>Department</th>
                    <th style={thStyle}>In-Charge</th>
                    <th style={thStyle}>Reason</th>
                    <th style={thStyle}>Admin comment</th>
                    <th style={thStyle}>Status</th>
                    <th style={thStyle}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {adminRows.map((r, i) => {
                    const kind = getRecordKind(r);
                    const pending = (r.Status || "Pending") === "Pending";
                    return (
                      <tr key={r.Id}>
                        <td style={tdStyle}>{i + 1}</td>
                        <td style={tdStyle}>{r.UserName}</td>
                        <td style={tdStyle}>{renderKindBadge(kind)}</td>
                        <td style={tdStyle}>
                          {kind === "Leave" ? r.LeaveType : "Short Time Permission"}
                        </td>
                        <td style={tdStyle}>{fmtDate(r.FromDate)}</td>
                        <td style={tdStyle}>{fmtDate(r.ToDate)}</td>
                        <td style={tdStyle}>{spanText(r)}</td>
                        <td style={tdStyle}>{r.Department || "--"}</td>
                        <td style={tdStyle}>{r.InChargeName || "--"}</td>
                        <td style={tdStyle}>{r.Reason || "--"}</td>
                        <td style={tdStyle}>{r.Approver_Reason || "--"}</td>
                        <td style={tdStyle}>{renderStatusChip(r)}</td>
                        <td style={tdStyle}>
                          <Box sx={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                            {pending && (
                              <>
                                <button
                                  type="button"
                                  style={miniBtnStyle("ok")}
                                  onClick={() => openConfirm(r, "Approved")}
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  style={miniBtnStyle("red")}
                                  onClick={() => openConfirm(r, "Rejected")}
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {r.Status !== "Cancelled" && (
                              <button
                                type="button"
                                style={miniBtnStyle("blue")}
                                onClick={() => openForm(kind, r)}
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              style={miniBtnStyle("out")}
                              onClick={() => openDelete(r)}
                            >
                              Delete
                            </button>
                          </Box>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Box>

            {adminRows.length === 0 && (
              <Box sx={{ p: "28px", textAlign: "center", color: C.mute }}>
                {isLoading
                  ? "Loading requests..."
                  : "No requests found for these filters."}
              </Box>
            )}
          </Box>
        </Box>
      ) : (
        /* ═══════════════════════ EMPLOYEE SCREEN ═══════════════════════ */
        <Box>
          {/* Greeting Header */}
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "10px",
              mb: "16px",
            }}
          >
            <Box>
              <Typography
                component="h2"
                sx={{ m: 0, fontSize: "1.3rem", fontWeight: 700, color: C.ink }}
              >
                Hello, {userName || `User #${userId}`}
              </Typography>
              <Typography sx={{ m: 0, color: C.mute, fontSize: "0.95rem" }}>
                {myDept ? `${myDept} · ` : ""}your requests go directly to Admin
                for approval
              </Typography>
            </Box>
            <Box sx={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => openForm("Leave")}
                disabled={isLoading || !(userId > 0)}
                style={{
                  fontFamily: "inherit",
                  fontWeight: 600,
                  cursor: isLoading ? "not-allowed" : "pointer",
                  border: "none",
                  borderRadius: "8px",
                  height: "40px",
                  padding: "0 20px",
                  background: C.brand,
                  color: "#ffffff",
                }}
              >
                Apply
              </button>
            </Box>
          </Box>

          {/* Employee Notifications */}
          {renderEmployeeNotifications()}

          {/* Stats */}
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "12px",
              mb: "18px",
            }}
          >
            {renderSummaryCards()}
          </Box>

          {/* My Requests Card */}
          <Box
            sx={{
              bgcolor: C.card,
              border: `1px solid ${C.line}`,
              borderRadius: "10px",
              overflow: "hidden",
            }}
          >
            <Box
              sx={{
                px: "16px",
                py: "12px",
                bgcolor: C.brand,
                color: "#ffffff",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <Typography
                component="h2"
                sx={{ m: 0, fontSize: "1.3rem", fontWeight: 700, color: "#fff" }}
              >
                My requests
              </Typography>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                {renderFilterActions()}
              </Box>
            </Box>

            <Box sx={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "0.92rem",
                }}
              >
                <thead>
                  <tr>
                    <th style={thStyle}>#</th>
                    <th style={thStyle}>Employee</th>
                    <th style={thStyle}>Type</th>
                    <th style={thStyle}>Leave type</th>
                    <th style={thStyle}>From</th>
                    <th style={thStyle}>To</th>
                    <th style={thStyle}>Days / Time</th>
                    <th style={thStyle}>Reason</th>
                    <th style={thStyle}>Admin comment</th>
                    <th style={thStyle}>Progress</th>
                    <th style={thStyle}>Status</th>
                    <th style={thStyle}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {employeeRows.map((r, i) => {
                    const kind = getRecordKind(r);
                    const pending = (r.Status || "Pending") === "Pending";
                    const own = Number(r.User_Id) === userId;
                    return (
                      <tr key={r.Id}>
                        <td style={tdStyle}>{i + 1}</td>
                        <td style={tdStyle}>{r.UserName}</td>
                        <td style={tdStyle}>{renderKindBadge(kind)}</td>
                        <td style={tdStyle}>
                          {kind === "Leave" ? r.LeaveType : "Short Time Permission"}
                        </td>
                        <td style={tdStyle}>{fmtDate(r.FromDate)}</td>
                        <td style={tdStyle}>{fmtDate(r.ToDate)}</td>
                        <td style={tdStyle}>{spanText(r)}</td>
                        <td style={tdStyle}>{r.Reason || "--"}</td>
                        <td style={tdStyle}>{r.Approver_Reason || "--"}</td>
                        <td style={tdStyle}>
                          {renderProgressTracker(r, own)}
                          {!own && Number(r.InCharge) === userId && (
                            <small
                              style={{
                                display: "inline-block",
                                marginTop: "4px",
                                padding: "2px 8px",
                                borderRadius: "999px",
                                background: C.warnBg,
                                color: C.warn,
                                fontWeight: 700,
                              }}
                            >
                              You are In-Charge
                            </small>
                          )}
                        </td>
                        <td style={tdStyle}>{renderStatusChip(r)}</td>
                        <td style={tdStyle}>
                          <Box sx={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                            {own ? (
                              pending && (
                                <>
                                  <button
                                    type="button"
                                    style={miniBtnStyle("blue")}
                                    onClick={() => openForm(kind, r)}
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    style={miniBtnStyle("out")}
                                    onClick={() => openDelete(r)}
                                  >
                                    Cancel request
                                  </button>
                                </>
                              )
                            ) : r.Status !== "Cancelled" && (
                              <>
                                {pending && (
                                  <>
                                    <button
                                      type="button"
                                      style={miniBtnStyle("ok")}
                                      onClick={() => openConfirm(r, "Approved")}
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      style={miniBtnStyle("red")}
                                      onClick={() => openConfirm(r, "Rejected")}
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  style={miniBtnStyle("blue")}
                                  onClick={() => openForm(kind, r)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  style={miniBtnStyle("out")}
                                  onClick={() => openDelete(r)}
                                >
                                  Delete
                                </button>
                              </>
                            )}
                          </Box>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Box>

            {employeeRows.length === 0 && (
              <Box sx={{ p: "28px", textAlign: "center", color: C.mute }}>
                {isLoading
                  ? "Loading requests..."
                  : "You have no requests for these filters. Use Apply to create one."}
              </Box>
            )}
          </Box>
        </Box>
      )}

      {/* ═══════════════════════ SHARED DIALOG ═══════════════════════ */}
      <LeaveDialog
        open={dialogOpen}
        onClose={closeDialog}
        onSubmit={handleDialogSubmit}
        mode={dialogMode}
        isMgrMode={
          dialogMode === "delete"
            ? mgrMode(deleteRecord)
            : dialogMode === "confirm"
              ? mgrMode(confirmState?.record)
              : mgrMode(editingRecord)
        }
        isEditMode={Boolean(editingRecord)}
        formState={
          !isAdmin && !editingRecord
            ? { ...formState, selectedInCharge: defaultAdmin }
            : formState
        }
        setFormState={setFormState}
        formError={formError}
        onClearError={() => setFormError("")}
        employees={dialogEmployees}
        leaveTypeOptions={leaveTypeOptions}
        departments={departments}
        users={dialogInChargeOptions}
        permUsedThisMonth={permUsedForForm}
        selectedId={deleteRecord ? Number(deleteRecord.Id) : null}
        confirmState={confirmState}
        onConfirmCommentChange={(val) =>
          setConfirmState((prev) => (prev ? { ...prev, comment: val } : null))
        }
        isLoading={isSubmitting}
      />
    </Box>
  );
};

const LeaveMaster: React.FC<PageProps> = (props) => {
  const { user } = useAuth();
  const scope = [
    user?.Company_Id,
    user?.Global_User_ID ?? user?.id,
    user?.UserTypeId,
  ].join("/");
  return <LeaveMasterScreen key={scope} {...props} user={user} />;
};

export default LeaveMaster;
