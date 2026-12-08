import React from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  CircularProgress,
} from "@mui/material";
import SearchableSelect from "../../../Components/SearchableSelect";

import type {
  LeaveFormState,
  LeaveTypeDropdown,
  DepartmentDropdown,
  UserDropdown,
  EmployeeDropdown,
  LeaveDialogMode,
  ConfirmActionState,
  RequestKind,
} from "./Variables ";
import {
  SESSION_OPTIONS,
  STATUS_OPTIONS,
  fmtDate,
  fmtMin,
  minutesBetween,
  getRecordKind,
} from "./Variables ";

export interface LeaveDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: () => void;
  mode: LeaveDialogMode;
  isMgrMode?: boolean;
  isEditMode?: boolean;
  formState?: LeaveFormState;
  setFormState?: React.Dispatch<React.SetStateAction<LeaveFormState>>;
  formError?: string;
  onClearError?: () => void;
  employees?: EmployeeDropdown[];
  leaveTypeOptions?: LeaveTypeDropdown[];
  departments?: DepartmentDropdown[];
  users?: UserDropdown[];
  permUsedThisMonth?: number;
  selectedId?: number | null;
  confirmState?: ConfirmActionState | null;
  onConfirmCommentChange?: (val: string) => void;
  isLoading?: boolean;
}

const inputStyle: React.CSSProperties = {
  fontFamily: "inherit",
  fontSize: "15px",
  padding: "8px 10px",
  borderRadius: "8px",
  border: "1px solid #e2dccf",
  width: "100%",
  height: "40px",
  backgroundColor: "#ffffff",
  color: "#26221c",
  boxSizing: "border-box",
};

const disabledInputStyle: React.CSSProperties = {
  ...inputStyle,
  backgroundColor: "#e2dccf",
  opacity: 0.75,
  cursor: "not-allowed",
};

const textareaStyle: React.CSSProperties = {
  fontFamily: "inherit",
  fontSize: "15px",
  padding: "8px 10px",
  borderRadius: "8px",
  border: "1px solid #e2dccf",
  width: "100%",
  backgroundColor: "#ffffff",
  color: "#26221c",
  boxSizing: "border-box",
  resize: "vertical",
};

const labelSx = {
  display: "block",
  fontWeight: 600,
  fontSize: "0.85rem",
  mb: 0.5,
  color: "#26221c",
};

const computeDays = (fromDate: string, toDate: string, session: string): { days: number; session: string } => {
  if (!fromDate || !toDate) return { days: 0, session };
  const sameDay = fromDate === toDate;
  if (sameDay) {
    return { days: session === "Full" ? 1 : 0.5, session };
  }
  const start = new Date(`${fromDate}T00:00:00`);
  const end = new Date(`${toDate}T00:00:00`);
  const diff = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  return { days: diff, session: diff > 1 ? "Full" : session };
};

