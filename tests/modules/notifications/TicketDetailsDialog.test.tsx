import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import TicketDetailsDialog, { type TicketDetailsData } from '../../../src/modules/notifications/TicketDetailsDialog';
import { renderWithProviders } from '../../../src/test/test-utils';
import { fetchLink } from '../../../src/Components/customFetch';

vi.mock('../../../src/Components/customFetch', () => ({
  fetchLink: vi.fn().mockResolvedValue({ success: true, data: [] }),
}));

vi.mock('../../../src/modules/Master/Projects/Projects.api', () => ({
  getProjectMaster: vi.fn().mockResolvedValue([{ Project_Id: 10, Project_Name: 'UN ASSIGNED WORK' }]),
}));

vi.mock('../../../src/modules/Master/Tasktype/TaskType.api', () => ({
  getTaskTypesByProject: vi.fn().mockResolvedValue([{ Task_Type_Id: 20 }]),
  gettasktype: vi.fn().mockResolvedValue([{ Task_Type_Id: 20, Status: 1 }]),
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

  it('creates a separate schedule for the 2nd employee when confirming the same ticket', async () => {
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
      if (String(address) === 'masters/tasks' && method === 'POST') {
        return { success: true, data: { Task_Id: 300 } };
      }
      if (String(address).startsWith('masters/ticketTasks/getEmpId/263')) {
        return { success: true, data: [{ Emp_Id: 46 }] };
      }
      if (String(address).startsWith('masters/projectSchedule/') && method === 'GET') {
        return { success: true, data: { data: schedules } };
      }
      if (String(address) === 'masters/projectScheduleEmp/list' && method === 'GET') {
        return { success: true, data: scheduleEmps };
      }
      if (String(address) === 'masters/projectSchedule/' && method === 'POST') {
        return { success: true, data: { Sch_Id: 502, Sch_No: bodyData?.Sch_No } };
      }
      return { success: true, data: [] };
    }) as typeof fetchLink);

    const onCloseMock = vi.fn();
    const onConfirmSuccessMock = vi.fn();
    const secondEmpTicket: TicketDetailsData = {
      id: '101',
      ticketId: '101',
      Ticket_Id: 101,
      ticketCode: 'TCK-0101',
      subject: 'Multi Employee Ticket',
      status: 'in progress',
      description: 'Needs two separate schedules',
      confirmUserId: '263',
      confirmEmpId: 46,
      isRead: false,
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
    expect(createScheduleCall).toBeDefined();
    expect((createScheduleCall![0].bodyData as Record<string, unknown>).Sch_No).toBe(
      `SCH-${new Date().getFullYear()}-TCK-0101-E46`
    );
    expect((createScheduleCall![0].bodyData as Record<string, unknown>).Ticket_Id).toBe(101);

    const assignEmpCall = vi
      .mocked(fetchLink)
      .mock.calls.find(
        ([arg]) => arg.address === 'masters/projectScheduleEmp/create' && arg.method === 'POST'
      );
    expect(assignEmpCall).toBeDefined();
    expect((assignEmpCall![0].bodyData as Record<string, unknown>).Sch_Id).toBe(502);
    expect((assignEmpCall![0].bodyData as Record<string, unknown>).Emp_Ids).toEqual([46]);
  });
});
