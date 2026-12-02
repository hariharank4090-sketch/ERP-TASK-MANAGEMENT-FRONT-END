/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState, useRef } from "react";
import {
  Typography,
  Box,
  Chip,
  IconButton,
} from "@mui/material";
import Grid from "@mui/material/GridLegacy";
import AppDialog from "../../Components/appDialog";
import ImagePreviewDialog, { isVideoUrl, isAudioUrl, isDocumentUrl, resolveMediaUrl } from "../../Components/imagePreview";
import { fetchLink } from "../../Components/customFetch";
import { toast } from "react-toastify";
import { getProjectMaster } from "../Master/Projects/Projects.api";
import { getTaskTypesByProject, gettasktype } from "../Master/Tasktype/TaskType.api";
import { useAuth } from "../../auth/authContext";
import { resolveTicketEmployee } from "./resolveTicketEmployee";
import CloseIcon from "@mui/icons-material/Close";

export interface TicketDetailsData {
  id: string;
  isRead?: boolean;
  hasAssignedTask?: boolean;
  ticketCode?: string;
  subject?: string;
  customer?: string;
  From_Company_Name?: string;
  categoryName?: string;
  priority?: string;
  status?: string;
  createdDate?: string;
  description?: string;
  imageUrl?: string;
  estSchStartDate?: string;
  estSchEndDate?: string;
  T_Sch_Id?: string;
  Employee_Involved_Id?: string;
  ticketId?: string;
  Ticket_Id?: string | number;
  From_CompanyId?: string;
  To_CompanyId?: string;
  rawEstSchStartDate?: string;
  rawEstSchEndDate?: string;
  involvedUserName?: string;
  confirmUserId?: string;
  confirmLocalUserId?: number | null;
  confirmUserName?: string;
  confirmEmpId?: number | null;
}

interface TicketDetailsDialogProps {
  open: boolean;
  onClose: () => void;
  ticket: TicketDetailsData | null;
  onConfirmSuccess?: () => void;
}

