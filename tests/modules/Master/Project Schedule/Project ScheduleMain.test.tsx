import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import ProjectScheduleMainPage from '../../../../src/modules/Master/Project Schedule/Project ScheduleMain';
import { renderWithProviders } from '../../../../src/test/test-utils';

vi.mock('../../../../src/modules/Master/Project Schedule/Project Schedule.api', () => ({
  getprojectschedule: vi.fn().mockResolvedValue({
    success: true,
    data: [
      { schId: 3, schNo: 'SCH-2026-TCK-0042-E7-3', Ticket_Id: 42 },
      { schId: 2, schNo: 'SCH-2026-TCK-0042-E7-2' },
      { schId: 1, schNo: 'SCH-2026-001' },
    ],
  }),
  createprojectschedule: vi.fn().mockResolvedValue({ success: true }),
  updateprojectschedule: vi.fn().mockResolvedValue({ success: true }),
  deleteprojectschedule: vi.fn().mockResolvedValue({ success: true }),
  getprojectDropdown: vi.fn().mockResolvedValue([]),
  gettaskDropdown: vi.fn().mockResolvedValue([]),
  gettaskTypeDropdown: vi.fn().mockResolvedValue([]),
  getschedulePlanDropdown: vi.fn().mockResolvedValue([]),
  getScheduleExtensions: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../../src/modules/Master/Projects/Projects.api', () => ({
  getProjectMaster: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../../src/modules/Dashboard/All.api', () => ({
  getTaskDropdown: vi.fn().mockResolvedValue([]),
  getEmployeeDropdown: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../../src/modules/Reports/executionReports/ExecutionReports.api', () => ({
  getProjectScheduleEmpWithStaffNames: vi.fn().mockResolvedValue([]),
}));

describe('ProjectScheduleMainPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders project schedules page with data table', async () => {
    renderWithProviders(
      <ProjectScheduleMainPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText('Project Schedule Master')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /add schedule/i })).toBeInTheDocument();
    });
    expect(await screen.findByText('SCH-2026-TCK-0042-E7-3')).toBeInTheDocument();
    expect(screen.queryByText('SCH-2026-TCK-0042-E7-2')).not.toBeInTheDocument();
    expect(screen.getByText('SCH-2026-001')).toBeInTheDocument();
  });
});
