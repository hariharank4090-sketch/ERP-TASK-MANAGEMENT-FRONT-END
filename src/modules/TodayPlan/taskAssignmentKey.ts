interface TaskAssignmentIdentity {
  Id?: string | number | null;
  AN_No?: string | number | null;
  Emp_Id?: string | number | null;
}

export function getTaskAssignmentKey(assignment: TaskAssignmentIdentity, date: string): string | undefined {
  const detailId = String(assignment.Id ?? "").trim();
  if (detailId && !["0", "null", "undefined"].includes(detailId)) {
    return `detail:${detailId}:${assignment.Emp_Id ?? ""}:${date}`;
  }

  const assignmentNo = Number(assignment.AN_No);
  if (Number.isSafeInteger(assignmentNo) && assignmentNo > 0) {
    return `assignment:${assignmentNo}:${assignment.Emp_Id ?? ""}:${date}`;
  }
}