const TicketDetailsDialog: React.FC<TicketDetailsDialogProps> = ({
  open,
  onClose,
  ticket,
  onConfirmSuccess,
}) => {
  const { user } = useAuth();
  const [confirmLoading, setConfirmLoading] = useState(false);
  const confirmLockRef = useRef(false);

  const handleConfirm = async () => {
    if (!ticket || ticket.hasAssignedTask || confirmLoading || confirmLockRef.current) return;
    confirmLockRef.current = true;
    try {
      setConfirmLoading(true);

      let resolvedEmpId = Number(ticket.confirmEmpId);
      const targetUserId = ticket.confirmUserId || user?.Global_User_ID || user?.id;
      if (!resolvedEmpId && targetUserId) {
        const isCurrentUser = String(targetUserId) === String(user?.Global_User_ID || user?.id);
        const targetLocalUserId =
          ticket.confirmLocalUserId ?? (isCurrentUser ? user?.Local_User_ID : undefined);
        const targetUserName =
          ticket.confirmUserName ||
          (isCurrentUser ? (user?.Name || user?.name) : ticket.involvedUserName);
        resolvedEmpId = Number(await resolveTicketEmployee(
          targetUserId,
          targetLocalUserId,
          undefined,
          targetUserName,
        ));
      }

      if (!Number.isSafeInteger(resolvedEmpId) || resolvedEmpId < 1) {
        toast.error("No employee record is linked to the assigned user");
        return;
      }

      // Helper to check if a name matches "UN ASSIGNED WORK"
      const isUnassignedWork = (name?: string | null) => {
        if (!name) return false;
        const normalized = name.trim().toUpperCase().replace(/[^A-Z]/g, "");
        return normalized === "UNASSIGNEDWORK";
      };

      const toPositiveInt = (val: unknown): number | null => {
        const n = Number(val);
        return Number.isSafeInteger(n) && n > 0 ? n : null;
      };

      const isActiveStatus = (status: unknown) =>
        status === undefined || status === null || status === "" || Number(status) === 1;

      const getTypeName = (type: any) =>
        type?.Task_Type || type?.Task_Type_Name || type?.Type_Name || type?.label || "";

      const getTypeId = (type: any) =>
        toPositiveInt(type?.Task_Type_Id ?? type?.Type_Id ?? type?.value ?? type?.id);

      let allTaskTypes = await gettasktype();

      const findLinkedPair = (
        types: any[],
        projectIds: Set<number>,
        activeOnly: boolean
      ) =>
        types.find((type) => {
          if (activeOnly && !isActiveStatus(type?.Status)) return false;
          if (!isUnassignedWork(getTypeName(type))) return false;
          const tId = getTypeId(type);
          const pId = toPositiveInt(type?.Project_Id);
          if (!tId || !pId) return false;
          return isUnassignedWork(type?.Project_Name) || projectIds.has(pId);
        });

      let unassignedProjectIds = new Set<number>();
      let linkedTaskType = findLinkedPair(allTaskTypes, unassignedProjectIds, true);
      let unassignedProjectId = linkedTaskType ? toPositiveInt(linkedTaskType.Project_Id) : null;

      if (!unassignedProjectId) {
        const projects = await getProjectMaster();
        const unassignedProjects = projects.filter((p) => isUnassignedWork(p.Project_Name));
        unassignedProjectIds = new Set(
          unassignedProjects
            .map((p) => toPositiveInt(p.Project_Id))
            .filter((id): id is number => id !== null)
        );

        linkedTaskType =
          findLinkedPair(allTaskTypes, unassignedProjectIds, true) ??
          findLinkedPair(allTaskTypes, unassignedProjectIds, false);

        unassignedProjectId = linkedTaskType
          ? toPositiveInt(linkedTaskType.Project_Id)
          : toPositiveInt(
              (unassignedProjects.find((p) => isActiveStatus(p.Project_Status ?? p.IsActive)) ??
                unassignedProjects[0])?.Project_Id
            );
      }

      if (!unassignedProjectId) {
        toast.error("UN ASSIGNED WORK project not found in Project Master");
        return;
      }

      // 2. Fetch task types and strictly require "UN ASSIGNED WORK" task type
      const findTaskTypeId = (
        types: any[],
        mode: "project" | "unlinked" | "any",
        activeOnly: boolean
      ): number | null => {
        for (const type of types) {
          if (activeOnly && !isActiveStatus(type?.Status)) continue;
          if (!isUnassignedWork(getTypeName(type))) continue;

          const pId = toPositiveInt(type?.Project_Id);
          if (mode === "project" && pId !== unassignedProjectId && !unassignedProjectIds.has(pId ?? -1)) {
            continue;
          }
          if (mode === "unlinked" && pId !== null) {
            continue;
          }

          const id = getTypeId(type);
          if (id) return id;
        }
        return null;
      };

      let taskTypeId = linkedTaskType ? getTypeId(linkedTaskType) : null;
      if (!taskTypeId) {
        const projectTaskTypes = await getTaskTypesByProject(unassignedProjectId);
        taskTypeId =
          findTaskTypeId(projectTaskTypes, "project", true) ??
          findTaskTypeId(projectTaskTypes, "any", true) ??
          findTaskTypeId(projectTaskTypes, "any", false) ??
          findTaskTypeId(allTaskTypes, "project", true) ??
          findTaskTypeId(allTaskTypes, "project", false) ??
          findTaskTypeId(allTaskTypes, "unlinked", true) ??
          findTaskTypeId(allTaskTypes, "unlinked", false) ??
          findTaskTypeId(allTaskTypes, "any", true) ??
          findTaskTypeId(allTaskTypes, "any", false);
      }

      if (!taskTypeId) {
        try {
          const freshRes = await fetchLink({
            address: "masters/taskType/",
            method: "GET",
            bypassCache: true,
          });
          const freshTypes = Array.isArray(freshRes?.data) ? freshRes.data : [];
          if (freshTypes.length > 0) {
            allTaskTypes = freshTypes;
            linkedTaskType =
              findLinkedPair(freshTypes, unassignedProjectIds, true) ??
              findLinkedPair(freshTypes, unassignedProjectIds, false);
            taskTypeId =
              (linkedTaskType ? getTypeId(linkedTaskType) : null) ??
              findTaskTypeId(freshTypes, "project", true) ??
              findTaskTypeId(freshTypes, "project", false) ??
              findTaskTypeId(freshTypes, "unlinked", true) ??
              findTaskTypeId(freshTypes, "unlinked", false) ??
              findTaskTypeId(freshTypes, "any", true) ??
              findTaskTypeId(freshTypes, "any", false);
          }
        } catch {
          // Ignore fresh fetch errors and fall through to strict validation
        }
      }

      if (!taskTypeId) {
        toast.error("UN ASSIGNED WORK task type not found");
        return;
      }

      // 3. Create the Task first (or reuse if it already exists with this name)
      const taskName = (ticket.subject || "Ticket Task").trim();
      const taskPayload = {
        Task_Name: taskName,
        Task_Desc: ticket.description || "No Description",
        Company_Id: ticket.To_CompanyId
          ? Number(ticket.To_CompanyId)
          : user?.Company_Id
            ? Number(user.Company_Id)
            : null,
        Task_Type_Id: taskTypeId,
        Project_Id: unassignedProjectId,
      };

      let taskId: number | null = null;
      const taskRes = await fetchLink({
        address: "masters/tasks",
        method: "POST",
        bodyData: taskPayload,
      });

      if (taskRes && taskRes.success) {
        const createdTask = Array.isArray(taskRes.data) ? taskRes.data[0] : taskRes.data;
        taskId =
          createdTask?.data?.Task_Id !== undefined
            ? Number(createdTask.data.Task_Id)
            : createdTask?.Task_Id
              ? Number(createdTask.Task_Id)
              : null;
      } else {
        // If task already exists or backend returned existing Task_Id, retrieve it so we can proceed to schedule & assign
        const resAny = taskRes as any;
        const fallbackResTask = Array.isArray(resAny?.data) ? resAny?.data[0] : resAny?.data;
        if (fallbackResTask?.Task_Id || fallbackResTask?.data?.Task_Id || resAny?.Task_Id) {
          taskId = Number(fallbackResTask?.Task_Id || fallbackResTask?.data?.Task_Id || resAny?.Task_Id);
        } else {
          try {
            const allTasksRes = await fetchLink({
              address: `masters/tasks/project/${unassignedProjectId}`,
              method: "GET",
            });

            const taskList = Array.isArray(allTasksRes?.data)
              ? allTasksRes.data
              : (allTasksRes?.data as any)?.data || [];
            if (Array.isArray(taskList)) {
              const existing = taskList.find(

                (t: any) =>
                  t.Task_Name &&
                  t.Task_Name.trim().toLowerCase() === taskName.toLowerCase() &&
                  Number(t.Task_Type_Id) === Number(taskTypeId)
              );
              if (existing?.Task_Id) {
                taskId = Number(existing.Task_Id);
              }
            }
          } catch (findErr) {
            console.warn("Could not find existing task:", findErr);
          }
        }

        if (!taskId) {
          toast.error(taskRes?.message || "Failed to create task");
          return;
        }
      }

      // 5. Calculate task dates in range (inclusive) in YYYY-MM-DD format
      const formatDateToYMD = (d: Date | string | null | undefined): string => {
        if (!d) return new Date().toISOString().split("T")[0];
        const parsed = new Date(d);
        if (isNaN(parsed.getTime())) return new Date().toISOString().split("T")[0];
        const y = parsed.getFullYear();
        const m = String(parsed.getMonth() + 1).padStart(2, "0");
        const day = String(parsed.getDate()).padStart(2, "0");
        return `${y}-${m}-${day}`;
      };

      const startYMD = formatDateToYMD(new Date());
      const estimatedEnd = formatDateToYMD(ticket.rawEstSchEndDate || ticket.rawEstSchStartDate);
      const endYMD = estimatedEnd < startYMD ? startYMD : estimatedEnd;
      const startDateObj = new Date(startYMD);
      const endDateObj = new Date(endYMD);

      const dates: string[] = [];
      if (endDateObj >= startDateObj) {
        const curr = new Date(startDateObj);
        while (curr <= endDateObj) {
          const y = curr.getFullYear();
          const m = String(curr.getMonth() + 1).padStart(2, "0");
          const d = String(curr.getDate()).padStart(2, "0");
          dates.push(`${y}-${m}-${d}`);
          curr.setDate(curr.getDate() + 1);
        }
      } else {
        dates.push(startYMD);
      }

      // 6. Save the Ticket Task mapping
      const parsePositiveTicketId = (val: unknown): number | null => {
        if (val === undefined || val === null) return null;
        const raw = String(val).trim();
        if (!raw) return null;
        const direct = Number(raw);
        if (Number.isSafeInteger(direct) && direct > 0) return direct;
        const tckMatch = raw.match(/TCK-0*(\d+)/i);
        if (tckMatch?.[1]) {
          const parsed = Number(tckMatch[1]);
          if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
        }
        return null;
      };

      const resolvedTicketId =
        parsePositiveTicketId(ticket.ticketId) ??
        parsePositiveTicketId(ticket.Ticket_Id) ??
        parsePositiveTicketId(ticket.id) ??
        (ticket.id && ticket.id.includes("_") ? parsePositiveTicketId(ticket.id.split("_")[0]) : null) ??
        parsePositiveTicketId(ticket.ticketCode);

      const ticketTaskPayload = {
        project_id: unassignedProjectId,
        Ticket_Id: resolvedTicketId,
        Est_Sch_Start_Date: startYMD,
        Est_Sch_End_Date: endYMD,
        From_CompanyId: ticket.From_CompanyId ? Number(ticket.From_CompanyId) : null,
        To_CompanyId: ticket.To_CompanyId ? Number(ticket.To_CompanyId) : null,
        Employee_Involved_Id: resolvedEmpId,
        ticket_acc_date: new Date().toISOString(),
        Task_Id: taskId,
      };

      if (!resolvedTicketId || resolvedTicketId < 1) {
        toast.error("Ticket ID was not available for assignment");
        return;
      }
      const existingMapping = await fetchLink({
        address: `masters/ticketTasks?Ticket_Id=${resolvedTicketId}&Employee_Involved_Id=${resolvedEmpId}&Task_Id=${taskId}`,
        method: "GET",
        bypassCache: true,
      });
      if (!existingMapping?.success) {
        toast.error(existingMapping?.message || "Could not check the ticket task link");
        return;
      }
      if (!Array.isArray(existingMapping.data) || existingMapping.data.length === 0) {
        const mapping = await fetchLink({
          address: "masters/ticketTasks",
          method: "POST",
          bodyData: ticketTaskPayload,
        });
        if (!mapping?.success) {
          toast.error(mapping?.message || "Could not link the task to the ticket");
          return;
        }
      }

      // 7. Reuse existing Project Schedule for this ticket if one already exists, otherwise create a single schedule
      const currentYear = new Date().getFullYear();
      const cleanTicketCode = (ticket.ticketCode || ticket.ticketId || ticket.id || String(Date.now()))
        .replace(/[^a-zA-Z0-9-]/g, "")
        .slice(0, 30);

      const extractRows = (res: any): any[] => {
        if (!res) return [];
        if (Array.isArray(res)) return res;
        if (Array.isArray(res.data)) return res.data;
        if (res.data && Array.isArray(res.data.data)) return res.data.data;
        return [];
      };

      const ticketScheduleNo = `SCH-${currentYear}-${cleanTicketCode}`;
      const requestedSchNoUpper = ticketScheduleNo.toUpperCase();
      const requestedSchNoPrefix = `${requestedSchNoUpper.slice(0, 35)}-`;
      const ticketSchIdHint = Number(ticket.T_Sch_Id);

      let existingEmpSchId: number | null = null;
      let existingTicketSchId: number | null = null;
      const schTaskIdMap = new Map<number, number>();
      const schTicketIdMap = new Map<number, number | null>();
      const schToEmpMap = new Map<number, Set<number>>();
      const schEmpDateMap = new Map<string, Set<string>>();

      try {
        const [allSchRes, taskSchRes, allSchEmpRes] = await Promise.allSettled([
          fetchLink({
            address: "masters/projectSchedule/?page=1&limit=1000",
            method: "GET",
            bypassCache: true,
          }),
          fetchLink({
            address: `masters/projectSchedule?taskId=${taskId}`,
            method: "GET",
            bypassCache: true,
          }),
          fetchLink({
            address: "masters/projectScheduleEmp/list",
            method: "GET",
            bypassCache: true,
          }),
        ]);

        const combinedSchRows = [
          ...(allSchRes.status === "fulfilled" ? extractRows(allSchRes.value) : []),
          ...(taskSchRes.status === "fulfilled" ? extractRows(taskSchRes.value) : []),
        ];
        const uniqueSchById = new Map<number, any>();
        for (const row of combinedSchRows) {
          const sId = Number(row?.Sch_Id ?? row?.schId ?? row?.sch_id);
          if (sId > 0 && !uniqueSchById.has(sId)) {
            uniqueSchById.set(sId, row);
          }
        }

        const schEmpRows =
          allSchEmpRes.status === "fulfilled" ? extractRows(allSchEmpRes.value) : [];

        for (const empRow of schEmpRows) {
          const sId = Number(empRow?.Sch_Id ?? empRow?.schId ?? empRow?.sch_id);
          const eId = Number(empRow?.Emp_Id ?? empRow?.empId ?? empRow?.emp_id);
          if (sId > 0 && eId > 0) {
            if (!schToEmpMap.has(sId)) schToEmpMap.set(sId, new Set());
            schToEmpMap.get(sId)!.add(eId);

            const rawAssignDate = empRow?.Task_Assign_dt ?? empRow?.taskAssignDt ?? empRow?.Task_Work_Date;
            if (rawAssignDate) {
              const dateKey = `${sId}_${eId}`;
              if (!schEmpDateMap.has(dateKey)) schEmpDateMap.set(dateKey, new Set());
              schEmpDateMap.get(dateKey)!.add(formatDateToYMD(rawAssignDate));
            }
          }
        }

        const tckRegex = resolvedTicketId
          ? new RegExp(`TCK-0*${resolvedTicketId}(?:\\D|$)`, "i")
          : null;

        for (const [sId, s] of uniqueSchById.entries()) {
          const sNo = String(s?.Sch_No ?? s?.schNo ?? "").trim();
          const sNoUpper = sNo.toUpperCase();
          const sTaskId = Number(s?.Task_Id ?? s?.taskId ?? s?.task_id);
          if (sTaskId > 0) {
            schTaskIdMap.set(sId, sTaskId);
          }

          const sTicketId = Number(
            s?.Ticket_Id ?? s?.ticketId ?? s?.TicketId ?? s?.ticket_id ?? s?.Schedule_Ticket_Id
          );
          schTicketIdMap.set(
            sId,
            Number.isSafeInteger(sTicketId) && sTicketId > 0 ? sTicketId : null
          );
          const matchesTicket =
            (resolvedTicketId && sTicketId === resolvedTicketId) ||
            (tckRegex && sNo && tckRegex.test(sNo)) ||
            (ticketSchIdHint > 0 && sId === ticketSchIdHint) ||
            sNoUpper === requestedSchNoUpper ||
            sNoUpper.startsWith(requestedSchNoPrefix);

          if (matchesTicket && sId > 0) {
            if (existingTicketSchId === null || sId < existingTicketSchId) {
              existingTicketSchId = sId;
            }
            if (resolvedEmpId && schToEmpMap.get(sId)?.has(resolvedEmpId)) {
              existingEmpSchId = sId;
            }
          }
        }
      } catch {
        // Proceed to create schedule if lookup fails
      }

      let createdSchId = existingEmpSchId ?? existingTicketSchId;
      const reusedExistingSchId = createdSchId !== null;

      if (!createdSchId) {
        const uniqueSchNo = ticketScheduleNo;

        const schedulePayload = {
          Sch_No: uniqueSchNo,
          Sch_Date: startYMD,
          Task_Id: Number(taskId),
          Task_Type_Id: Number(taskTypeId),
          Sch_Plan_Id: 5, // Specific Day / Dates
          Sch_Type: 1, // 1 = One-Time
          Sch_Start_Date: startYMD,
          Sch_End_Date: endYMD,
          Sch_First_Start_Date: startYMD,
          Sch_First_End_Date: endYMD,
          schFirstStartDate: startYMD,
          schFirstEndDate: endYMD,
          Task_Sch_Timer_Based: false,
          Sch_Est_Start_Time: "09:30",
          Sch_Est_End_Time: "18:30",
          Task_Sch_Duaration: 8,
          Sch_Status: 1, // 1 = Inprocess
          Entry_By: Number(user?.Global_User_ID || user?.id || 1),
          Project_Id: Number(unassignedProjectId),
          Ticket_Id: resolvedTicketId,
          specificDates: dates,
        };

        const scheduleRes = await fetchLink({
          address: "masters/projectSchedule/",
          method: "POST",
          bodyData: schedulePayload,
        });

        const schData = Array.isArray(scheduleRes?.data)
          ? scheduleRes.data[0]
          : (scheduleRes?.data as any)?.data || scheduleRes?.data;

        createdSchId =
          schData?.Sch_Id !== undefined
            ? Number(schData.Sch_Id)
            : schData?.schId !== undefined
              ? Number(schData.schId)
              : null;

        // The API can append the generated schedule ID to the requested number.
        if (!createdSchId) {
          try {
            const checkSchRes = await fetchLink({
              address: `masters/projectSchedule?taskId=${taskId}`,
              method: "GET",
              bypassCache: true,
            });
            const list = extractRows(checkSchRes);
            const matchedByNo = list.find((item: any) => {
              const id = Number(item?.Sch_Id ?? item?.schId ?? item?.sch_id);
              const number = String(item?.Sch_No ?? item?.schNo ?? "").trim().toUpperCase();
              const requested = uniqueSchNo.toUpperCase();
              return id > 0 && (number === requested || number === `${requested.slice(0, 35)}-${id}`);
            });
            if (matchedByNo) {
              createdSchId = Number(matchedByNo.Sch_Id ?? matchedByNo.schId ?? matchedByNo.sch_id);
            }
          } catch (e) {
            console.warn("Could not retrieve created schedule ID:", e);
          }
        }
        if (!createdSchId) {
          toast.error(scheduleRes?.success
            ? "The ticket schedule ID was not returned"
            : scheduleRes?.message || "Failed to create ticket schedule");
          return;
        }
      }

      const finalSchId = createdSchId;
      const finalTaskId = schTaskIdMap.get(finalSchId) || Number(taskId);

      // Ensure Ticket_Id is saved on tbl_Project_Schedule when reusing a schedule with missing/mismatched Ticket_Id
      if (
        reusedExistingSchId &&
        finalSchId &&
        resolvedTicketId &&
        schTicketIdMap.get(finalSchId) !== Number(resolvedTicketId)
      ) {
        try {
          await fetchLink({
            address: `masters/projectSchedule/${finalSchId}`,
            method: "PUT",
            bodyData: {
              schId: Number(finalSchId),
              Ticket_Id: Number(resolvedTicketId),
              Update_By: Number(user?.Global_User_ID || user?.id || 1),
            },
          });
        } catch (ticketIdPatchErr) {
          console.warn("Could not save Ticket_Id on existing schedule:", ticketIdPatchErr);
        }
      }

      // 8. Assign task to employee in tbl_Task_Details (masters/projectScheduleEmp/create)
      if (finalSchId && resolvedEmpId) {
        const alreadyAssignedEmpIds = schToEmpMap.get(finalSchId) ?? new Set<number>();
        if (!alreadyAssignedEmpIds.has(resolvedEmpId)) {
          const mergedEmpIds = Array.from(
            new Set([...alreadyAssignedEmpIds, Number(resolvedEmpId)])
          );
          const mergedDateSet = new Set<string>(dates);
          const employeeDates: Record<string, string[]> = {};
          let hasExistingEmpDates = false;

          for (const existingEmp of alreadyAssignedEmpIds) {
            const existingDates = Array.from(schEmpDateMap.get(`${finalSchId}_${existingEmp}`) ?? []);
            if (existingDates.length > 0) {
              hasExistingEmpDates = true;
              employeeDates[String(existingEmp)] = existingDates;
              existingDates.forEach((d) => mergedDateSet.add(d));
            }
          }
          if (hasExistingEmpDates && dates.length > 0) {
            employeeDates[String(resolvedEmpId)] = dates;
          }

          const mergedTaskDates = Array.from(mergedDateSet).sort();
          const taskDetailsPayload: Record<string, unknown> = {
            Project_Id: Number(unassignedProjectId),
            Sch_Id: Number(finalSchId),
            Task_Id: Number(finalTaskId),
            Emp_Ids: mergedEmpIds,
            Invovled_Stat: 1,
            ...(mergedTaskDates.length > 0 ? { taskDates: mergedTaskDates } : {}),
            ...(hasExistingEmpDates ? { employeeDates } : {}),
          };

          const detailsRes = await fetchLink({
            address: "masters/projectScheduleEmp/create",
            method: "POST",
            bodyData: taskDetailsPayload,
          });

          if (!detailsRes || !detailsRes.success) {
            console.error("TicketDetailsDialog: Failed to assign task details:", detailsRes);
            toast.error(detailsRes?.message || "Failed to assign task to employee");
            return;
          }
        }
      } else {
        console.warn("TicketDetailsDialog: Missing schedule ID or employee ID for assignment", {
          finalSchId,
          resolvedEmpId,
        });
        toast.error("Schedule or employee ID was not available for assignment");
        return;
      }

      // 9. Update the Ticket status in backend to "in progress"
      const response = await fetchLink({
        address: "masters/tickets",
        method: "PUT",
        bodyData: {
          Id: resolvedTicketId,
          Status: "In Progress",
          Employee_Acknowledged: true,
        },
      });
      if (!response?.success) {
        toast.error(response?.message || "Task assigned, but the ticket status could not be updated");
        return;
      }

      window.dispatchEvent(new Event("work-created"));
      toast.success("Tasks confirmed, scheduled, and assigned successfully");
      if (onConfirmSuccess) {
        onConfirmSuccess();
      }
      onClose();
    } catch (err) {
      console.error("Error confirming ticket task:", err);
      toast.error("Error creating ticket task");
    } finally {
      confirmLockRef.current = false;
      setConfirmLoading(false);
    }
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      onSubmit={ticket?.hasAssignedTask ? undefined : handleConfirm}
      submitText={confirmLoading ? "Confirming..." : "Confirm"}
      disableSubmit={confirmLoading}
      closeText="Cancel"
      maxWidth="sm"
      fullWidth
      PaperPropsSx={{
        backgroundColor: "#fffbee", // Cream background matching mockup
        border: "1px solid #e0c8ab",
        boxShadow: "0px 12px 32px rgba(74, 59, 44, 0.15)",
        p: { xs: 2.5, sm: 4 },
        "& .MuiDialogContent-root": {
          padding: "0px !important",
          backgroundColor: "transparent !important",
          border: "none !important",
          overflowY: "auto !important",
        },
        "& .MuiDialogActions-root": {
          padding: "0px !important",
          marginTop: "20px !important",
          borderTop: "none !important",
          backgroundColor: "transparent !important",
          justifyContent: "flex-end !important",
        },
        "& .MuiDialogActions-root button.MuiButton-contained": {
          backgroundColor: "#f28f3b !important", // Matches mockup close button color
          color: "#0d1b2a !important",
          fontWeight: "800 !important",
          borderRadius: "20px !important",
          paddingLeft: "36px !important",
          paddingRight: "36px !important",
          paddingTop: "8px !important",
          paddingBottom: "8px !important",
          fontSize: "0.9rem !important",
          textTransform: "none !important",
          boxShadow: "none !important",
          "&:hover": {
            backgroundColor: "#e07a2d !important",
            boxShadow: "none !important",
          },
        },
        "& .MuiDialogActions-root button.MuiButton-text": {
          color: "#8c7b6c !important",
          fontWeight: "800 !important",
          textTransform: "none !important",
          borderRadius: "20px !important",
          paddingLeft: "24px !important",
          paddingRight: "24px !important",
          paddingTop: "8px !important",
          paddingBottom: "8px !important",
          fontSize: "0.9rem !important",
          "&:hover": {
            backgroundColor: "rgba(140, 123, 108, 0.08) !important",
          },
        }
      }}
    >
      {ticket && (
        <Box>
          {/* Header */}
          <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={2}>
            <Typography variant="h5" fontWeight={800} color="#4a3b2c">
              Ticket Details
            </Typography>
            <Box display="flex" alignItems="center" gap={1}>
              <Box
                sx={{
                  bgcolor: "#f1ebd9",
                  px: 1.5,
                  py: 0.5,
                  borderRadius: 2,
                  border: "1px solid #e0c8ab",
                }}
              >
                <Typography variant="subtitle2" fontWeight={800} color="#4a3b2c" sx={{ fontSize: "0.85rem" }}>
                  {ticket.ticketCode}
                </Typography>
              </Box>
              <IconButton onClick={onClose} size="small" sx={{ color: "#8c7b6c" }}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Box>
          </Box>

          {/* Details Grid */}
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
              <Typography
                variant="caption"
                color="#8c7b6c"
                fontWeight={800}
                sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
              >
                SUBJECT
              </Typography>
              <Typography variant="body1" fontWeight={700} color="#4a3b2c" sx={{ fontSize: "0.95rem" }}>
                {ticket.subject}
              </Typography>
            </Grid>

            <Grid item xs={12} sm={6}>
              <Typography
                variant="caption"
                color="#8c7b6c"
                fontWeight={800}
                sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
              >
                CUSTOMER
              </Typography>
              <Typography variant="body1" fontWeight={700} color="#4a3b2c" sx={{ fontSize: "0.95rem" }}>
                {ticket.customer}
              </Typography>
            </Grid>

            <Grid item xs={12} sm={6}>
              <Typography
                variant="caption"
                color="#8c7b6c"
                fontWeight={800}
                sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
              >
                FROM COMPANY
              </Typography>
              <Typography variant="body1" fontWeight={700} color="#4a3b2c" sx={{ fontSize: "0.95rem" }}>
                {ticket.From_Company_Name}
              </Typography>
            </Grid>

            <Grid item xs={12} sm={6}>
              <Typography
                variant="caption"
                color="#8c7b6c"
                fontWeight={800}
                sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
              >
                CATEGORY
              </Typography>
              <Typography variant="body1" fontWeight={700} color="#4a3b2c" sx={{ fontSize: "0.95rem" }}>
                {ticket.categoryName}
              </Typography>
            </Grid>

            <Grid item xs={12} sm={6}>
              <Typography
                variant="caption"
                color="#8c7b6c"
                fontWeight={800}
                sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
              >
                PRIORITY
              </Typography>
              <Chip
                label={ticket.priority}
                size="small"
                sx={{
                  fontWeight: 800,
                  fontSize: "0.75rem",
                  bgcolor:
                    String(ticket.priority).toLowerCase() === "high" ||
                      String(ticket.priority).toLowerCase() === "critical" ||
                      String(ticket.priority).toLowerCase() === "emergency"
                      ? "#fce8e6"
                      : "#e3f2fd",
                  color:
                    String(ticket.priority).toLowerCase() === "high" ||
                      String(ticket.priority).toLowerCase() === "critical" ||
                      String(ticket.priority).toLowerCase() === "emergency"
                      ? "#c53929"
                      : "#1976d2",
                  border: "none",
                }}
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <Typography
                variant="caption"
                color="#8c7b6c"
                fontWeight={800}
                sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
              >
                STATUS
              </Typography>
              <Chip
                label={ticket.status}
                size="small"
                sx={{
                  fontWeight: 800,
                  fontSize: "0.75rem",
                  bgcolor:
                    String(ticket.status).toLowerCase() === "resolved" ||
                      String(ticket.status).toLowerCase() === "closed"
                      ? "#1b9e5c"
                      : "#ff9800",
                  color: "#fff",
                  border: "none",
                }}
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <Typography
                variant="caption"
                color="#8c7b6c"
                fontWeight={800}
                sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
              >
                CREATED DATE
              </Typography>
              <Typography variant="body1" fontWeight={700} color="#4a3b2c" sx={{ fontSize: "0.95rem" }}>
                {ticket.createdDate}
              </Typography>
            </Grid>

            <Grid item xs={12} sm={6}>
              <Typography
                variant="caption"
                color="#8c7b6c"
                fontWeight={800}
                sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
              >
                INVOLVED USER
              </Typography>
              <Typography variant="body1" fontWeight={700} color="#4a3b2c" sx={{ fontSize: "0.95rem" }}>
                {ticket.involvedUserName || "N/A"}
              </Typography>
            </Grid>

            {ticket.estSchStartDate && ticket.estSchStartDate !== "N/A" && (
              <Grid item xs={12} sm={6}>
                <Typography
                  variant="caption"
                  color="#8c7b6c"
                  fontWeight={800}
                  sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
                >
                  EST. START DATE
                </Typography>
                <Typography variant="body1" fontWeight={700} color="#4a3b2c" sx={{ fontSize: "0.95rem" }}>
                  {ticket.estSchStartDate}
                </Typography>
              </Grid>
            )}

            {ticket.estSchEndDate && ticket.estSchEndDate !== "N/A" && (
              <Grid item xs={12} sm={6}>
                <Typography
                  variant="caption"
                  color="#8c7b6c"
                  fontWeight={800}
                  sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
                >
                  EST. END DATE
                </Typography>
                <Typography variant="body1" fontWeight={700} color="#4a3b2c" sx={{ fontSize: "0.95rem" }}>
                  {ticket.estSchEndDate}
                </Typography>
              </Grid>
            )}

            <Grid item xs={12}>
              <Typography
                variant="caption"
                color="#8c7b6c"
                fontWeight={800}
                sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
              >
                DESCRIPTION
              </Typography>
              <Typography variant="body1" color="#4a3b2c" sx={{ whiteSpace: "pre-wrap", fontSize: "0.95rem" }}>
                {ticket.description}
              </Typography>
            </Grid>

            {resolveMediaUrl(ticket.imageUrl) && (
              <Grid item xs={12}>
                <Typography
                  variant="caption"
                  color="#8c7b6c"
                  fontWeight={800}
                  sx={{ letterSpacing: 0.5, display: "block", mb: 0.5, fontSize: "0.75rem" }}
                >
                  ATTACHMENT
                </Typography>
                <Box
                  sx={{
                    mt: 0.5,
                    borderRadius: 2,
                    overflow: "hidden",
                    border: "1px solid #e0c8ab",
                    bgcolor: "#f1ebd9",
                    display: "inline-flex",
                    maxWidth: "100%",
                  }}
                >
                  {isVideoUrl(resolveMediaUrl(ticket.imageUrl)) ? (
                    <video
                      src={resolveMediaUrl(ticket.imageUrl)}
                      controls
                      preload="metadata"
                      style={{
                        maxWidth: "100%",
                        maxHeight: 240,
                        display: "block",
                      }}
                    />
                  ) : isAudioUrl(resolveMediaUrl(ticket.imageUrl)) ? (
                    <audio
                      src={resolveMediaUrl(ticket.imageUrl)}
                      controls
                      preload="metadata"
                      style={{
                        width: "100%",
                        minWidth: 260,
                        maxWidth: 420,
                        display: "block",
                      }}
                    />
                  ) : isDocumentUrl(resolveMediaUrl(ticket.imageUrl)) ? (
                    <ImagePreviewDialog url={resolveMediaUrl(ticket.imageUrl)!}>
                      <Box
                        sx={{
                          px: 2,
                          py: 1.25,
                          display: "flex",
                          alignItems: "center",
                          gap: 1,
                          cursor: "pointer",
                          color: "#4a3b2c",
                          fontWeight: 700,
                          fontSize: "0.875rem",
                        }}
                      >
                        <span>📄 View Attachment ({resolveMediaUrl(ticket.imageUrl)?.split("/").pop()})</span>
                      </Box>
                    </ImagePreviewDialog>
                  ) : (
                    <ImagePreviewDialog url={resolveMediaUrl(ticket.imageUrl)!}>
                      <Box
                        component="img"
                        src={resolveMediaUrl(ticket.imageUrl)}
                        alt={ticket.subject || "Ticket Attachment"}
                        sx={{
                          maxWidth: "100%",
                          maxHeight: 240,
                          objectFit: "contain",
                          display: "block",
                          cursor: "pointer",
                        }}
                      />
                    </ImagePreviewDialog>
                  )}
                </Box>
              </Grid>
            )}
          </Grid>
        </Box>
      )}
    </AppDialog>
  );
};

export default TicketDetailsDialog;
