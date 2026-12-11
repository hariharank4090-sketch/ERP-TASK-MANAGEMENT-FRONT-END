import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import LeaveMasterPage from '../../../../src/modules/Master/Leave/Leavemaster';
import { getLeaveList, getAssignedLeaveList, getCachedAssignedRecords, getEmployeeDropdown, getDepartmentDropdown } from '../../../../src/modules/Master/Leave/Leavemaster.api';
import { mockUser, renderWithProviders } from '../../../../src/test/test-utils';
import { getLocalIsoDate, type LeaveRecord } from '../../../../src/modules/Master/Leave/Variables ';

vi.mock('../../../../src/modules/Master/Leave/Leavemaster.api', () => ({
  getLeaveList: vi.fn().mockResolvedValue([]),
  getAssignedLeaveList: vi.fn().mockResolvedValue([]),
  createLeave: vi.fn().mockResolvedValue(true),
  updateLeave: vi.fn().mockResolvedValue(true),
  deleteLeaveRecord: vi.fn().mockResolvedValue(true),
  getEmployeeDropdown: vi.fn().mockResolvedValue([]),
  getLeaveTypeDropdown: vi.fn().mockResolvedValue([]),
  getDepartmentDropdown: vi.fn().mockResolvedValue([]),
  getDeletedLeaveNotes: vi.fn().mockReturnValue([]),
  addDeletedLeaveNote: vi.fn(),
  dismissDeletedLeaveNote: vi.fn(),
  markLeaveNoticeSeen: vi.fn().mockResolvedValue(true),
  getCachedAssignedRecords: vi.fn().mockReturnValue([]),
}));

