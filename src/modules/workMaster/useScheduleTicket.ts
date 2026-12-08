/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { fetchLink } from "../../Components/customFetch";
import { scheduleTicketId } from "../TodayPlan/scheduleTickets";

const hasValidTicketData = (
  info: any,
  schNo?: string,
  sourceData?: any,
  selectedPlan?: any
): boolean => {
  const effectiveSchNo = String(
    schNo ||
    selectedPlan?.Schedule_Sch_No ||
    selectedPlan?.Sch_No ||
    sourceData?.Schedule_Sch_No ||
    sourceData?.Sch_No ||
    ""
  );
  const tckMatch = effectiveSchNo.match(/TCK-0*(\d+)/i);
  const existingTicketId =
    sourceData?.Ticket_Id ||
    selectedPlan?.Ticket_Id ||
    sourceData?.Schedule_Ticket_Id ||
    selectedPlan?.Schedule_Ticket_Id;

  if ((tckMatch && tckMatch[1]) || existingTicketId) {
    return true;
  }

  if (!info) return false;

  return Boolean(
    (info.Subject && String(info.Subject).trim() !== "") ||
    info.Other_Company_TicketId != null ||
    info.From_CompanyId != null ||
    info.To_CompanyId != null ||
    info.T_Sch_Id != null ||
    (info.Othercompany_status && String(info.Othercompany_status).trim() !== "") ||
    (Array.isArray(info.Involved_CompanyIds) && info.Involved_CompanyIds.length > 0) ||
    (Array.isArray(info.Employees) && info.Employees.length > 0)
  );
};

