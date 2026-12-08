import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import TaskMainPage from '../../../../src/modules/Master/Task/TaskMain';
import { getTask, getTaskSchedules } from '../../../../src/modules/Master/Task/Task.api';
import { getprojectschedule } from '../../../../src/modules/Master/Project Schedule/Project Schedule.api';
import { renderWithProviders } from '../../../../src/test/test-utils';

vi.mock('../../../../src/modules/Master/Task/Task.api', () => ({
  getTask: vi.fn().mockResolvedValue([]),
  createTask: vi.fn().mockResolvedValue({ success: true }),
  updateTask: vi.fn().mockResolvedValue({ success: true }),
  deleteTask: vi.fn().mockResolvedValue({ success: true }),
  getProjectDropdown: vi.fn().mockResolvedValue([]),
  getParameterDropdown: vi.fn().mockResolvedValue([]),
  getTaskSchedules: vi.fn().mockResolvedValue([]),
  getAllTaskGroups: vi.fn().mockResolvedValue([]),
  getTaskParameterDetailsByTaskId: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../../src/modules/Dashboard/All.api', () => ({
  getTaskDropdown: vi.fn().mockResolvedValue([]),
  getEmployeeDropdown: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../../src/modules/Master/Tasktype/TaskType.api', () => ({
  gettasktype: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../../src/modules/Master/Project Schedule/Project Schedule.api', () => ({
  getprojectschedule: vi.fn().mockResolvedValue({ data: [], totalPages: 1 }),
  createprojectschedule: vi.fn().mockResolvedValue({ success: true }),
  updateprojectschedule: vi.fn().mockResolvedValue({ success: true }),
  deleteprojectschedule: vi.fn().mockResolvedValue({ success: true }),
  getprojectDropdown: vi.fn().mockResolvedValue([]),
  gettaskDropdown: vi.fn().mockResolvedValue([]),
  getschedulePlanDropdown: vi.fn().mockResolvedValue([]),
  gettaskTypeDropdown: vi.fn().mockResolvedValue([]),
  getScheduleExtensions: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../../src/modules/Master/Projects/Projects.api', () => ({
  getProjectMaster: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../../src/modules/Reports/executionReports/ExecutionReports.api', () => ({
  getProjectScheduleEmpWithStaffNames: vi.fn().mockResolvedValue([]),
}));

describe('TaskMainPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders tasks page with data table and filters', async () => {
    renderWithProviders(
      <TaskMainPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText('Task Schedule Master')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /add task/i })).toBeInTheDocument();
    });
  });

  it('loads fresh tasks and all backend schedule pages on open', async () => {
    vi.mocked(getprojectschedule)
      .mockResolvedValueOnce({ data: [], totalPages: 2 })
      .mockResolvedValueOnce({ data: [], totalPages: 2 });

    renderWithProviders(
      <TaskMainPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />
    );

    await waitFor(() => expect(getprojectschedule).toHaveBeenCalledWith(
      2, 1000, 'Sch_Id', 'DESC', undefined, undefined, undefined, undefined, true,
    ));
    expect(getTask).toHaveBeenCalledWith(undefined, undefined, true);
    expect(await screen.findByText('Task Schedule Master')).toBeInTheDocument();
  });

  it('displays stored schedule details when the task endpoint returns a partial row', async () => {
    vi.mocked(getTask).mockResolvedValueOnce([
      { Task_Id: 24, Task_Name: 'Ticket task' } as Awaited<ReturnType<typeof getTask>>[number],
    ]);
    vi.mocked(getprojectschedule).mockResolvedValueOnce({
      data: [{
        schId: 50, taskId: 24, schNo: 'SCH-TCK-0024', schDate: '2026-12-08',
        schEstStartTime: '10:30', schEstEndTime: '11:30', schStatus: 3,
      } as Awaited<ReturnType<typeof getprojectschedule>>['data'][number]],
      totalPages: 1,
    });
    vi.mocked(getTaskSchedules).mockResolvedValueOnce([
      {
        Sch_Id: 50, Task_Id: 24, taskDates: [{ taskWorkDate: '2026-12-08' }],
      } as Awaited<ReturnType<typeof getTaskSchedules>>[number],
    ]);

    renderWithProviders(<TaskMainPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />);
    fireEvent.click(await screen.findByTestId('KeyboardArrowDownIcon'));
    await waitFor(() => expect(getTaskSchedules).toHaveBeenCalledWith(24, undefined, undefined, true));
    expect(await screen.findByText('SCH-TCK-0024')).toBeInTheDocument();
    expect(screen.getAllByText('10:30 AM').length).toBeGreaterThan(0);
  });
});
