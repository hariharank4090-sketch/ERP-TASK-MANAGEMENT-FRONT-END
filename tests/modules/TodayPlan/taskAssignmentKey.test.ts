import { expect, it } from "vitest";
import { getTaskAssignmentKey } from "../../../src/modules/TodayPlan/taskAssignmentKey";

it("keeps separate task details on the same schedule and each occurrence by date", () => {
  const first = { Id: "201", Sch_Id: "50", Task_Id: "20", Emp_Id: 46 };
  const second = { ...first, Id: "202" };
  const date = "2026-12-08";
  const key = getTaskAssignmentKey(first, date);

  expect(getTaskAssignmentKey({ ...first }, date)).toBe(key);
  expect(getTaskAssignmentKey(second, date)).not.toBe(key);
  expect(getTaskAssignmentKey(first, "2026-12-09")).not.toBe(key);
  expect(getTaskAssignmentKey({ Id: "0", AN_No: 0, Emp_Id: 46 }, date)).toBeUndefined();
});
