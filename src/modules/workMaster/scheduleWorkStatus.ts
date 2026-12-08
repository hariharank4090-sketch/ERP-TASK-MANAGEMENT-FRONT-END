/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from "react-toastify";
import { fetchLink } from "../../Components/customFetch";
import { getAssignedUserIds, getTicketInvolvedEmployeeCount } from "../notifications/ticketNotificationHelpers";

interface ScheduleWorkContext {
  payload: any;
  sourceData: any;
  selectedPlan: any;
  ticketInfo: any;
  ticketStatus: string;
  taskName?: string;
  isTicketSchedule: boolean;
  isTicketClosed: boolean;
}

export async function prepareScheduleWorkStatus({
  payload, sourceData, selectedPlan, ticketInfo, ticketStatus, isTicketSchedule, isTicketClosed,
}: ScheduleWorkContext) {
  const normalizedTicketStatus = isTicketClosed ? "closed" : ticketStatus?.trim().toLowerCase();
  const isAlreadyClosed =
    isTicketClosed ||
    String(sourceData?.Ticket_Status || selectedPlan?.Ticket_Status || "").trim().toLowerCase() === "closed";
  const isCurrentScheduleAlreadyCompleted =
    [sourceData, selectedPlan].some((row) =>
      Number(row?.Sch_Status ?? row?.Schedule_Sch_Status ?? row?.status) === 3 ||
      Boolean(row?.Sch_Comp_Date || row?.Schedule_Sch_Comp_Date || row?.schCompDate)
    );
  const isCurrentScheduleCompleted =
    isTicketClosed || isAlreadyClosed ||
    Number(payload.Work_Status) === 3;
  const mappedScheduleStatus = isCurrentScheduleCompleted
    ? 3
    : normalizedTicketStatus === "pending"
      ? 2
      : normalizedTicketStatus === "new" || normalizedTicketStatus === "assigned"
        ? 1
        : null;

  const targetSchId =
    payload.Sch_Id ||
    selectedPlan?.Sch_Id ||
    sourceData?.Sch_Id ||
    ticketInfo?.T_Sch_Id;

  let effectiveTicketStatus = isAlreadyClosed
    ? "Closed"
    : normalizedTicketStatus === "closed" ? "in progress" : ticketStatus;
  let allTicketSchedulesCompleted = true;

  if (isTicketSchedule && ticketInfo?.Ticket_Id && isCurrentScheduleCompleted) {
    const ticketIdNum = Number(ticketInfo.Ticket_Id);
    const currentSchIdNum =
      targetSchId && !isNaN(Number(targetSchId)) ? Number(targetSchId) : null;
    try {
      const compId =
        typeof localStorage !== "undefined" ? localStorage.getItem("COMPANY_ID") : null;
      const ticketsAddr = compId
        ? `masters/tickets?companyId=${encodeURIComponent(compId)}&isAdmin=true`
        : "masters/tickets?isAdmin=true";

      const [allSchRes, allSchEmpRes, allTicketsRes, ticketTasksRes] = await Promise.allSettled([
        fetchLink<any>({
          address: "masters/projectSchedule/?page=1&limit=1000",
          method: "GET",
          bypassCache: true,
        }),
        fetchLink<any>({
          address: "masters/projectScheduleEmp/list",
          method: "GET",
          bypassCache: true,
        }),
        fetchLink<any>({
          address: ticketsAddr,
          method: "GET",
          bypassCache: true,
        }),
        fetchLink<any>({
          address: `masters/ticketTasks?Ticket_Id=${ticketIdNum}`,
          method: "GET",
          bypassCache: true,
        }),
      ]);

      const extractRows = (r: PromiseSettledResult<any>): any[] => {
        if (r.status !== "fulfilled" || !r.value) return [];
        const val = r.value;
        if (Array.isArray(val)) return val;
        if (Array.isArray(val.data)) return val.data;
        if (val.data && Array.isArray(val.data.data)) return val.data.data;
        return [];
      };

      const schRows = extractRows(allSchRes);
      const schEmpRows = extractRows(allSchEmpRes);
      const ticketRows = extractRows(allTicketsRes);
      const mappedTaskIds = new Set(
        extractRows(ticketTasksRes).map((row) => Number(row.Task_Id)).filter((id) => id > 0)
      );

      const tckRegex =
        ticketIdNum && !isNaN(ticketIdNum)
          ? new RegExp(`TCK-0*${ticketIdNum}(?:\\D|$)`, "i")
          : null;

      const schedulesForTicket = schRows.filter((s: any) => {
        const scheduleTaskId = Number(s?.Task_Id ?? s?.taskId);
        if (mappedTaskIds.size > 0 && scheduleTaskId > 0 && !mappedTaskIds.has(scheduleTaskId)) return false;
        const sTicketId = Number(
          s?.Ticket_Id ?? s?.ticketId ?? s?.TicketId ?? s?.ticket_id ?? s?.Schedule_Ticket_Id
        );
        const sNo = String(s?.Sch_No ?? s?.schNo ?? "").trim();
        if (sTicketId > 0) return sTicketId === ticketIdNum;
        return Boolean(tckRegex && sNo && tckRegex.test(sNo));
      });

      const matchingTicketRows = ticketRows.filter((t: any) => {
        const tId = Number(t?.Id ?? t?.id ?? t?.TicketId ?? t?.Ticket_Id);
        return ticketIdNum > 0 && tId === ticketIdNum;
      });

      const combinedAssignedIds = new Set<number>();
      const combinedResponderNames: string[] = [];
      for (const tr of [ticketInfo, ...matchingTicketRows]) {
        if (!tr) continue;
        getAssignedUserIds(tr).forEach((id) => combinedAssignedIds.add(id));
        const rName = tr.Repondername || tr.repondername || tr.Assigned_To_Name || tr.assignedTo;
        if (typeof rName === "string" && rName.trim()) {
          combinedResponderNames.push(rName);
        }
      }
      const involvedEmpCount = getTicketInvolvedEmployeeCount({
        __allAssignedIds: Array.from(combinedAssignedIds),
        __allResponderNames: combinedResponderNames,
      });

      const schToEmpIds = new Map<number, Set<number>>();
      for (const empRow of schEmpRows) {
        const sId = Number(empRow?.Sch_Id ?? empRow?.schId ?? empRow?.sch_id);
        const eId = Number(empRow?.Emp_Id ?? empRow?.empId ?? empRow?.emp_id);
        if (sId > 0 && eId > 0) {
          if (!schToEmpIds.has(sId)) schToEmpIds.set(sId, new Set());
          schToEmpIds.get(sId)!.add(eId);
        }
      }

      const completedScheduleIds = new Set<number>();
      if (currentSchIdNum) completedScheduleIds.add(currentSchIdNum);

      for (const s of schedulesForTicket) {
        const sId = Number(s?.Sch_Id ?? s?.schId ?? s?.sch_id);
        if (!sId || (currentSchIdNum && sId === currentSchIdNum)) continue;
        const rawStatus = s?.Sch_Status ?? s?.schStatus ?? s?.status;
        const isCompleted =
          Number(rawStatus) === 3 ||
          String(rawStatus || "").trim().toLowerCase() === "completed";
        if (isCompleted) {
          completedScheduleIds.add(sId);
        } else {
          allTicketSchedulesCompleted = false;
        }
      }

      if (involvedEmpCount > 1) {
        if (completedScheduleIds.size < involvedEmpCount) {
          allTicketSchedulesCompleted = false;
        } else {
          const completedEmpIds = new Set<number>();
          let hasEmpMappings = false;
          for (const sId of completedScheduleIds) {
            const emps = schToEmpIds.get(sId);
            if (emps && emps.size > 0) {
              hasEmpMappings = true;
              emps.forEach((e) => completedEmpIds.add(e));
            }
          }
          if (hasEmpMappings && completedEmpIds.size < involvedEmpCount) {
            allTicketSchedulesCompleted = false;
          }
        }
      }
    } catch {
      // Fall back to existing single-schedule behavior if lookup fails
    }
  }

  if (isTicketSchedule && (isCurrentScheduleCompleted || isAlreadyClosed || isTicketClosed)) {
    if (isTicketClosed || isAlreadyClosed) {
      effectiveTicketStatus = "Closed";
    } else if (allTicketSchedulesCompleted) {
      effectiveTicketStatus = "Closed";
    } else {
      effectiveTicketStatus = "in progress";
    }
  }

  if (isTicketClosed || isAlreadyClosed) {
    effectiveTicketStatus = "Closed";
  }

  if (isTicketSchedule) {
    if (ticketInfo?.Ticket_Id) payload.Ticket_Id = Number(ticketInfo.Ticket_Id);
    if (effectiveTicketStatus) payload.Ticket_Status = (isTicketClosed || isAlreadyClosed) ? "Closed" : effectiveTicketStatus;
    if (ticketInfo?.From_CompanyId) payload.From_CompanyId = Number(ticketInfo.From_CompanyId);
    if (ticketInfo?.To_CompanyId) payload.To_CompanyId = Number(ticketInfo.To_CompanyId);
  }

  return {
    targetSchId, mappedScheduleStatus, effectiveTicketStatus, isAlreadyClosed,
    isCurrentScheduleAlreadyCompleted, isCurrentScheduleCompleted, allTicketSchedulesCompleted,
  };
}

