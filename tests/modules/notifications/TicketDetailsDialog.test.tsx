import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import TicketDetailsDialog, { type TicketDetailsData } from '../../../src/modules/notifications/TicketDetailsDialog';
import { renderWithProviders } from '../../../src/test/test-utils';
import { fetchLink } from '../../../src/Components/customFetch';

vi.mock('../../../src/Components/customFetch', () => ({
  fetchLink: vi.fn().mockResolvedValue({ success: true, data: [] }),
}));

vi.mock('../../../src/modules/Master/Projects/Projects.api', () => ({
  getProjectMaster: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../src/modules/Master/Tasktype/TaskType.api', () => ({
  getTaskTypesByProject: vi.fn().mockResolvedValue([]),
  gettasktype: vi.fn().mockResolvedValue([
    { Task_Type_Id: 99, Task_Type: 'UN ASSIGNED WORK', Project_Id: 11 },
    { Task_Type_Id: 20, Task_Type: 'UN ASSIGNED WORK', Project_Id: 10, Project_Name: 'UN ASSIGNED WORK', Stage_Id: null, Status: 1 },
  ]),
}));

describe('TicketDetailsDialog Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  const sampleTicket: TicketDetailsData = {
    id: 'ticket-1',
    ticketCode: 'TCK-1001',
    subject: 'Server Maintenance Notice',
    customer: 'Acme Corp',
    priority: 'High',
    status: 'Open',
    description: 'Scheduled server maintenance for Sunday midnight.',
    involvedUserName: 'Jane Staff',
  };

  it('renders ticket details when open', () => {
    const onCloseMock = vi.fn();
    renderWithProviders(
      <TicketDetailsDialog
        open={true}
        onClose={onCloseMock}
        ticket={sampleTicket}
      />
    );

    expect(screen.getByText('Server Maintenance Notice')).toBeInTheDocument();
    expect(screen.getByText('TCK-1001')).toBeInTheDocument();
    expect(screen.getByText(/scheduled server maintenance/i)).toBeInTheDocument();
    expect(screen.getByText('INVOLVED USER')).toBeInTheDocument();
    expect(screen.getByText('Jane Staff')).toBeInTheDocument();
  });

  it('creates a separate task and schedule when a second employee confirms the same ticket', async () => {
    const schedules: Array<Record<string, unknown>> = [
      {
        Sch_Id: 501,
        Ticket_Id: 101,
        Task_Id: 300,
        Sch_No: `SCH-${new Date().getFullYear()}-TCK-0101`,
        Sch_Status: 1,
      },
    ];
    const scheduleEmps: Array<Record<string, unknown>> = [{ Sch_Id: 501, Emp_Id: 45 }];

    vi.mocked(fetchLink).mockImplementation((async ({ address, method, bodyData }: { address: string; method?: string; bodyData?: Record<string, unknown> }) => {
      if (String(address) === 'masters/tasks/' && method === 'POST') {
        expect(bodyData?.Task_Name).toBe('Multi Employee Ticket');
        return { success: true, data: { Task_Id: 302 } };
      }
      if (address === 'masters/employees' && method === 'GET') {
        return { success: true, data: [{ User_Mgt_Id: 1, Emp_Id: 46 }] };
      }
      if (String(address).startsWith('masters/projectSchedule/') && method === 'GET') {
        return { success: true, data: { data: schedules } };
      }
      if (String(address) === 'masters/projectScheduleEmp/list' && method === 'GET') {
        return { success: true, data: scheduleEmps };
      }
      if (String(address).startsWith('masters/ticketTasks?') && method === 'GET') {
        return { success: true, data: [{ Ticket_Id: 101, Employee_Involved_Id: 46, Task_Id: 298 }] };
      }
      if (String(address) === 'masters/projectSchedule/' && method === 'POST') {
        schedules.push({ Sch_Id: 502, Task_Id: 302, Ticket_Id: 101, Sch_No: `${String(bodyData?.Sch_No).slice(0, 35)}-502` });
        return { success: true, data: { Sch_Id: 501, Task_Id: 300, Ticket_Id: 101 } };
      }
      if (String(address) === 'masters/projectSchedule?taskId=302' && method === 'GET') {
        return { success: true, data: { data: schedules } };
      }
      return { success: true, data: [] };
    }) as typeof fetchLink);

    const onCloseMock = vi.fn();
    const onConfirmSuccessMock = vi.fn();
    const today = new Date().toLocaleDateString('sv-SE');
    const later = new Date();
    later.setDate(later.getDate() + 2);
    const dueDate = later.toLocaleDateString('sv-SE');
    const secondEmpTicket: TicketDetailsData = {
      id: '101',
      ticketId: '101',
      Ticket_Id: 101,
      ticketCode: 'TCK-0101',
      subject: 'Multi Employee Ticket',
      status: 'in progress',
      description: 'Needs a separate schedule for each employee',
      rawEstSchStartDate: dueDate + 'T12:00:00',
      rawEstSchEndDate: dueDate + 'T12:00:00',
      confirmUserId: '1',
      isRead: true,
    };

    renderWithProviders(
      <TicketDetailsDialog
        open={true}
        onClose={onCloseMock}
        ticket={secondEmpTicket}
        onConfirmSuccess={onConfirmSuccessMock}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^Confirm$/i }));

    await waitFor(() => {
      expect(onConfirmSuccessMock).toHaveBeenCalledTimes(1);
    });

    const createScheduleCall = vi
      .mocked(fetchLink)
      .mock.calls.find(
        ([arg]) => arg.address === 'masters/projectSchedule/' && arg.method === 'POST'
      );
    expect(createScheduleCall?.[0].bodyData).toMatchObject({
      Sch_No: `SCH-${new Date().getFullYear()}-TCK-0101-E46`,
      Ticket_Id: 101,
      Task_Id: 302,
    });

    const assignEmpCall = vi
      .mocked(fetchLink)
      .mock.calls.find(
        ([arg]) => arg.address === 'masters/projectScheduleEmp/create' && arg.method === 'POST'
      );
    expect(assignEmpCall).toBeDefined();
    expect(assignEmpCall?.[0].bodyData).toMatchObject({ Sch_Id: 502, Task_Id: 302, Emp_Ids: [46] });
    expect(fetchLink).toHaveBeenCalledWith(expect.objectContaining({
      address: 'masters/ticketTasks',
      method: 'POST',
      bodyData: expect.objectContaining({ Ticket_Id: 101, Task_Id: 302, Employee_Involved_Id: 46 }),
    }));
    expect((assignEmpCall![0].bodyData as { taskDates: string[] }).taskDates[0]).toBe(today);
    expect(vi.mocked(fetchLink).mock.calls.some(
      ([arg]) => arg.address === 'masters/ticketTasks/getEmpId/1'
    )).toBe(false);
    expect(vi.mocked(fetchLink).mock.calls.some(
      ([arg]) => String(arg.address).startsWith('masters/projectSchedule/') && arg.method === 'PUT'
    )).toBe(false);
  });

  it('creates only one schedule row when confirming a new ticket for the first time', async () => {
    const schedules: Array<Record<string, unknown>> = [{
      Sch_Id: 500,
      Ticket_Id: 201,
      Task_Id: 299,
      Sch_No: `SCH-${new Date().getFullYear()}-TCK-0202-E46`,
    }];

    vi.mocked(fetchLink).mockImplementation((async ({ address, method, bodyData }: { address: string; method?: string; bodyData?: Record<string, unknown> }) => {
      if (String(address) === 'masters/tasks/' && method === 'POST') {
        expect(bodyData?.Created_By).toBe(1);
        expect(bodyData?.Task_Name).toBe('Single Schedule Ticket');
        return { success: true, data: { insertId: 301 } };
      }
      if (address === 'masters/employees' && method === 'GET') {
        return { success: true, data: [{ User_Mgt_Id: 1, Emp_Id: 46 }] };
      }
      if (String(address).startsWith('masters/projectSchedule/') && method === 'GET') {
        return { success: true, data: { data: schedules } };
      }
      if (String(address) === 'masters/projectScheduleEmp/list' && method === 'GET') {
        return { success: true, data: [] };
      }
      if (String(address) === 'masters/projectSchedule/' && method === 'POST') {
        schedules.push({ Sch_Id: 601, Ticket_Id: 202, Task_Id: 301, Sch_No: `${String(bodyData?.Sch_No).slice(0, 35)}-601` });
        return { success: true, data: { Sch_Id: 601 } };
      }
      if (String(address) === 'masters/projectSchedule?taskId=301' && method === 'GET') {
        return { success: true, data: { data: schedules } };
      }
      return { success: true, data: [] };
    }) as unknown as typeof fetchLink);

    const onCloseMock = vi.fn();
    const onConfirmSuccessMock = vi.fn();
    const today = new Date().toLocaleDateString('sv-SE');
    const later = new Date();
    later.setDate(later.getDate() + 2);
    const dueDate = later.toLocaleDateString('sv-SE');
    const newTicket: TicketDetailsData = {
      id: '202',
      ticketId: '202',
      Ticket_Id: 202,
      ticketCode: 'TCK-0202',
      subject: 'Single Schedule Ticket',
      status: 'Assigned',
      description: 'Should create exactly one schedule row',
      rawEstSchStartDate: dueDate + 'T12:00:00',
      rawEstSchEndDate: dueDate + 'T12:00:00',
      confirmUserId: '1',
      isRead: false,
    };

    renderWithProviders(
      <TicketDetailsDialog
        open={true}
        onClose={onCloseMock}
        ticket={newTicket}
        onConfirmSuccess={onConfirmSuccessMock}
      />
    );

    const confirmBtn = screen.getByRole('button', { name: /^Confirm$/i });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn); // Rapid double-click must not create a duplicate schedule

    await waitFor(() => {
      expect(onConfirmSuccessMock).toHaveBeenCalledTimes(1);
    });

    const createScheduleCalls = vi
      .mocked(fetchLink)
      .mock.calls.filter(
        ([arg]) => arg.address === 'masters/projectSchedule/' && arg.method === 'POST'
      );
    expect(createScheduleCalls).toHaveLength(1);
    expect(createScheduleCalls[0][0].bodyData).toMatchObject({
      Sch_No: `SCH-${new Date().getFullYear()}-TCK-0202-E46`,
      Project_Id: 10,
      Task_Type_Id: 20,
      Task_Id: 301,
      Ticket_Id: 202,
      Sch_Start_Date: today,
      Sch_End_Date: dueDate,
    });
    expect(fetchLink).toHaveBeenCalledWith(expect.objectContaining({
      address: 'masters/projectScheduleEmp/create',
      bodyData: expect.objectContaining({ Sch_Id: 601, Task_Id: 301, Emp_Ids: [46] }),
    }));
  });
});
