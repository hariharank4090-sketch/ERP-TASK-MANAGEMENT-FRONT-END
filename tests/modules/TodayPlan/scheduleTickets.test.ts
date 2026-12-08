import { expect, it, vi } from "vitest";
import { fetchLink } from "../../../src/Components/customFetch";
import { getScheduleTickets } from "../../../src/modules/TodayPlan/scheduleTickets";

vi.mock("../../../src/Components/customFetch", () => ({ fetchLink: vi.fn() }));

it("uses each schedule's ticket subject and keeps a closed ticket closed", async () => {
  vi.mocked(fetchLink).mockResolvedValue({
    success: true,
    data: [
      { Id: 11, Subject: "Closed ticket", Status: "Closed" },
      { Id: 11, Subject: "Closed ticket", Status: "In Progress" },
      { Id: 12, Subject: "Current ticket", Status: "Assigned" },
    ],
  } as Awaited<ReturnType<typeof fetchLink>>);

  const rows = [
    { Sch_Id: 51, Task_Id: 100, Ticket_Id: 11, Task_Name: "Old task" },
    { Sch_Id: 52, Task_Id: 100, Task_Name: "Old task" },
    { Sch_Id: 53, Task_Id: 102, Ticket_Id: 12, Task_Name: "Current assignment" },
    { Sch_Id: 54, Task_Id: 103, Task_Name: "Regular assignment" },
  ];
  const schedules = [
    { schId: 51, Ticket_Id: 11 },
    { schId: 52, schNo: "SCH-2026-TCK-0012" },
    { schId: 53, taskId: 100, Ticket_Id: 11, Ticket_Status: "Closed" },
    { schId: 54, taskId: 100, Ticket_Id: 11, Ticket_Status: "Closed" },
  ];
  const { assigned, executed } = await getScheduleTickets(rows, [rows[0]], schedules, 5);

  expect(assigned).toMatchObject([
    { Sch_Id: 51, Ticket_Id: 11, Task_Name: "Closed ticket", Ticket_Status: "Closed" },
    { Sch_Id: 52, Ticket_Id: 12, Task_Name: "Current ticket", Ticket_Status: "Assigned" },
    { Sch_Id: 53, Task_Id: 102, Ticket_Id: 12, Task_Name: "Current ticket", Ticket_Status: "Assigned" },
    { Sch_Id: 54, Task_Id: 103, Task_Name: "Regular assignment" },
  ]);
  expect(assigned[3]).not.toHaveProperty("Ticket_Id");
  expect(executed).toEqual([assigned[0]]);
});