export function useScheduleTicket(isOpen: boolean, sourceData: any, selectedPlan: any) {
  const [isTicketSchedule, setIsTicketSchedule] = useState<boolean>(false);
  const [checkingTicketStatus, setCheckingTicketStatus] = useState(false);
  const [ticketInfo, setTicketInfo] = useState<any>(null);
  const [ticketStatus, setTicketStatus] = useState<string>("Assigned");

  const normalizeTicketStatus = (raw: any): string => {
    if (!raw) return "Assigned";
    const s = String(raw).toLowerCase().trim();
    if (s === "assigned") return "Assigned";
    if (s === "new") return "New";
    if (s === "pending") return "Pending";
    if (["in progress", "inprogress", "in process", "inprocess"].includes(s)) return "In Progress";
    if (s === "closed") return "Closed";
    return "Assigned";
  };

  useEffect(() => {
    const isUnassignedWork =
      !scheduleTicketId(sourceData) && !scheduleTicketId(selectedPlan) &&
      String(sourceData?.Task_Name || selectedPlan?.Task_Name || "").trim().toUpperCase() === "UN ASSIGNED WORK";
    if (!isOpen || !sourceData || isUnassignedWork) {
      setCheckingTicketStatus(false);
      setIsTicketSchedule(false);
      setTicketInfo(null);
      setTicketStatus("Assigned");
      return;
    }

    let active = true;
    const schNo = String(selectedPlan?.Schedule_Sch_No || selectedPlan?.Sch_No || sourceData.Schedule_Sch_No || sourceData.Sch_No || "");
    setTicketStatus("Assigned");
    const tckMatch = schNo.match(/TCK-0*(\d+)/i);

    const existingTicketId = sourceData?.Ticket_Id || selectedPlan?.Ticket_Id || sourceData?.Schedule_Ticket_Id || selectedPlan?.Schedule_Ticket_Id;
    const expectedTicketId = Number(existingTicketId || tckMatch?.[1]) || null;
    const isInitialClosed = [
      sourceData?.Ticket_Status,
      selectedPlan?.Ticket_Status,
      sourceData?.Status,
      selectedPlan?.Status,
    ].some((status) => normalizeTicketStatus(status) === "Closed");

    if ((tckMatch && tckMatch[1]) || existingTicketId) {
      setIsTicketSchedule(true);
      setTicketInfo({
        Ticket_Id: Number(existingTicketId || tckMatch?.[1]),
        Status: isInitialClosed ? "Closed" : undefined
      });
      if (isInitialClosed) {
        setTicketStatus("Closed");
      }
    } else {
      setIsTicketSchedule(false);
      setTicketInfo(null);
    }

    const fetchTicketDetails = async () => {
      const taskId = sourceData.Task_Id || selectedPlan?.Task_Id || "";
      const schId = sourceData.Sch_Id || selectedPlan?.Sch_Id || "";
      if (!taskId && !schId && !schNo) return;

      try {
        const res: any = await fetchLink<any>({
          address: `masters/tickets/by-task?taskId=${encodeURIComponent(String(taskId))}&schId=${encodeURIComponent(String(schId))}&schNo=${encodeURIComponent(schNo)}`,
          method: "GET",
          bypassCache: true,
        });

        if (!active) return;

        if (res?.success && res?.data?.isTicketSchedule === false) {
          return;
        }

        const isValidTicket = hasValidTicketData(res?.data, schNo, sourceData, selectedPlan);

        const returnedTicketId = scheduleTicketId(res?.data) || Number(res?.data?.Id) || null;
        const matchesTicket = !expectedTicketId || returnedTicketId === expectedTicketId;
        if (res?.success && res?.data?.isTicketSchedule && matchesTicket) {
          if (isValidTicket) {
            setIsTicketSchedule(true);
            setTicketInfo({
              ...res.data,
              Ticket_Id: res.data.Ticket_Id || existingTicketId || tckMatch?.[1] || res.data.Id,
              Status: isInitialClosed ? "Closed" : res.data.Status || res.data.Ticket_Status,
            });
            setTicketStatus(isInitialClosed ? "Closed" : normalizeTicketStatus(res.data.Status || res.data.Ticket_Status));
          } else {
            setIsTicketSchedule(false);
            setTicketInfo(null);
          }
          return;
        }

        if (taskId) {
          const ttRes: any = await fetchLink<any>({
            address: `masters/ticketTasks?Task_Id=${encodeURIComponent(String(taskId))}`,
            method: "GET"
          });

          if (!active) return;

          if (ttRes?.success && Array.isArray(ttRes?.data) && ttRes.data.length > 0) {
            const candidates = ttRes.data.filter((row: any) =>
              Number(row.Ticket_Id) > 0 &&
              (!expectedTicketId || Number(row.Ticket_Id) === expectedTicketId) &&
              (!row.Task_Id || Number(row.Task_Id) === Number(taskId))
            );
            const ticketIds = new Set(candidates.map((row: any) => Number(row.Ticket_Id)));
            if (ticketIds.size !== 1) return;
            const mapping = candidates[0];
            const mappingStatus = isInitialClosed ? "Closed" : mapping.Status || mapping.Ticket_Status || mapping.status;
            setIsTicketSchedule(true);
            setTicketInfo((prev: any) => ({
              ...(prev || {}),
              Ticket_Id: mapping.Ticket_Id,
              From_CompanyId: mapping.From_CompanyId,
              To_CompanyId: mapping.To_CompanyId,
              Status: mappingStatus || prev?.Status
            }));
            if (mappingStatus) {
              setTicketStatus(normalizeTicketStatus(mappingStatus));
            }
          }
        }
      } catch (err) {
        console.error("Error checking ticket schedule info:", err);
      }
    };

    setCheckingTicketStatus(true);
    void fetchTicketDetails().finally(() => {
      if (active) setCheckingTicketStatus(false);
    });

    return () => {
      active = false;
    };
  }, [isOpen, sourceData?.Task_Id, sourceData?.Sch_Id, sourceData?.Schedule_Sch_No, sourceData?.Sch_No, sourceData?.Task_Name, sourceData?.Ticket_Id, sourceData?.Schedule_Ticket_Id, sourceData?.Ticket_Status, sourceData?.Status, selectedPlan?.Task_Name, selectedPlan?.Task_Id, selectedPlan?.Sch_Id, selectedPlan?.Schedule_Sch_No, selectedPlan?.Sch_No, selectedPlan?.Ticket_Id, selectedPlan?.Schedule_Ticket_Id, selectedPlan?.Ticket_Status, selectedPlan?.Status]);

  const isTicketClosed = isTicketSchedule && [
    ticketInfo?.Status,
    ticketInfo?.status,
    ticketInfo?.Ticket_Status,
    sourceData?.Ticket_Status,
    selectedPlan?.Ticket_Status,
  ].some((status) => normalizeTicketStatus(status) === "Closed");

  return { isTicketSchedule, checkingTicketStatus, ticketInfo, ticketStatus, setTicketStatus, isTicketClosed };
}
