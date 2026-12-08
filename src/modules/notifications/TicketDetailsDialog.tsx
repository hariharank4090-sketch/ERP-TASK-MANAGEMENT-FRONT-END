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
      const estimatedDate = ticket.rawEstSchEndDate || ticket.rawEstSchStartDate;
      const estimatedEnd = typeof estimatedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(estimatedDate)
        ? estimatedDate
        : estimatedDate ? formatDateToYMD(estimatedDate) : startYMD;
      const endYMD = estimatedEnd < startYMD ? startYMD : estimatedEnd;
      const dates: string[] = [];
      const date = new Date(startYMD);
      for (let day = startYMD; day <= endYMD; day = date.toISOString().slice(0, 10)) {
        dates.push(day);
        date.setUTCDate(date.getUTCDate() + 1);
      }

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

      if (!resolvedTicketId || resolvedTicketId < 1) {
        toast.error("Ticket ID was not available for assignment");
        return;
      }
      const currentYear = new Date().getFullYear();
      const extractRows = (res: any): any[] => {
        if (!res) return [];
        if (Array.isArray(res)) return res;
        if (Array.isArray(res.data)) return res.data;
        if (res.data && Array.isArray(res.data.data)) return res.data.data;
        return [];
      };

      const ticketScheduleNo = `SCH-${currentYear}-TCK-${String(resolvedTicketId).padStart(4, "0")}-E${resolvedEmpId}`;
      const requestedSchNoUpper = ticketScheduleNo.toUpperCase();
      let existingEmpSchId: number | null = null;
      const schTaskIdMap = new Map<number, number>();
      const schToEmpMap = new Map<number, Set<number>>();
      const otherScheduleIds = new Set<number>();

      try {
        const [allSchRes, allSchEmpRes] = await Promise.all([
          fetchLink({
            address: "masters/projectSchedule/?page=1&limit=1000",
            method: "GET",
            bypassCache: true,
          }),
          fetchLink({
            address: "masters/projectScheduleEmp/list",
            method: "GET",
            bypassCache: true,
          }),
        ]);

        if (!allSchRes?.success || !allSchEmpRes?.success) {
          toast.error("Could not check existing ticket schedules and assignments");
          return;
        }
        const uniqueSchById = new Map<number, any>();
        for (const row of extractRows(allSchRes)) {
          const sId = Number(row?.Sch_Id ?? row?.schId ?? row?.sch_id);
          if (sId > 0 && !uniqueSchById.has(sId)) {
            uniqueSchById.set(sId, row);
          }
        }

        for (const empRow of extractRows(allSchEmpRes)) {
          const sId = Number(empRow?.Sch_Id ?? empRow?.schId ?? empRow?.sch_id);
          const eId = Number(empRow?.Emp_Id ?? empRow?.empId ?? empRow?.emp_id);
          if (sId > 0 && eId > 0) {
            if (!schToEmpMap.has(sId)) schToEmpMap.set(sId, new Set());
            schToEmpMap.get(sId)!.add(eId);
          }
        }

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
          const matchesTicket = sTicketId > 0
            ? sTicketId === resolvedTicketId
            : parsePositiveTicketId(sNo) === resolvedTicketId;
          const employeeIds = schToEmpMap.get(sId);
          const isEmployeeSchedule = employeeIds?.size === 1 && employeeIds.has(resolvedEmpId);
          const matchesRequestedNumber = sNoUpper === requestedSchNoUpper ||
            sNoUpper === requestedSchNoUpper.slice(0, 35) + "-" + sId;
          const isUnassignedEmployeeSchedule = !employeeIds?.size && matchesRequestedNumber;

          if (matchesTicket && matchesRequestedNumber && sTaskId > 0 &&
              (isEmployeeSchedule || isUnassignedEmployeeSchedule)) {
            if (existingEmpSchId === null || sId < existingEmpSchId) existingEmpSchId = sId;
          } else {
            otherScheduleIds.add(sId);
          }
        }
      } catch {
        toast.error("Could not check existing ticket schedules and assignments");
        return;
      }

      let createdSchId = existingEmpSchId;
      let taskId = createdSchId ? schTaskIdMap.get(createdSchId) : undefined;
      const otherTaskIds = new Set([...otherScheduleIds].map((id) => schTaskIdMap.get(id)));
      if (!taskId) {
        const taskName = ticket.subject?.trim() || "Ticket Task";
        const taskPayload = {
          Task_Name: taskName,
          Task_Desc: ticket.description || "No Description",
          Company_Id: Number(ticket.To_CompanyId || user?.Company_Id) || null,
          Task_Type_Id: Number(taskTypeId),
          Project_Id: Number(unassignedProjectId),
          Created_By: toPositiveInt(user?.Global_User_ID || user?.id) ?? 1,
        };
        const getCreatedTaskId = (data: any) => {
          const payload = data?.data ?? data;
          const row = Array.isArray(payload) ? payload[0] : payload;
          const task = row?.data ?? row;
          return toPositiveInt(task?.Task_Id ?? task?.taskId ?? task?.insertId ??
            task?.id ?? task?.Id ?? task?.ID ?? task);
        };
        const taskRes = await fetchLink({
          address: "masters/tasks/",
          method: "POST",
          bodyData: taskPayload,
        });
        const createdTaskId = taskRes?.success ? getCreatedTaskId(taskRes.data) : null;
        if (!createdTaskId || otherTaskIds.has(createdTaskId)) {
          toast.error(taskRes?.success ? "The new task ID could not be verified" : taskRes?.message || "Failed to create task");
          return;
        }
        taskId = createdTaskId;
      }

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

      const existingMapping = await fetchLink({
        address: `masters/ticketTasks?Ticket_Id=${resolvedTicketId}&Employee_Involved_Id=${resolvedEmpId}&Task_Id=${taskId}`,
        method: "GET",
        bypassCache: true,
      });
      if (!existingMapping?.success) {
        toast.error(existingMapping?.message || "Could not check the ticket task link");
        return;
      }
      const hasExactMapping = extractRows(existingMapping).some((row) =>
        Number(row.Ticket_Id) === resolvedTicketId &&
        Number(row.Employee_Involved_Id) === resolvedEmpId &&
        Number(row.Task_Id) === taskId
      );
      if (!hasExactMapping) {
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

        const getMatchingScheduleId = (row: any, requireScheduleNumber: boolean) => {
          const id = toPositiveInt(row?.Sch_Id ?? row?.schId ?? row?.sch_id);
          const number = String(row?.Sch_No ?? row?.schNo ?? "").trim().toUpperCase();
          const rowTicketId = toPositiveInt(row?.Ticket_Id ?? row?.ticketId ?? row?.Schedule_Ticket_Id);
          const rowTaskId = toPositiveInt(row?.Task_Id ?? row?.taskId ?? row?.task_id);
          if (!id || otherScheduleIds.has(id)) return null;
          if ((rowTicketId && rowTicketId !== resolvedTicketId) || (rowTaskId && rowTaskId !== taskId)) return null;
          if ((number || requireScheduleNumber) &&
              number !== requestedSchNoUpper && number !== `${requestedSchNoUpper.slice(0, 35)}-${id}`) return null;
          return id;
        };
        const scheduleData = (scheduleRes?.data as any)?.data ?? scheduleRes?.data;
        const schData = Array.isArray(scheduleData) ? scheduleData[0] : scheduleData;
        if (scheduleRes?.success) createdSchId = getMatchingScheduleId(schData, false);

        // The API can append the generated schedule ID to the requested number.
        if (!createdSchId) {
          try {
            const checkSchRes = await fetchLink({
              address: `masters/projectSchedule?taskId=${taskId}`,
              method: "GET",
              bypassCache: true,
            });
            if (checkSchRes?.success) {
              for (const row of extractRows(checkSchRes)) {
                createdSchId = getMatchingScheduleId(row, true);
                if (createdSchId) break;
              }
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

      if (!schToEmpMap.get(createdSchId)?.has(resolvedEmpId)) {
        const detailsRes = await fetchLink({
          address: "masters/projectScheduleEmp/create",
          method: "POST",
          bodyData: {
            Project_Id: Number(unassignedProjectId),
            Sch_Id: createdSchId,
            Task_Id: taskId,
            Emp_Ids: [resolvedEmpId],
            Invovled_Stat: 1,
            ...(dates.length > 0 ? { taskDates: dates } : {}),
          },
        });
        if (!detailsRes?.success) {
          toast.error(detailsRes?.message || "Failed to assign task to employee");
          return;
        }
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
