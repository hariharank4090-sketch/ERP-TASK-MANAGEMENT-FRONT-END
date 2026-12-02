import { fetchLink } from "../../Components/customFetch";

export async function resolveTicketEmployee(
  globalUserId: string | number,
  localUserId?: number | null,
  companyId?: string,
  userName?: string | null,
): Promise<number | null> {
  const headers = companyId ? { Db: companyId } : undefined;
  const employeeId = (value: unknown) => {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  };

  const validLocalId = employeeId(localUserId);
  const validGlobalId = employeeId(globalUserId);
  const normalizedName = typeof userName === "string" ? userName.trim().toLowerCase() : "";

  if (validLocalId || validGlobalId || normalizedName) {
    try {
      const response = await fetchLink({
        address: "masters/employees",
        method: "GET",
        headers,
        autoHeaders: Boolean(companyId),
      });
      const rows = Array.isArray(response?.data) ? response.data : [];
      if (response?.success && rows.length > 0) {
        if (validLocalId) {
          const localMatches = rows.filter(
            (row) => String(row?.User_Mgt_Id ?? row?.user_mgt_id ?? "").trim() === String(validLocalId),
          );
          if (localMatches.length === 1) {
            const id = employeeId(localMatches[0]?.Emp_Id ?? localMatches[0]?.emp_id);
            if (id) return id;
          }
        }

        if (validGlobalId) {
          const globalMatches = rows.filter(
            (row) => String(row?.User_Mgt_Id ?? row?.user_mgt_id ?? "").trim() === String(validGlobalId),
          );
          if (globalMatches.length === 1) {
            const id = employeeId(globalMatches[0]?.Emp_Id ?? globalMatches[0]?.emp_id);
            if (id) return id;
          }
        }

        if (normalizedName && normalizedName !== "n/a") {
          const nameMatches = rows.filter(
            (row) =>
              String(row?.Emp_Name ?? row?.emp_name ?? "").trim().toLowerCase() === normalizedName,
          );
          if (nameMatches.length === 1) {
            const id = employeeId(nameMatches[0]?.Emp_Id ?? nameMatches[0]?.emp_id);
            if (id) return id;
          }
        }
      }
    } catch {
      // Fall through to getEmpId lookup
    }
  }

  const response = await fetchLink({
    address: `masters/ticketTasks/getEmpId/${encodeURIComponent(String(globalUserId))}`,
    method: "GET",
    headers,
    autoHeaders: Boolean(companyId),
  });
  const row = Array.isArray(response?.data) ? response.data[0] : response?.data;
  return response?.success ? employeeId(row?.Emp_Id ?? row?.emp_id) : null;
}
