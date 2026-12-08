import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { LeaveDialog } from '../../../../src/modules/Master/Leave/Leavemasterdialog';
import { renderWithProviders } from '../../../../src/test/test-utils';

describe('LeaveDialog Component', () => {
  it('renders apply leave dialog in form mode', () => {
    const onCloseMock = vi.fn();
    const onSubmitMock = vi.fn();

    renderWithProviders(
      <LeaveDialog
        open={true}
        onClose={onCloseMock}
        onSubmit={onSubmitMock}
        mode="form"
        formState={{
          kind: 'Leave',
          employeeApply: { EmpId: 1, Name: 'John Tech' },
          fromDate: '2026-06-01',
          toDate: '2026-06-02',
          session: 'Full',
          noOfDays: 2,
          fromTime: '10:00',
          toTime: '11:00',
          leaveType: { Id: 1, LeaveType: 'Sick Leave' },
          selectedDepartment: { value: 1, label: 'Engineering' },
          selectedInCharge: { value: 1, label: 'Manager' },
          reason: 'Family emergency',
          status: 'Pending',
          approverReason: '',
        }}
      />
    );

    expect(screen.getByText('Apply leave')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Leave' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Short-time permission' })).toBeInTheDocument();
  });

  it('renders permission dialog when kind is Permission', () => {
    renderWithProviders(
      <LeaveDialog
        open={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        mode="form"
        formState={{
          kind: 'Permission',
          employeeApply: { EmpId: 1, Name: 'John Tech' },
          fromDate: '2026-06-01',
          toDate: '2026-06-01',
          session: 'Full',
          noOfDays: 1,
          fromTime: '10:00',
          toTime: '11:30',
          leaveType: null,
          selectedDepartment: { value: 1, label: 'Engineering' },
          selectedInCharge: { value: 1, label: 'Manager' },
          reason: 'Bank work',
          status: 'Pending',
          approverReason: '',
        }}
      />
    );

    expect(screen.getByText('Request permission')).toBeInTheDocument();
    expect(screen.getByText(/Duration: 1 hr 30 min/i)).toBeInTheDocument();
  });
});