export async function syncScheduleWorkStatus(
  { payload, sourceData, selectedPlan, ticketInfo, isTicketSchedule, isTicketClosed, taskName }: ScheduleWorkContext,
  status: Awaited<ReturnType<typeof prepareScheduleWorkStatus>>,
  loggedEmpId: string | null,
  planScheduleStatus: number,
) {
  const { targetSchId, mappedScheduleStatus, effectiveTicketStatus, isAlreadyClosed, isCurrentScheduleAlreadyCompleted } = status;
  if (isTicketSchedule) {
    if (isTicketClosed || isAlreadyClosed || !Number(ticketInfo?.Ticket_Id)) return;
    if (mappedScheduleStatus !== null && !isCurrentScheduleAlreadyCompleted && !isTicketClosed && !isAlreadyClosed) {
      const finalSchStatus = mappedScheduleStatus;
      if (targetSchId && !isNaN(Number(targetSchId))) {
        try {
          await fetchLink<any>({
            address: `masters/projectSchedule/${Number(targetSchId)}/status`,
            method: "PATCH",
            bodyData: {
              status: finalSchStatus,
              Update_By: parseInt(loggedEmpId || "1")
            }
          });
          window.dispatchEvent(new Event("refreshSchedules"));
        } catch (schErr) {
          console.error("Error updating ticket schedule status:", schErr);
        }
      }
    }

    const ticketResult = await fetchLink<any>({
      address: "masters/tickets",
      method: "PUT",
      bodyData: effectiveTicketStatus === "Closed" ? {
        Id: Number(ticketInfo?.Ticket_Id),
        Status: "Closed",
      } : {
        Id: ticketInfo?.Ticket_Id ? Number(ticketInfo.Ticket_Id) : undefined,
        Task_Id: payload.Task_Id,
        Sch_Id: payload.Sch_Id,
        Task_Name: taskName || sourceData?.Task_Name || selectedPlan?.Task_Name,
        Sch_No: selectedPlan?.Schedule_Sch_No || selectedPlan?.Sch_No || sourceData?.Schedule_Sch_No || sourceData?.Sch_No,
        Status: effectiveTicketStatus,
        Ticket_Status: effectiveTicketStatus,
        Work_Status: payload.Work_Status,
        Work_Done: payload.Work_Done,
        From_CompanyId: payload.From_CompanyId,
        To_CompanyId: payload.To_CompanyId,
      },
    }).catch(() => null);
    if (!ticketResult?.success) {
      toast.error(ticketResult?.message || "Work was saved, but the ticket status could not be updated");
    }
    window.dispatchEvent(new Event("notification-update"));
    window.dispatchEvent(new Event("notifications_updated"));
  } else {
    const finalSchStatus = planScheduleStatus;
    const targetSchIdNum = Number(targetSchId);
    if (targetSchId && !isNaN(targetSchIdNum) && targetSchIdNum > 0) {
      try {
        await fetchLink<any>({
          address: `masters/projectSchedule/${targetSchIdNum}/status`,
          method: "PATCH",
          bodyData: {
            status: finalSchStatus,
            Update_By: parseInt(loggedEmpId || "1")
          }
        });
        window.dispatchEvent(new Event("refreshSchedules"));
      } catch (schErr) {
        console.error("Error updating schedule status:", schErr);
      }
    }
  }
}