export const LeaveDialog: React.FC<LeaveDialogProps> = ({
  open,
  onClose,
  onSubmit,
  mode,
  isMgrMode = false,
  isEditMode = false,
  formState,
  setFormState,
  formError = "",
  onClearError,
  employees = [],
  leaveTypeOptions = [],
  departments = [],
  users = [],
  selectedId = null,
  confirmState = null,
  onConfirmCommentChange,
  isLoading = false,
}) => {
  const update = (partial: Partial<LeaveFormState>) => {
    if (onClearError) onClearError();
    if (setFormState) {
      setFormState((prev) => ({ ...prev, ...partial }));
    }
  };

  // ─── DELETE / CANCEL REQUEST DIALOG ─────────────────────────────────────────
  if (mode === "delete") {
    return (
      <Dialog
        open={open}
        onClose={isLoading ? undefined : onClose}
        maxWidth="xs"
        fullWidth
        PaperProps={{
          sx: { borderRadius: "12px", overflow: "hidden" },
        }}
      >
        <DialogTitle
          sx={{
            bgcolor: "#c99f65",
            color: "#ffffff",
            fontWeight: 700,
            fontSize: "1.05rem",
            py: 1.75,
            px: 2.5,
          }}
        >
          {isMgrMode ? "Confirm delete" : "Cancel request"}
        </DialogTitle>
        <DialogContent sx={{ px: 2.5, py: 2.5 }}>
          <Typography sx={{ color: "#26221c", fontSize: "0.95rem", mt: 1 }}>
            {isMgrMode
              ? "This will permanently delete this record"
              : "This will withdraw your pending request"}{" "}
            (ID {selectedId}). This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions
          sx={{ px: 2.5, py: 1.5, borderTop: "1px solid #e2dccf", gap: 1 }}
        >
          <Button
            onClick={onClose}
            variant="outlined"
            disabled={isLoading}
            sx={{
              textTransform: "none",
              fontWeight: 600,
              borderRadius: "8px",
              color: "#26221c",
              borderColor: "#e2dccf",
              "&:hover": { borderColor: "#c99f65", bgcolor: "#faf8f4" },
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={onSubmit}
            variant="contained"
            disabled={isLoading}
            sx={{
              textTransform: "none",
              fontWeight: 600,
              borderRadius: "8px",
              bgcolor: "#b3261e",
              "&:hover": { bgcolor: "#961e17" },
            }}
          >
            {isLoading ? (
              <CircularProgress size={20} color="inherit" />
            ) : isMgrMode ? (
              "Delete"
            ) : (
              "Cancel request"
            )}
          </Button>
        </DialogActions>
      </Dialog>
    );
  }

  // ─── QUICK APPROVE / REJECT CONFIRM DIALOG ──────────────────────────────────
  if (mode === "confirm" && confirmState) {
    const isApprove = confirmState.status === "Approved";
    const rec = confirmState.record;
    const recKind = getRecordKind(rec);
    const sameDates = fmtDate(rec.FromDate) === fmtDate(rec.ToDate);

    return (
      <Dialog
        open={open}
        onClose={isLoading ? undefined : onClose}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: { borderRadius: "12px", overflow: "hidden", maxWidth: "560px" },
        }}
      >
        <DialogTitle
          sx={{
            bgcolor: "#c99f65",
            color: "#ffffff",
            fontWeight: 700,
            fontSize: "1.05rem",
            py: 1.75,
            px: 2.5,
          }}
        >
          {isApprove ? "Confirm approval" : "Confirm rejection"}
        </DialogTitle>
        <DialogContent sx={{ px: 2.5, py: 2.5 }}>
          <Typography sx={{ color: "#26221c", fontSize: "0.95rem", mt: 1, mb: isApprove ? 0 : 2 }}>
            {isApprove ? "Approve" : "Reject"} the {recKind.toLowerCase()} request of{" "}
            <strong>{rec.UserName || `User #${rec.User_Id}`}</strong> (
            {fmtDate(rec.FromDate)}
            {!sameDates ? ` to ${fmtDate(rec.ToDate)}` : ""})?
          </Typography>
          {!isApprove && (
            <Box>
              <Typography component="label" htmlFor="confirmRejectReason" sx={labelSx}>
                Reason (optional)
              </Typography>
              <textarea
                id="confirmRejectReason"
                rows={2}
                value={confirmState.comment}
                onChange={(e) => onConfirmCommentChange?.(e.target.value)}
                placeholder="Add comments..."
                disabled={isLoading}
                style={textareaStyle}
              />
            </Box>
          )}
        </DialogContent>
        <DialogActions
          sx={{ px: 2.5, py: 1.5, borderTop: "1px solid #e2dccf", gap: 1 }}
        >
          <Button
            onClick={onClose}
            variant="outlined"
            disabled={isLoading}
            sx={{
              textTransform: "none",
              fontWeight: 600,
              borderRadius: "8px",
              color: "#26221c",
              borderColor: "#e2dccf",
              "&:hover": { borderColor: "#c99f65", bgcolor: "#faf8f4" },
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={onSubmit}
            variant="contained"
            disabled={isLoading}
            sx={{
              textTransform: "none",
              fontWeight: 600,
              borderRadius: "8px",
              bgcolor: isApprove ? "#1d7a46" : "#b3261e",
              "&:hover": { bgcolor: isApprove ? "#166237" : "#961e17" },
            }}
          >
            {isLoading ? (
              <CircularProgress size={20} color="inherit" />
            ) : isApprove ? (
              "Approve"
            ) : (
              "Reject"
            )}
          </Button>
        </DialogActions>
      </Dialog>
    );
  }

  // ─── APPLY / EDIT FORM DIALOG ───────────────────────────────────────────────
  if (!formState) return null;

  const {
    kind,
    employeeApply,
    fromDate,
    toDate,
    session,
    noOfDays,
    fromTime,
    toTime,
    leaveType,
    selectedDepartment,
    selectedInCharge,
    reason,
    status,
    approverReason,
  } = formState;

  const isPerm = kind === "Permission";
  // Employee edit: dates, times, and session radios are view-only
  const lockDatesAndTimes = isEditMode && !isMgrMode;
  const lockEmployee = !isMgrMode || isEditMode;
  const lockInCharge = !isMgrMode;
  const sameDay = Boolean(fromDate && toDate && fromDate === toDate);

  const permMins = minutesBetween(fromTime, toTime);
  const permInfoText =
    permMins > 0
      ? `Duration: ${fmtMin(permMins)} · max 2 hr per permission`
      : "Choose a valid time range.";

  const dialogTitle = isEditMode
    ? isMgrMode
      ? "Approve / edit request"
      : "Edit request"
    : isPerm
      ? "Request permission"
      : "Apply leave";

  const handleKindChange = (nextKind: RequestKind) => {
    if (isEditMode || isLoading) return;
    if (onClearError) onClearError();
    setFormState?.((prev) => ({
      ...prev,
      kind: nextKind,
      toDate: nextKind === "Permission" ? prev.fromDate : prev.toDate || prev.fromDate,
    }));
  };

  const handleFromDateChange = (val: string) => {
    const nextTo = isPerm ? val : toDate;
    const calc = computeDays(val, nextTo, session);
    update({
      fromDate: val,
      ...(isPerm ? { toDate: val } : {}),
      noOfDays: calc.days,
      session: calc.session,
    });
  };

  const handleToDateChange = (val: string) => {
    const calc = computeDays(fromDate, val, session);
    update({
      toDate: val,
      noOfDays: calc.days,
      session: calc.session,
    });
  };

  const handleSessionChange = (nextSess: string) => {
    const calc = computeDays(fromDate, toDate, nextSess);
    update({ session: calc.session, noOfDays: calc.days });
  };

  const empOptions = (() => {
    const opts = employees.map((o) => ({ value: o.value, label: o.label }));
    if (
      employeeApply?.EmpId != null &&
      employeeApply.EmpId !== "" &&
      !opts.some((o) => String(o.value) === String(employeeApply.EmpId))
    ) {
      opts.unshift({
        value: Number(employeeApply.EmpId),
        label: employeeApply.Name || `User #${employeeApply.EmpId}`,
      });
    }
    return opts;
  })();

  const ltOptions = (() => {
    const opts = leaveTypeOptions.map((lt) => ({
      value: lt.Id,
      label: lt.LeaveType,
    }));
    if (
      leaveType?.Id != null &&
      !opts.some((o) => String(o.value) === String(leaveType.Id))
    ) {
      opts.unshift({ value: leaveType.Id, label: leaveType.LeaveType });
    }
    return opts;
  })();

  const deptOptions = (() => {
    const opts = departments.map((o) => ({ value: o.value, label: o.label }));
    if (
      selectedDepartment?.value != null &&
      selectedDepartment.value !== "" &&
      !opts.some((o) => String(o.value) === String(selectedDepartment.value))
    ) {
      opts.unshift({
        value: selectedDepartment.value,
        label: selectedDepartment.label,
      });
    }
    return opts;
  })();

  const inChargeOptions = (() => {
    const opts = users.map((o) => ({ value: o.value, label: o.label }));
    if (
      selectedInCharge?.value != null &&
      !opts.some((o) => String(o.value) === String(selectedInCharge.value))
    ) {
      opts.unshift({
        value: selectedInCharge.value,
        label: selectedInCharge.label,
      });
    }
    return opts;
  })();

  const selectSx = {
    width: "100%",
    height: "40px",
    borderRadius: "8px",
    bgcolor: "#ffffff",
    "& .MuiOutlinedInput-notchedOutline": { borderColor: "#e2dccf" },
    "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "#c99f65" },
    "&.Mui-disabled": { bgcolor: "#e2dccf", opacity: 0.75 },
  };

  return (
    <Dialog
      open={open}
      onClose={isLoading ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      PaperProps={{
        sx: {
          borderRadius: "12px",
          overflow: "hidden",
          maxWidth: "620px",
          maxHeight: "92vh",
        },
      }}
    >
      <DialogTitle
        sx={{
          bgcolor: "#c99f65",
          color: "#ffffff",
          fontWeight: 700,
          fontSize: "1.05rem",
          py: 1.75,
          px: 2.5,
        }}
      >
        {dialogTitle}
      </DialogTitle>

      <DialogContent sx={{ px: 2.5, py: 2, maxHeight: "68vh", overflowY: "auto" }}>
        {isLoading && (
          <Box sx={{ display: "flex", justifyContent: "center", mb: 1.5 }}>
            <CircularProgress size={26} sx={{ color: "#c99f65" }} />
          </Box>
        )}

        <Box sx={{ display: "grid", gap: "12px", pt: 0.5 }}>
          {/* Route Info Banner */}
          <Box
            sx={{
              bgcolor: "#e2f4ea",
              color: "#1d7a46",
              px: 1.5,
              py: 1,
              borderRadius: "8px",
              fontSize: "0.88rem",
            }}
          >
            {isMgrMode
              ? "Applying on behalf of an employee. Choose the status below."
              : "This request goes directly to Admin for approval."}
          </Box>

          {/* Request Type Tabs (Create Mode Only) */}
          {!isEditMode && (
            <Box
              role="tablist"
              sx={{
                display: "flex",
                gap: "4px",
                borderBottom: "2px solid #e2dccf",
              }}
            >
              {(["Leave", "Permission"] as RequestKind[]).map((tabKind) => {
                const active = kind === tabKind;
                return (
                  <Box
                    key={tabKind}
                    component="button"
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleKindChange(tabKind)}
                    sx={{
                      background: "none",
                      border: "none",
                      borderBottom: "3px solid",
                      borderBottomColor: active ? "#c99f65" : "transparent",
                      mb: "-2px",
                      height: "42px",
                      px: 2.5,
                      cursor: "pointer",
                      fontWeight: 600,
                      fontSize: "0.95rem",
                      color: active ? "#26221c" : "#6f675b",
                      borderRadius: "8px 8px 0 0",
                      "&:hover": { color: "#26221c" },
                    }}
                  >
                    {tabKind === "Leave" ? "Leave" : "Short-time permission"}
                  </Box>
                );
              })}
            </Box>
          )}

          {/* Employee */}
          <Box>
            <Typography component="label" sx={labelSx}>
              Employee
            </Typography>
            <SearchableSelect
              value={employeeApply?.EmpId ?? ""}
              onChange={(e) => {
                const selectedVal = e.target.value;
                const opt = employees.find((o) => String(o.value) === String(selectedVal));
                if (opt) {
                  const matchedDept = opt.dept
                    ? departments.find(
                        (d) =>
                          String(d.label).toLowerCase() === opt.dept!.toLowerCase() ||
                          String(d.value).toLowerCase() === opt.dept!.toLowerCase()
                      ) || null
                    : undefined;
                  update({
                    employeeApply: { EmpId: opt.value, Name: opt.label },
                    ...(matchedDept ? { selectedDepartment: matchedDept } : {}),
                  });
                }
              }}
              options={empOptions}
              disabled={isLoading || lockEmployee}
              searchPlaceholder="Search employee..."
              allOptionLabel="Select Employee"
              allOptionValue=""
              sx={selectSx}
            />
          </Box>

          {/* Dates */}
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: isPerm ? "1fr" : "1fr 1fr",
              gap: "12px",
            }}
          >
            <Box>
              <Typography component="label" htmlFor="leaveFromDate" sx={labelSx}>
                {isPerm ? "Date" : "From date"}
              </Typography>
              <input
                id="leaveFromDate"
                type="date"
                value={fromDate}
                onChange={(e) => handleFromDateChange(e.target.value)}
                disabled={isLoading || lockDatesAndTimes}
                style={isLoading || lockDatesAndTimes ? disabledInputStyle : inputStyle}
              />
            </Box>
            {!isPerm && (
              <Box>
                <Typography component="label" htmlFor="leaveToDate" sx={labelSx}>
                  To date
                </Typography>
                <input
                  id="leaveToDate"
                  type="date"
                  value={toDate}
                  onChange={(e) => handleToDateChange(e.target.value)}
                  disabled={isLoading || lockDatesAndTimes}
                  style={isLoading || lockDatesAndTimes ? disabledInputStyle : inputStyle}
                />
              </Box>
            )}
          </Box>

          {/* Leave Box */}
          {!isPerm && (
            <Box sx={{ display: "grid", gap: "12px" }}>
              <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <Box>
                  <Typography component="label" sx={labelSx}>
                    Session
                  </Typography>
                  <Box sx={{ display: "flex", gap: "16px", height: "40px", alignItems: "center" }}>
                    {SESSION_OPTIONS.map((s) => {
                      const radioDisabled =
                        isLoading || lockDatesAndTimes || (!sameDay && s !== "Full");
                      return (
                        <label
                          key={s}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "5px",
                            cursor: radioDisabled ? "not-allowed" : "pointer",
                            opacity: radioDisabled ? 0.65 : 1,
                          }}
                        >
                          <input
                            type="radio"
                            name="leaveSession"
                            value={s}
                            checked={session === s}
                            onChange={() => handleSessionChange(s)}
                            disabled={radioDisabled}
                          />
                          <span style={{ fontSize: "0.92rem" }}>{s}</span>
                        </label>
                      );
                    })}
                  </Box>
                </Box>
                <Box>
                  <Typography component="label" htmlFor="leaveDays" sx={labelSx}>
                    No of days
                  </Typography>
                  <input
                    id="leaveDays"
                    value={noOfDays}
                    disabled
                    readOnly
                    style={disabledInputStyle}
                  />
                </Box>
              </Box>

              <Box>
                <Typography component="label" sx={labelSx}>
                  Leave type
                </Typography>
                <SearchableSelect
                  value={leaveType?.Id ?? ""}
                  onChange={(e) => {
                    const selectedVal = e.target.value;
                    const opt = leaveTypeOptions.find(
                      (o) => String(o.Id) === String(selectedVal)
                    );
                    update({ leaveType: opt || null });
                  }}
                  options={ltOptions}
                  disabled={isLoading}
                  searchPlaceholder="Search leave type..."
                  allOptionLabel="Select Leave Type"
                  allOptionValue=""
                  sx={selectSx}
                />
              </Box>
            </Box>
          )}

          {/* Permission Box */}
          {isPerm && (
            <Box sx={{ display: "grid", gap: "12px" }}>
              <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <Box>
                  <Typography component="label" htmlFor="permFromTime" sx={labelSx}>
                    From time
                  </Typography>
                  <input
                    id="permFromTime"
                    type="time"
                    value={fromTime}
                    onChange={(e) => update({ fromTime: e.target.value })}
                    disabled={isLoading || lockDatesAndTimes}
                    style={isLoading || lockDatesAndTimes ? disabledInputStyle : inputStyle}
                  />
                </Box>
                <Box>
                  <Typography component="label" htmlFor="permToTime" sx={labelSx}>
                    To time
                  </Typography>
                  <input
                    id="permToTime"
                    type="time"
                    value={toTime}
                    onChange={(e) => update({ toTime: e.target.value })}
                    disabled={isLoading || lockDatesAndTimes}
                    style={isLoading || lockDatesAndTimes ? disabledInputStyle : inputStyle}
                  />
                </Box>
              </Box>
              <Box
                sx={{
                  bgcolor: "#ebe8fa",
                  color: "#5b4bb5",
                  px: 1.5,
                  py: 1,
                  borderRadius: "8px",
                  fontSize: "0.88rem",
                }}
              >
                {permInfoText}
              </Box>
            </Box>
          )}

          {/* Department */}
          <Box>
            <Typography component="label" sx={labelSx}>
              Department
            </Typography>
            <SearchableSelect
              value={selectedDepartment?.value ?? ""}
              onChange={(e) => {
                const selectedVal = e.target.value;
                const opt = departments.find(
                  (o) => String(o.value) === String(selectedVal)
                );
                update({ selectedDepartment: opt || null });
              }}
              options={deptOptions}
              disabled={isLoading}
              searchPlaceholder="Search department..."
              allOptionLabel="Select Department"
              allOptionValue=""
              sx={selectSx}
            />
          </Box>

          {/* In-Charge */}
          <Box>
            <Typography component="label" sx={labelSx}>
              In-Charge
            </Typography>
            <SearchableSelect
              value={selectedInCharge?.value ?? ""}
              onChange={(e) => {
                const selectedVal = e.target.value;
                const opt = users.find((o) => String(o.value) === String(selectedVal));
                update({
                  selectedInCharge: opt
                    ? { value: Number(opt.value), label: opt.label }
                    : null,
                });
              }}
              options={inChargeOptions}
              disabled={isLoading || lockInCharge}
              searchPlaceholder="Search in-charge..."
              allOptionLabel="Select In-Charge"
              allOptionValue=""
              sx={selectSx}
            />
          </Box>

          {/* Reason */}
          <Box>
            <Typography component="label" htmlFor="leaveReason" sx={labelSx}>
              Reason *
            </Typography>
            <textarea
              id="leaveReason"
              rows={3}
              value={reason}
              onChange={(e) => update({ reason: e.target.value })}
              placeholder="Enter reason..."
              disabled={isLoading}
              style={textareaStyle}
            />
          </Box>

          {/* Status & Admin Comments (Admin / In-Charge mode on BOTH create & edit) */}
          {isMgrMode && (
            <>
              <Box>
                <Typography component="label" sx={labelSx}>
                  Status *
                </Typography>
                <SearchableSelect
                  value={status || "Pending"}
                  onChange={(e) => update({ status: String(e.target.value) })}
                  options={STATUS_OPTIONS.map((o) => ({
                    value: o.value,
                    label: o.label,
                  }))}
                  disabled={isLoading}
                  searchPlaceholder="Search status..."
                  sx={selectSx}
                />
              </Box>
              <Box>
                <Typography component="label" htmlFor="leaveAdminComments" sx={labelSx}>
                  Admin comments
                </Typography>
                <textarea
                  id="leaveAdminComments"
                  rows={2}
                  value={approverReason}
                  onChange={(e) => update({ approverReason: e.target.value })}
                  placeholder="Add comments..."
                  disabled={isLoading}
                  style={textareaStyle}
                />
              </Box>
            </>
          )}

          {/* Inline validation error */}
          <Box
            role="alert"
            sx={{
              color: "#b3261e",
              fontSize: "0.88rem",
              minHeight: "1.2em",
            }}
          >
            {formError}
          </Box>
        </Box>
      </DialogContent>

      <DialogActions
        sx={{ px: 2.5, py: 1.5, borderTop: "1px solid #e2dccf", gap: 1 }}
      >
        <Button
          onClick={onClose}
          disabled={isLoading}
          variant="outlined"
          sx={{
            textTransform: "none",
            fontWeight: 600,
            borderRadius: "8px",
            color: "#26221c",
            borderColor: "#e2dccf",
            "&:hover": { borderColor: "#c99f65", bgcolor: "#faf8f4" },
          }}
        >
          Cancel
        </Button>
        <Button
          onClick={onSubmit}
          variant="contained"
          disabled={isLoading}
          sx={{
            textTransform: "none",
            fontWeight: 600,
            borderRadius: "8px",
            bgcolor: isPerm ? "#5b4bb5" : "#c99f65",
            "&:hover": { bgcolor: isPerm ? "#4a3c9c" : "#b8894d" },
          }}
        >
          {isLoading ? (
            <CircularProgress size={20} color="inherit" />
          ) : isEditMode ? (
            "Update"
          ) : (
            "Submit"
          )}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default LeaveDialog;
