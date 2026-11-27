import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import TodayTaskDialog from '../../../src/modules/workMaster/TodayTaskDialog';
import { renderWithProviders } from '../../../src/test/test-utils';
import { fetchLink } from '../../../src/Components/customFetch';

vi.mock('../../../src/Components/customFetch', () => ({
  fetchLink: vi.fn().mockResolvedValue({
    success: true,
    data: [],
  }),
}));

describe('TodayTaskDialog Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('renders dialog when open is true', () => {
    const onCloseMock = vi.fn();
    renderWithProviders(
      <TodayTaskDialog
        open={true}
        onClose={onCloseMock}
        selectedPlan={{
          Task_Name: 'Database Backup',
          Project_Name: 'ERP System',
        }}
      />
    );

    expect(screen.getByText('Work Timer')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Database Backup')).toBeInTheDocument();
  });

  it('marks the 1st schedule completed without closing the ticket when the 2nd schedule is still open', async () => {
    localStorage.setItem('Emp_Id', '45');
    const onSuccessMock = vi.fn();
    const onCloseMock = vi.fn();

    vi.mocked(fetchLink).mockImplementation((async ({ address, method }: { address: string; method?: string }) => {
      if (String(address).startsWith('masters/tickets/by-task')) {
        return {
          success: true,
          data: {
            isTicketSchedule: true,
            Ticket_Id: 101,
            Status: 'in progress',
            Employees: [{ Employee_Involved_Id: 45 }, { Employee_Involved_Id: 46 }],
          },
        };
      }
      if (String(address).startsWith('masters/projectSchedule/?page=1') && method === 'GET') {
        return {
          success: true,
          data: {
            data: [
              { Sch_Id: 501, Ticket_Id: 101, Sch_No: 'SCH-2026-TCK-0101', Sch_Status: 1 },
              { Sch_Id: 502, Ticket_Id: 101, Sch_No: 'SCH-2026-TCK-0101-E46', Sch_Status: 1 },
            ],
          },
        };
      }
      if (String(address) === 'masters/projectScheduleEmp/list' && method === 'GET') {
        return {
          success: true,
          data: [
            { Sch_Id: 501, Emp_Id: 45 },
            { Sch_Id: 502, Emp_Id: 46 },
          ],
        };
      }
      if (String(address).startsWith('masters/tickets?') && method === 'GET') {
        return {
          success: true,
          data: [
            {
              Id: 101,
              Status: 'in progress',
              Employees: [{ Employee_Involved_Id: 45 }, { Employee_Involved_Id: 46 }],
            },
          ],
        };
      }
      return { success: true, data: [] };
    }) as typeof fetchLink);

    renderWithProviders(
      <TodayTaskDialog
        open={true}
        onClose={onCloseMock}
        onSuccess={onSuccessMock}
        selectedPlan={{
          Sch_Id: 501,
          Task_Id: 300,
          Task_Name: 'Multi Employee Ticket',
          Schedule_Sch_No: 'SCH-2026-TCK-0101',
          Schedule_Task_Sch_Timer_Based: 0,
        }}
      />
    );

    expect(await screen.findByText('Ticket Status')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Describe the work done...'), {
      target: { value: 'First employee finished part 1' },
    });

    const selects = screen.getAllByRole('combobox');
    // Work Status -> Completed
    fireEvent.mouseDown(selects[0]);
    fireEvent.click(await screen.findByRole('option', { name: 'Completed' }));
    // Ticket Status -> Closed (attempting to close)
    fireEvent.mouseDown(selects[1]);
    fireEvent.click(await screen.findByRole('option', { name: 'Closed' }));

    fireEvent.click(screen.getByRole('button', { name: /Create Work/i }));

    await waitFor(() => {
      expect(onSuccessMock).toHaveBeenCalledTimes(1);
    });

    // Schedule 501 IS marked completed (status: 3)
    const patchSchCall = vi
      .mocked(fetchLink)
      .mock.calls.find(([arg]) => arg.address === 'masters/projectSchedule/501/status');
    expect(patchSchCall).toBeDefined();
    expect((patchSchCall![0].bodyData as Record<string, unknown>).status).toBe(3);

    // Ticket is NOT closed yet because Schedule 502 is still open
    const ticketPutCall = vi
      .mocked(fetchLink)
      .mock.calls.find(([arg]) => arg.address === 'masters/tickets' && arg.method === 'PUT');
    expect(ticketPutCall).toBeDefined();
    expect((ticketPutCall![0].bodyData as Record<string, unknown>).Status).toBe('in progress');
  });

  it('closes the ticket once the 2nd schedule is also completed', async () => {
    localStorage.setItem('Emp_Id', '46');
    const onSuccessMock = vi.fn();
    const onCloseMock = vi.fn();

    vi.mocked(fetchLink).mockImplementation((async ({ address, method }: { address: string; method?: string }) => {
      if (String(address).startsWith('masters/tickets/by-task')) {
        return {
          success: true,
          data: {
            isTicketSchedule: true,
            Ticket_Id: 101,
            Status: 'in progress',
            Employees: [{ Employee_Involved_Id: 45 }, { Employee_Involved_Id: 46 }],
          },
        };
      }
      if (String(address).startsWith('masters/projectSchedule/?page=1') && method === 'GET') {
        return {
          success: true,
          data: {
            data: [
              { Sch_Id: 501, Ticket_Id: 101, Sch_No: 'SCH-2026-TCK-0101', Sch_Status: 3 },
              { Sch_Id: 502, Ticket_Id: 101, Sch_No: 'SCH-2026-TCK-0101-E46', Sch_Status: 1 },
            ],
          },
        };
      }
      if (String(address) === 'masters/projectScheduleEmp/list' && method === 'GET') {
        return {
          success: true,
          data: [
            { Sch_Id: 501, Emp_Id: 45 },
            { Sch_Id: 502, Emp_Id: 46 },
          ],
        };
      }
      if (String(address).startsWith('masters/tickets?') && method === 'GET') {
        return {
          success: true,
          data: [
            {
              Id: 101,
              Status: 'in progress',
              Employees: [{ Employee_Involved_Id: 45 }, { Employee_Involved_Id: 46 }],
            },
          ],
        };
      }
      return { success: true, data: [] };
    }) as typeof fetchLink);

    renderWithProviders(
      <TodayTaskDialog
        open={true}
        onClose={onCloseMock}
        onSuccess={onSuccessMock}
        selectedPlan={{
          Sch_Id: 502,
          Task_Id: 300,
          Task_Name: 'Multi Employee Ticket',
          Schedule_Sch_No: 'SCH-2026-TCK-0101-E46',
          Schedule_Task_Sch_Timer_Based: 0,
        }}
      />
    );

    expect(await screen.findByText('Ticket Status')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Describe the work done...'), {
      target: { value: 'Second employee finished part 2' },
    });

    const selects = screen.getAllByRole('combobox');
    // Work Status -> Completed (even without manually changing Ticket Status dropdown to Closed)
    fireEvent.mouseDown(selects[0]);
    fireEvent.click(await screen.findByRole('option', { name: 'Completed' }));

    fireEvent.click(screen.getByRole('button', { name: /Create Work/i }));

    await waitFor(() => {
      expect(onSuccessMock).toHaveBeenCalledTimes(1);
    });

    // Schedule 502 IS marked completed (status: 3)
    const patchSchCall = vi
      .mocked(fetchLink)
      .mock.calls.find(([arg]) => arg.address === 'masters/projectSchedule/502/status');
    expect(patchSchCall).toBeDefined();
    expect((patchSchCall![0].bodyData as Record<string, unknown>).status).toBe(3);

    // Ticket IS closed now that both schedules are completed
    const ticketPutCall = vi
      .mocked(fetchLink)
      .mock.calls.find(([arg]) => arg.address === 'masters/tickets' && arg.method === 'PUT');
    expect(ticketPutCall).toBeDefined();
    expect((ticketPutCall![0].bodyData as Record<string, unknown>).Status).toBe('Closed');
  });
});
