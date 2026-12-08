import { fetchLink } from "../../Components/customFetch";

interface ScheduleRow {
  Sch_Id?: string | number | null;
  schId?: string | number | null;
  Task_Id?: string | number | null;
  taskId?: string | number | null;
  Ticket_Id?: string | number | null;
  Schedule_Ticket_Id?: string | number | null;
  ticketId?: string | number | null;
  Schedule_Sch_No?: string | null;
  Sch_No?: string | null;
  schNo?: string | null;
  Ticket_Status?: string | null;
  ticketStatus?: string | null;
  Ticket_Subject?: string | null;
  Task_Name?: string | null;
}

interface TicketRow {
  Id?: string | number;
  id?: string | number;
  Ticket_Id?: string | number;
  TicketId?: string | number;
  Subject?: string;
  subject?: string;
  Status?: string;
  status?: string;
}

const explicitTicketId = (row?: ScheduleRow) =>
  Number(row?.Ticket_Id || row?.Schedule_Ticket_Id || row?.ticketId) || null;

export const scheduleTicketId = (row?: ScheduleRow) =>
  explicitTicketId(row) ||
  Number((row?.Schedule_Sch_No || row?.Sch_No || row?.schNo)?.match(/TCK-0*(\d+)/i)?.[1]) ||
  null;

export function matchesAssignmentSchedule(row: ScheduleRow, schedule?: ScheduleRow | null): boolean {
  if (!schedule) return false;
  const schId = Number(row.Sch_Id ?? row.schId);
  const masterSchId = Number(schedule.Sch_Id ?? schedule.schId);
  const taskId = Number(row.Task_Id ?? row.taskId);
  const scheduleTaskId = Number(schedule.Task_Id ?? schedule.taskId);
  const ticketId = scheduleTicketId(row);
  const masterTicketId = scheduleTicketId(schedule);

  return !(schId > 0 && masterSchId > 0 && schId !== masterSchId) &&
    !(taskId > 0 && scheduleTaskId > 0 && taskId !== scheduleTaskId) &&
    !(ticketId && masterTicketId && ticketId !== masterTicketId);
}

const isClosed = (status?: string | null) => String(status ?? "").trim().toLowerCase() === "closed";

export async function getScheduleTickets<T extends ScheduleRow, W extends ScheduleRow>(
  assigned: T[],
  executed: W[],
  schedules: ScheduleRow[],
  companyId?: number | null,
) {
  const scheduleById = new Map(schedules.map((row) => [Number(row.Sch_Id || row.schId), row]));
  const getMatchingSchedule = (row: ScheduleRow) => {
    const schedule = scheduleById.get(Number(row.Sch_Id));
    return matchesAssignmentSchedule(row, schedule) ? schedule : undefined;
  };
  const identify = (row: ScheduleRow) =>
    scheduleTicketId(row) || scheduleTicketId(getMatchingSchedule(row));
  const ticketIds = new Set([...assigned, ...executed].map(identify).filter(Boolean));
  const tickets = new Map<number, TicketRow>();
  const closedIds = new Set<number>();
  if (ticketIds.size > 0) {
    const query = new URLSearchParams({ isAdmin: "true" });
    if (companyId) query.set("companyId", String(companyId));
    const response = await fetchLink<TicketRow>({
      address: `masters/tickets?${query}`,
      method: "GET",
      bypassCache: true,
      ...(companyId ? { autoHeaders: true, headers: { Db: String(companyId) } } : {}),
    }).catch(() => null);
    if (response?.success && Array.isArray(response.data)) {
      for (const ticket of response.data) {
        const id = Number(ticket.Id || ticket.id || ticket.TicketId || ticket.Ticket_Id);
        if (!ticketIds.has(id)) continue;
        tickets.set(id, ticket);
        if (isClosed(ticket.Status || ticket.status)) closedIds.add(id);
      }
    }
  }

  const enrich = <R extends ScheduleRow>(row: R) => {
    const id = identify(row);
    if (!id) return row;
    const schedule = getMatchingSchedule(row);
    const ticket = tickets.get(id);
    const rowStatus = row.Ticket_Status || row.ticketStatus;
    const scheduleStatus = scheduleTicketId(schedule) === id
      ? schedule?.Ticket_Status || schedule?.ticketStatus
      : undefined;
    const subject = (ticket?.Subject || ticket?.subject)?.trim() ||
      (scheduleTicketId(schedule) === id ? schedule?.Ticket_Subject : undefined) ||
      row.Ticket_Subject;
    return {
      ...row,
      Ticket_Id: id,
      Ticket_Subject: subject,
      Ticket_Status: closedIds.has(id) || isClosed(rowStatus) || isClosed(scheduleStatus)
        ? "Closed"
        : ticket?.Status || ticket?.status || scheduleStatus || rowStatus,
      Task_Name: subject || row.Task_Name,
    };
  };
  return { assigned: assigned.map(enrich), executed: executed.map(enrich) };
}
