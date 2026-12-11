import { describe, expect, it, vi } from "vitest";
import { fetchLink, type ApiResponse } from "../../../../src/Components/customFetch";
import { getEmployeeDropdown } from "../../../../src/modules/Master/Leave/Leavemaster.api";

vi.mock("../../../../src/Components/customFetch", () => ({
  fetchLink: vi.fn(),
}));

function successResponse<T>(data: T[]): ApiResponse<T> {
  return {
    success: true,
    data,
    message: "",
    errors: false,
    pagination: null,
    currentPage: 1,
    totalRecords: data.length,
    pageSize: data.length,
    totalPages: 1,
    limit: data.length,
    page: 1,
    total: data.length,
  };
}

describe("Leave Master employee departments", () => {
  it("matches employee IDs and uses a name only when it identifies one employee", async () => {
    vi.mocked(fetchLink)
      .mockResolvedValueOnce(successResponse([
          { Global_User_ID: 10, Emp_Id: 25, Name: "Alex", UserTypeId: 3 },
          { Global_User_ID: 11, Name: "Jamie", UserTypeId: 3 },
          { Global_User_ID: 12, Name: "Alex", UserTypeId: 3 },
          { Global_User_ID: 13, Local_User_ID: 0, UserId: 31, Name: "Taylor", UserTypeId: 3 },
          { Global_User_ID: 14, Employee_Id: 29, Name: "Morgan", UserTypeId: 3 },
      ]))
      .mockResolvedValueOnce(successResponse([
          { Emp_Id: 25, Emp_Name: "Alex", Department: "Engineering" },
          { Emp_Id: 26, Emp_Name: "Alex", Department: "Sales" },
          { Emp_Id: 27, Emp_Name: "Jamie", Department: "Support" },
          { emp_id: 28, user_mgt_id: 31, department: "Operations" },
          { emp_id: 29, Department: "", Department_Name: "Finance" },
      ]));

    const employees = await getEmployeeDropdown();

    expect(employees.map(({ dept }) => dept)).toEqual([
      "Engineering", "Support", "", "Operations", "Finance",
    ]);
  });
});
