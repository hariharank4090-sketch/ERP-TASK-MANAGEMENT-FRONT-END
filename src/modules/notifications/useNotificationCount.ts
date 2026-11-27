/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "../../auth/authContext";
import { fetchLink } from "../../Components/customFetch";
import { cleanNotificationId, getReadNotificationIds } from "./notificationStorage";
import {
  isUserAdminOrDev,
  isTicketAssignedToUser,
  hasUserAcknowledgedTicket,
  isTicketAuthorizedForCompany,
  getAssignedUserIds,
  getUserCandidateIds,
  isMultiEmployeeTicket,
} from "./ticketNotificationHelpers";

export const useNotificationCount = (): number => {
  const { user } = useAuth();
  const [count, setCount] = useState<number>(0);
  const latestRequest = useRef(0);

  const isCompanyAdmin = useMemo(() => isUserAdminOrDev(user), [user]);

  const localData = typeof localStorage !== "undefined" ? localStorage.getItem("user") : null;
  const parseData = useMemo(() => {
    if (!localData) return null;
    try {
      return JSON.parse(localData);
    } catch {
      try {
        return JSON.parse(atob(localData));
      } catch {
        return null;
      }
    }
  }, [localData]);

  const currentUserId =
    (user as any)?.Global_User_Id ??
    (user as any)?.GlobalUserID ??
    user?.Global_User_ID ??
    parseData?.Global_User_Id ??
    parseData?.GlobalUserID ??
    parseData?.Global_User_ID ??
    user?.id ??
    (user as any)?.Id ??
    parseData?.id ??
    parseData?.Id;

  const companyId =
    (typeof localStorage !== "undefined" && localStorage.getItem("COMPANY_ID")
      ? Number(localStorage.getItem("COMPANY_ID"))
      : undefined) ??
    (user as any)?.companyId ??
    user?.Company_Id ??
    parseData?.companyId ??
    parseData?.Company_Id ??
    undefined;

  const fetchCount = useCallback(async (signal?: AbortSignal) => {
    const requestId = ++latestRequest.current;
    if (!currentUserId) {
      setCount(0);
      return;
    }

    try {
      const resolveNumericParam = (...candidates: unknown[]): string => {
        for (const c of candidates) {
          if (c !== undefined && c !== null && c !== "" && c !== "undefined" && c !== "null") {
            const num = Number(c);
            if (!Number.isNaN(num) && num > 0) return String(num);
          }
        }
        return "1";
      };

      const userParam = resolveNumericParam(
        (user as any)?.Global_User_Id,
        (user as any)?.GlobalUserID,
        user?.Global_User_ID,
        (user as any)?.globalUserId,
        (user as any)?.global_user_id,
        parseData?.Global_User_Id,
        parseData?.GlobalUserID,
        parseData?.Global_User_ID,
        parseData?.globalUserId,
        parseData?.global_user_id,
        localStorage.getItem("GLOBAL_USER_ID"),
        currentUserId,
        user?.id,
        (user as any)?.Id,
        parseData?.id,
        parseData?.Id
      );

      const compParam = resolveNumericParam(
        localStorage.getItem("COMPANY_ID"),
        companyId,
        (user as any)?.companyId,
        user?.Company_Id,
        parseData?.companyId,
        parseData?.Company_Id
      );

      const resolveUserTypeIdParam = (...candidates: unknown[]): string => {
        for (const c of candidates) {
          if (c !== undefined && c !== null && c !== "" && c !== "undefined" && c !== "null") {
            const num = Number(c);
            if (!Number.isNaN(num) && num >= 0) return String(num);
          }
        }
        return "1";
      };

      const userTypeIdParam = resolveUserTypeIdParam(
        localStorage.getItem("USERTYPE_ID"),
        user?.UserTypeId,
        (user as any)?.userTypeId,
        (user as any)?.User_Type_Id,
        parseData?.UserTypeId,
        parseData?.userTypeId,
        parseData?.User_Type_Id
      );

      const queryParams = new URLSearchParams({
        companyId: compParam,
        userId: userParam,
        Userid: userParam,
        User_Id: userParam,
        userTypeId: userTypeIdParam,
        usertypeid: userTypeIdParam,
        ...(isCompanyAdmin ? { isAdmin: "true" } : { User_Id: userParam }),
      });

      let list: any[] = [];
      try {
        const mastersRes = await fetchLink({
          address: `masters/tickets?${queryParams.toString()}`,
          method: "GET",
          autoHeaders: true,
          headers: { Db: compParam },
          others: { signal } as any,
        });
        if (mastersRes) {
          list = Array.isArray(mastersRes.data)
            ? mastersRes.data
            : Array.isArray(mastersRes)
            ? (mastersRes as any[])
            : [];
        }
      } catch {
        try {
          const createTicketRes = await fetchLink({
            address: `createTicket/list?${queryParams.toString()}`,
            method: "GET",
            autoHeaders: true,
            headers: { Db: compParam },
            others: { signal } as any,
          });
          if (createTicketRes) {
            list = Array.isArray(createTicketRes.data)
              ? createTicketRes.data
              : Array.isArray(createTicketRes)
              ? (createTicketRes as any[])
              : [];
          }
        } catch {
          list = [];
        }
      }

      if (signal?.aborted || requestId !== latestRequest.current) return;

      const readIds = getReadNotificationIds(compParam, userParam);
      const localUserId =
        user?.Local_User_ID ??
        (user as any)?.localUserId ??
        parseData?.Local_User_ID ??
        parseData?.localUserId ??
        userParam;

      const ticketToSchIds = new Map<string, Set<string>>();
      const scheduleToEmpIds = new Map<string, Set<string>>();
      let currentEmpId: number | null = null;
      try {
        const [scheduleRes, scheduleEmpRes, empMappingRes] = await Promise.allSettled([
          fetchLink({
            address: "masters/projectSchedule/?page=1&limit=1000",
            method: "GET",
            autoHeaders: true,
            headers: { Db: compParam },
            others: { signal } as any,
          }),
          fetchLink({
            address: "masters/projectScheduleEmp/list",
            method: "GET",
            autoHeaders: true,
            headers: { Db: compParam },
            others: { signal } as any,
          }),
          !isCompanyAdmin && localUserId
            ? fetchLink({
                address: `masters/ticketTasks/getEmpId/${localUserId}`,
                method: "GET",
                autoHeaders: true,
                headers: { Db: compParam },
                others: { signal } as any,
              })
            : Promise.resolve(null),
        ]);

        if (empMappingRes.status === "fulfilled" && empMappingRes.value) {
          const empData = (empMappingRes.value as any).data ?? empMappingRes.value;
          const mapped = Array.isArray(empData)
            ? (empData[0]?.Emp_Id ?? empData[0]?.emp_id)
            : (empData?.Emp_Id ?? empData?.emp_id);
          if (mapped && !Number.isNaN(Number(mapped)) && Number(mapped) > 0) {
            currentEmpId = Number(mapped);
          }
        }

        const extractRows = (res: PromiseSettledResult<any>): any[] => {
          if (res.status !== "fulfilled" || !res.value) return [];
          const val = res.value;
          if (Array.isArray(val)) return val;
          if (Array.isArray(val.data)) return val.data;
          if (val.data && Array.isArray(val.data.data)) return val.data.data;
          return [];
        };

        for (const row of extractRows(scheduleRes)) {
          const schId = String(row?.Sch_Id ?? row?.schId ?? row?.sch_id ?? "").trim();
          const schNo = String(row?.Sch_No ?? row?.schNo ?? "").trim();
          let mappedTicketId = cleanNotificationId(
            row?.Ticket_Id ?? row?.ticketId ?? row?.TicketId ?? row?.ticket_id ?? row?.Schedule_Ticket_Id
          );
          if (!mappedTicketId && schNo) {
            const tckMatch = schNo.match(/TCK-0*(\d+)/i);
            if (tckMatch?.[1]) mappedTicketId = cleanNotificationId(tckMatch[1]);
          }
          if (mappedTicketId && schId && !Number.isNaN(Number(schId)) && Number(schId) > 0) {
            if (!ticketToSchIds.has(mappedTicketId)) ticketToSchIds.set(mappedTicketId, new Set());
            ticketToSchIds.get(mappedTicketId)!.add(schId);
          }
        }

        for (const empRow of extractRows(scheduleEmpRes)) {
          const schId = String(empRow?.Sch_Id ?? empRow?.schId ?? empRow?.sch_id ?? "").trim();
          const empId = String(empRow?.Emp_Id ?? empRow?.empId ?? empRow?.emp_id ?? "").trim();
          if (
            schId &&
            empId &&
            !Number.isNaN(Number(schId)) &&
            Number(schId) > 0 &&
            !Number.isNaN(Number(empId)) &&
            Number(empId) > 0
          ) {
            if (!scheduleToEmpIds.has(schId)) scheduleToEmpIds.set(schId, new Set());
            scheduleToEmpIds.get(schId)!.add(empId);
          }
        }
      } catch {
        // Ignore background schedule lookup error
      }

      if (signal?.aborted || requestId !== latestRequest.current) return;

      const selfCandidateIds = getUserCandidateIds(user, userParam);
      if (currentEmpId) selfCandidateIds.add(String(currentEmpId));

      if (isCompanyAdmin) {
        const allCompanyTickets = list.filter((t: any) =>
          isTicketAuthorizedForCompany(t, compParam, user?.Company_Name)
        );

        const ticketMap = new Map<string, any>();
        allCompanyTickets.forEach((t: any) => {
          const id = String(t.Id || t.id || t.TicketId);
          ticketMap.set(id, t);
        });

        const pending = Array.from(ticketMap.values()).filter((ticket: any) => {
          const rawId = String(ticket.Id || ticket.id || ticket.TicketId || "");
          const cleanId = cleanNotificationId(rawId);
          if (cleanId && readIds.has(cleanId)) return false;

          const status = String(ticket.Status || ticket.status || "").trim().toLowerCase();
          if (["closed", "resolved", "completed", "3"].includes(status)) return false;
          const targetId = ticket.To_CompanyId ?? ticket.to_CompanyId ?? ticket.Repondercompany ?? ticket.repondercompany;
          if (targetId && String(targetId).trim() !== "" && String(targetId).trim() !== String(compParam)) {
            return false;
          }
          if (status.includes("change request") || status === "pending closure" || status === "closure requested") return true;

          const assignedEmpIds = getAssignedUserIds(ticket);
          const isStaffDirectlyAssigned = assignedEmpIds.length > 0;
          if (isStaffDirectlyAssigned) {
            return ["new", "open", "assigned", "1", "2"].includes(status);
          }

          return !ticket.Admin_Acknowledged_At && ["new", "open", "assigned", "1", "2"].includes(status);
        });

        if (!signal?.aborted && requestId === latestRequest.current) setCount(pending.length);
      } else {
        const authorizedTickets = list.filter((t: any) =>
          isTicketAuthorizedForCompany(t, compParam, user?.Company_Name)
        );
        const grouped = new Map<string, any[]>();
        for (const t of authorizedTickets) {
          const id = String(t.Id || t.id || t.TicketId);
          if (!grouped.has(id)) grouped.set(id, []);
          grouped.get(id)!.push(t);
        }
        const mergedTickets = Array.from(grouped.values()).map((rows) => {
          const allIds = new Set<number>();
          rows.forEach((r) => getAssignedUserIds(r).forEach((aid) => allIds.add(aid)));
          const chosen =
            rows.find((r) => getAssignedUserIds(r).some((aid) => selfCandidateIds.has(String(aid)))) ||
            rows[rows.length - 1];
          return { ...chosen, __allAssignedIds: Array.from(allIds) };
        });

        const pending = mergedTickets.filter((ticket: any) => {
          const rawId = String(ticket.Id || ticket.id || ticket.TicketId || "");
          const cleanId = cleanNotificationId(rawId);
          if (cleanId && readIds.has(cleanId)) return false;

          const status = String(ticket.Status || ticket.status || "").trim().toLowerCase();
          if (["closed", "resolved", "completed", "3"].includes(status)) return false;

          const assignedEmpIds = getAssignedUserIds(ticket);
          const isAssigned =
            isTicketAssignedToUser(ticket, user, userParam) ||
            Boolean(currentEmpId && assignedEmpIds.includes(currentEmpId));
          if (!isAssigned) return false;

          const schIds = cleanId ? ticketToSchIds.get(cleanId) : undefined;
          let isScheduledForMe = false;
          if (schIds && schIds.size > 0) {
            for (const sId of schIds) {
              const emps = scheduleToEmpIds.get(sId);
              if (emps && Array.from(selfCandidateIds).some((c) => emps.has(c))) {
                isScheduledForMe = true;
                break;
              }
            }
          }
          if (isScheduledForMe) return false;

          const multiEmployee = isMultiEmployeeTicket(ticket) || Boolean(schIds && schIds.size > 1);
          const isStaffDirectlyAssigned = assignedEmpIds.length > 0;
          const validStatus = multiEmployee
            ? ["new", "open", "assigned", "1", "2", "in progress", "inprocess", "in process", "inprogress"].includes(status)
            : ["new", "open", "assigned", "1", "2"].includes(status);

          return (
            !status.includes("change request") &&
            (isStaffDirectlyAssigned || Boolean(ticket.Admin_Acknowledged_At)) &&
            !hasUserAcknowledgedTicket(ticket, user, userParam, multiEmployee) &&
            validStatus
          );
        });

        if (!signal?.aborted && requestId === latestRequest.current) setCount(pending.length);
      }
    } catch {
      // Ignore background notification check error
    }
  }, [currentUserId, companyId, isCompanyAdmin, parseData, user]);

  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    let refreshRequested = false;
    const refresh = async (queueUpdate = false): Promise<void> => {
      if (controller.signal.aborted || document.visibilityState === "hidden") return;
      if (running) {
        refreshRequested ||= queueUpdate;
        return;
      }
      running = true;
      try {
        await fetchCount(controller.signal);
      } finally {
        running = false;
        if (refreshRequested) {
          refreshRequested = false;
          void refresh();
        }
      }
    };
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 5000);
    const handleUpdate = () => { void refresh(true); };
    const handleVisible = () => {
      if (document.visibilityState === "visible") handleUpdate();
    };
    window.addEventListener("notifications_updated", handleUpdate);
    window.addEventListener("notification-update", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    window.addEventListener("focus", handleUpdate);
    window.addEventListener("online", handleUpdate);
    window.addEventListener("tickets-synced", handleUpdate);
    document.addEventListener("visibilitychange", handleVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("notifications_updated", handleUpdate);
      window.removeEventListener("notification-update", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
      window.removeEventListener("focus", handleUpdate);
      window.removeEventListener("online", handleUpdate);
      window.removeEventListener("tickets-synced", handleUpdate);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [fetchCount]);

  return count;
};