describe('LeaveMasterPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders admin screen with all employee records and apply button', async () => {
    renderWithProviders(
      <LeaveMasterPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText('All employee records')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /\+ apply/i })).toBeInTheDocument();
      expect(screen.queryByText('Approved', { selector: 'small' })).not.toBeInTheDocument();
      expect(screen.getByText('Leave', { selector: 'small' })).toBeInTheDocument();
      expect(screen.getByText('Permission', { selector: 'small' })).toBeInTheDocument();
      expect(screen.queryByText('Waiting for approval')).not.toBeInTheDocument();
      expect(screen.queryByText('Away today')).not.toBeInTheDocument();
    });
  });

  it('loads the admin records without an employee restriction', async () => {
    renderWithProviders(
      <LeaveMasterPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />
    );
    await waitFor(() => expect(getLeaveList).toHaveBeenCalledWith({}));
  });

  it('lists only the department of the employee selected in the leave form', async () => {
    vi.mocked(getEmployeeDropdown).mockResolvedValueOnce([
      { value: 25, label: 'Test Employee', userTypeId: 3, dept: 'Sales' },
      { value: 26, label: 'Second Employee', userTypeId: 3, dept: 'ENG' },
    ]);
    vi.mocked(getDepartmentDropdown).mockResolvedValueOnce([
      { value: 'SALES', label: 'Sales' },
      { value: 'ENG', label: 'Engineering' },
    ]);
    renderWithProviders(
      <LeaveMasterPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />
    );

    fireEvent.click(await screen.findByRole('button', { name: /\+ apply/i }));
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.mouseDown(await dialog.findByText('Select Employee'));
    fireEvent.click(await screen.findByRole('option', { name: 'Second Employee' }));
    fireEvent.mouseDown(await dialog.findByText('Engineering'));

    expect(await screen.findByRole('option', { name: 'Engineering' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Sales' })).not.toBeInTheDocument();
  });

  it.each([1, 3])('applies the default and selected date ranges for role %i', async (role) => {
    const today = new Date();
    const dateAtOffset = (days: number) => {
      const date = new Date(today);
      date.setDate(date.getDate() + days);
      return getLocalIsoDate(date);
    };
    const records: LeaveRecord[] =
      [
        { Id: 1, Reason: 'Default range start', FromDate: dateAtOffset(-10), ToDate: dateAtOffset(-10) },
        { Id: 2, Reason: 'Overlapping older leave', FromDate: dateAtOffset(-14), ToDate: dateAtOffset(-12) },
        { Id: 4, Kind: 'Permission' as const, Reason: 'Older permission', FromDate: dateAtOffset(-13), ToDate: dateAtOffset(-13) },
        { Id: 3, Reason: 'Future leave', FromDate: dateAtOffset(1), ToDate: dateAtOffset(1) },
      ].map((entry) => ({
        ...entry,
        User_Id: mockUser.Global_User_ID,
        Session: 'Full',
        NoOfDays: 1,
        LeaveType_Id: 1,
        Department: 'SALES',
        InCharge: null,
        Created_By: mockUser.Global_User_ID,
        Approved_By: null,
        Approver_Reason: '',
        Status: 'Pending',
      }));
    vi.mocked(getLeaveList).mockResolvedValueOnce(records);
    renderWithProviders(
      <LeaveMasterPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />,
      { user: { ...mockUser, UserTypeId: role } },
    );

    expect(await screen.findByText('Default range start')).toBeInTheDocument();
    expect(screen.queryByText('Leave 1 · Permission 0')).not.toBeInTheDocument();
    expect(screen.queryByText('Overlapping older leave')).not.toBeInTheDocument();
    expect(screen.queryByText('Future leave')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open filter options' }));
    const from = screen.getByLabelText('From date');
    const to = screen.getByLabelText('To date');
    expect(from).toHaveValue(dateAtOffset(-10));
    expect(to).toHaveValue(dateAtOffset(0));
    fireEvent.change(from, { target: { value: dateAtOffset(-13) } });
    fireEvent.change(to, { target: { value: dateAtOffset(-13) } });
    expect(screen.getByText('Default range start')).toBeInTheDocument();

    const drawer = from.closest('.MuiDrawer-paper') as HTMLElement;
    fireEvent.click(within(drawer).getByRole('button', { name: /^apply$/i }));
    expect(await screen.findByText('Overlapping older leave')).toBeInTheDocument();
    expect(screen.queryByText('Default range start')).not.toBeInTheDocument();

    vi.mocked(getLeaveList).mockResolvedValueOnce(records);
    fireEvent.click(await screen.findByRole('button', { name: 'Reset Filters & Refresh' }));
    await waitFor(() => expect(getLeaveList).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Default range start')).toBeInTheDocument();
    expect(screen.queryByText('Overlapping older leave')).not.toBeInTheDocument();
  });

  it('renders employee screen for role 3 with assigned in-charge rows and without calling approve-data', async () => {
    const todayIso = new Date().toISOString().split('T')[0];
    vi.mocked(getLeaveList).mockResolvedValueOnce([
      {
        Id: 99,
        Kind: 'Leave',
        User_Id: 10,
        FromDate: todayIso,
        ToDate: todayIso,
        Session: 'Full',
        NoOfDays: 1,
        LeaveType_Id: 1,
        Department: 'SALES',
        InCharge: 42,
        InChargeNew: 42,
        Reason: 'Medical checkup',
        Created_By: 10,
        Approved_By: null,
        Approver_Reason: '',
        Status: 'Pending',
      },
    ]);

    renderWithProviders(
      <LeaveMasterPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />,
      { user: { ...mockUser, Global_User_ID: 42, Local_User_ID: 7, UserTypeId: 3, Name: 'Asha Kumar' } }
    );
    await waitFor(() => {
      expect(getLeaveList).toHaveBeenCalledWith({});
      expect(screen.getByText('Hello, Asha Kumar')).toBeInTheDocument();
      expect(screen.getByText('My requests')).toBeInTheDocument();
      const progressCell = screen.getByText('In-Charge changed to Asha Kumar').closest('td')!;
      expect(within(progressCell).getByText('You are In-Charge')).toBeInTheDocument();
      expect(screen.getByText('Medical checkup')).toBeInTheDocument();
      expect(screen.getByText('Leave', { selector: 'small' }).parentElement?.querySelector('b')).toHaveTextContent('0');
      expect(screen.getByText('Permission', { selector: 'small' })).toBeInTheDocument();
      expect(screen.queryByText('Approved', { selector: 'small' })).not.toBeInTheDocument();
      expect(screen.queryByText('Rejected', { selector: 'small' })).not.toBeInTheDocument();
    });
    expect(getAssignedLeaveList).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^apply$/i })).toBeInTheDocument();
  });

  it('does not list a cached assignment missing from the backend response', async () => {
    const todayIso = new Date().toISOString().split('T')[0];
    vi.mocked(getLeaveList).mockResolvedValueOnce([]);
    vi.mocked(getCachedAssignedRecords).mockReturnValueOnce([
      {
        Id: 105,
        Kind: 'Leave',
        User_Id: 11,
        FromDate: todayIso,
        ToDate: todayIso,
        Session: 'Full',
        NoOfDays: 1,
        LeaveType_Id: 1,
        Department: 'STORE',
        InCharge: 262,
        Reason: 'Reassigned in-charge request',
        Created_By: 11,
        Approved_By: null,
        Approver_Reason: '',
        Status: 'Pending',
      },
    ]);

    renderWithProviders(
      <LeaveMasterPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />,
      { user: { ...mockUser, Global_User_ID: 262, UserTypeId: 3, Name: 'New InCharge' } }
    );
    expect(await screen.findByText('You have no requests for these filters. Use Apply to create one.')).toBeInTheDocument();
    expect(screen.queryByText('Reassigned in-charge request')).not.toBeInTheDocument();
  });

  it('loads assigned in-charge records for role 2 users', async () => {
    renderWithProviders(
      <LeaveMasterPage loading={false} loadingOn={vi.fn()} loadingOff={vi.fn()} />,
      { user: { ...mockUser, Global_User_ID: 25, UserTypeId: 2, Name: 'Team Lead' } }
    );
    await waitFor(() => {
      expect(getLeaveList).toHaveBeenCalledWith({});
      expect(getAssignedLeaveList).toHaveBeenCalledWith(25);
    });
  });
});
