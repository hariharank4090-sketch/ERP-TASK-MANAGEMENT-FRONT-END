import React, { Fragment, useState } from "react";
import {
  Table,
  TableBody,
  TableContainer,
  TableRow,
  Paper,
  TablePagination,
  TableHead,
  TableCell,
  IconButton,
  Popover,
  MenuList,
  MenuItem,
  ListItemIcon,
  ListItemText,
  Tooltip,
  Card,
  TextField,
  Button,
  Box,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import {
  Download,
  KeyboardArrowDown,
  KeyboardArrowUp,
  MoreVert,
  ToggleOff,
  ToggleOn,
  Search,
  Add,
} from "@mui/icons-material";
import { isEqualNumber, ddmmyyyy, hhmm, NumberFormat } from "../utils/helper";

declare module "jspdf" {
  interface jsPDF {
    autoTable: (options: Record<string, unknown>) => jsPDF;
  }
}

declare module "jspdf-autotable";

type DataType = "string" | "number" | "date" | "time";

export type TableRowData = Record<string, unknown>;

export interface Column {
  Field_Name?: string;
  Field_Data?: DataType;
  Fied_Data?: DataType;
  verticalAlign?: "top" | "middle" | "bottom" | "center";
  ColumnHeader?: string;
  tdClass?: (args: { row: TableRowData; Field_Name?: string; index: number }) => string;
  isVisible?: 0 | 1;
  Default_Display?: 0 | 1 | boolean;
  Defult_Display?: 0 | 1 | boolean;
  align?: "left" | "right" | "center";
  isCustomCell?: boolean;
  Cell?: (args: { row: TableRowData; Field_Name?: string; index: number }) => React.ReactNode;
}

export interface Menu {
  name?: string;
  icon?: React.ReactNode;
  onclick?: () => void;
  disabled?: boolean;
}

export interface FilterableTableProps {
  dataArray?: TableRowData[];
  columns?: Column[];
  onClickFun?: ((row: TableRowData) => void) | null;
  isExpandable?: boolean;
  isExpendable?: boolean;
  expandableComp?: ((args: { row: TableRowData; index: number }) => React.ReactNode) | null;
  tableMaxHeight?: number | string;
  initialPageCount?: number;
  EnableSerialNumber?: boolean;
  CellSize?: "small" | "medium";
  disablePagination?: boolean;
  title?: string;
  PDFPrintOption?: boolean;
  ExcelPrintOption?: boolean;
  maxHeightOption?: boolean;
  ButtonArea?: React.ReactNode;
  MenuButtons?: Menu[];
  bodyFontSizePx?: number;
  headerFontSizePx?: number;

  showSearch?: boolean;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  showCreateButton?: boolean;
  createButtonLabel?: string;
  onCreateClick?: () => void;
  createButtonColor?: string;

  headerTitle?: React.ReactNode;
  headerActions?: React.ReactNode;
  emptyMessage?: React.ReactNode | string;

  showMasterTableHeader?: boolean;

  rowsPerPageOptions?: number[];
  paginationProps?: {
    sx?: Record<string, unknown>;
    rowsPerPageOptions?: number[];
    labelRowsPerPage?: string;
  };

  tableProps?: {
    sx?: Record<string, unknown>;
  };

  createButtonProps?: {
    sx?: Record<string, unknown>;
    size?: "small" | "medium" | "large";
  };

  searchFieldProps?: {
    sx?: Record<string, unknown>;
    size?: "small" | "medium";
  };
  resetKey?: number;
  "data-testid"?: string;
}

type SortDirection = "asc" | "desc";

interface SortCriterion {
  columnId: string;
  direction: SortDirection;
}

// ====== UTILS ======

const preprocessDataForExport = (data: TableRowData[], columns: Column[]) => {
  return data.map((row) => {
    const flattenedRow: Record<string, unknown> = {};
    columns.forEach((column, index) => {
      const isDisplay = column.isVisible || column.Default_Display || column.Defult_Display;
      if (isDisplay) {
        if (column.isCustomCell && column.Cell) {
          const cellContent = column.Cell({ row, Field_Name: column.Field_Name, index });
          const safeColumnHeader = column.ColumnHeader
            ? String(column.ColumnHeader).replace(/\s+/g, "_").toLowerCase()
            : `field_${index + 1}`;
          if (
            typeof cellContent === "string" ||
            typeof cellContent === "number" ||
            typeof cellContent === "bigint"
          ) {
            flattenedRow[safeColumnHeader] = cellContent;
          }
        } else {
          const key = column.Field_Name;
          if (key) flattenedRow[key] = row[key] ?? "";
        }
      }
    });
    return flattenedRow;
  });
};

const generatePDF = async (dataArray: TableRowData[], columns: Column[]) => {
  try {
    const [{ default: jsPDF }, { applyPlugin }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    applyPlugin(jsPDF);
    const doc = new jsPDF();
    const processedData = preprocessDataForExport(dataArray, columns);
    const headers: string[] = columns
      .filter((column) => column.isVisible || column.Default_Display || column.Defult_Display)
      .map((column, idx) =>
        column.Field_Name
          ? column.Field_Name
          : (column.ColumnHeader ?? `field_${idx + 1}`).replace(/\s+/g, "_").toLowerCase()
      );
    const rows: Array<Record<string, unknown>> = processedData.map((row, i) => ({ ...row, Sno: i + 1 }));
    doc.autoTable({
      head: [headers],
      body: rows.map((r) => headers.map((h) => String(r[h] ?? ""))),
    });
    doc.save("table.pdf");
  } catch (e) {
    console.error(e);
  }
};

const exportToExcel = async (dataArray: TableRowData[], columns: Column[]) => {
  try {
    const XLSX = await import("xlsx");
    const processedData = preprocessDataForExport(dataArray, columns);
    const worksheet = XLSX.utils.json_to_sheet(processedData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Data");
    XLSX.writeFile(workbook, "table.xlsx");
  } catch (e) {
    console.error(e);
  }
};

const createCol = (
  field = "",
  type: DataType = "string",
  ColumnHeader = "",
  align: "left" | "right" | "center" = "left",
  verticalAlign: "top" | "middle" | "bottom" | "center" = "center",
  isVisible: 0 | 1 = 1
): Column => ({
  isVisible,
  Field_Name: field,
  Field_Data: type,
  Fied_Data: type,
  align,
  verticalAlign,
  ...(ColumnHeader && { ColumnHeader }),
});

// ===== BUTTON ACTIONS COMPONENT =====

const ButtonActions: React.FC<{ buttonsData?: Menu[]; ToolTipText?: string }> = ({
  buttonsData = [],
  ToolTipText = "Options",
}) => {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const popOverOpen = Boolean(anchorEl);

  return (
    <>
      <Tooltip title={ToolTipText}>
        <IconButton
          aria-describedby={popOverOpen ? "menu-popover" : undefined}
          onClick={(e) => setAnchorEl(e.currentTarget)}
          size="small"
          sx={{ color: "#000000" }}
        >
          <MoreVert />
        </IconButton>
      </Tooltip>
      <Popover
        id="menu-popover"
        open={popOverOpen}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
      >
        <MenuList>
          {buttonsData.map((btn, btnKey) => (
            <MenuItem key={btnKey} onClick={() => btn?.onclick && btn?.onclick()} disabled={btn?.disabled}>
              <ListItemIcon>{btn?.icon}</ListItemIcon>
              <ListItemText>{btn?.name}</ListItemText>
            </MenuItem>
          ))}
        </MenuList>
      </Popover>
    </>
  );
};

// ===== FORMAT DATA =====

const formatString = (val: unknown, dataType?: DataType): React.ReactNode => {
  switch (dataType) {
    case "number": return val ? NumberFormat(val as number) : (val as React.ReactNode);
    case "date": return val ? ddmmyyyy(String(val)) : (val as React.ReactNode);
    case "time": return val ? hhmm(String(val)) : (val as React.ReactNode);
    case "string": return val as React.ReactNode;
    default: return "";
  }
};

const COLUMN_ALIGN_CLASS: Record<string, string> = {
  left: "text-left",
  right: "text-right",
  center: "text-center",
};

const COLUMN_VERTICAL_ALIGN_CLASS: Record<string, string> = {
  top: "align-top",
  bottom: "align-bottom",
  center: "align-middle",
  middle: "align-middle",
};

// ===== MAIN COMPONENT =====

const FilterableTable: React.FC<FilterableTableProps> = ({
  dataArray = [],
  columns = [],
  onClickFun = null,
  isExpandable,
  isExpendable = false,
  expandableComp = null,
  tableMaxHeight = 650,
  initialPageCount = 10,
  EnableSerialNumber = false,
  CellSize = "small",
  disablePagination = false,
  title = "",
  PDFPrintOption = false,
  ExcelPrintOption = false,
  maxHeightOption = false,
  ButtonArea = null,
  MenuButtons = [],
  bodyFontSizePx = 13,
  headerFontSizePx = 13,
  showSearch = false,
  searchPlaceholder = "Search...",
  searchValue = "",
  onSearchChange,
  showCreateButton = false,
  createButtonLabel = "Create",
  onCreateClick,
  createButtonColor = "#c99f65",
  headerTitle,
  headerActions,
  emptyMessage,
  showMasterTableHeader = false,
  rowsPerPageOptions = [10, 20, 50, 100, 200, 500],
  paginationProps,
  tableProps,
  createButtonProps,
  searchFieldProps,
  resetKey,
  "data-testid": dataTestId,
}) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const isTablet = useMediaQuery(theme.breakpoints.between("sm", "md"));

  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(initialPageCount);
  const [sortCriteria, setSortCriteria] = useState<SortCriterion[]>([]);
  const [showFullHeight, setShowFullHeight] = useState(true);

  // On mobile, cap table height so it doesn't overflow
  const responsiveMaxHeight = isMobile ? 400 : isTablet ? 520 : tableMaxHeight;
  const tableHeight =
    (showFullHeight && maxHeightOption) ||
    tableMaxHeight === "none" ||
    tableMaxHeight === "auto" ||
    tableMaxHeight === "max-content"
      ? "none"
      : responsiveMaxHeight;

  const handleChangePage = (_event: unknown, newPage: number) => {
    setPage(newPage);
    setOpenRows({});
  };

  const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  };

  const handleSortRequest = (columnId?: string) => {
    if (!columnId) return;
    setOpenRows({});
    const existing = sortCriteria.find((c) => c.columnId === columnId);
    if (existing) {
      setSortCriteria(
        sortCriteria.map((c) =>
          c.columnId === columnId ? { ...c, direction: c.direction === "asc" ? "desc" : "asc" } : c
        )
      );
    } else {
      setSortCriteria([...sortCriteria, { columnId, direction: "asc" }]);
    }
  };

  const sortedData = React.useMemo(() => {
    if (!sortCriteria.length) return dataArray;
    return [...dataArray].sort((a, b) => {
      for (const { columnId, direction } of sortCriteria) {
        const aVal = a[columnId];
        const bVal = b[columnId];
        if (aVal === bVal) continue;
        if (aVal == null) return direction === "asc" ? -1 : 1;
        if (bVal == null) return direction === "asc" ? 1 : -1;
        let cmp = 0;
        if (typeof aVal === "number" && typeof bVal === "number") {
          cmp = aVal - bVal;
        } else if (typeof aVal === "string" && typeof bVal === "string") {
          cmp = aVal > bVal ? 1 : -1;
        } else {
          const sa = String(aVal);
          const sb = String(bVal);
          if (sa === sb) continue;
          cmp = sa > sb ? 1 : -1;
        }
        if (cmp !== 0) return direction === "asc" ? cmp : -cmp;
      }
      return 0;
    });
  }, [dataArray, sortCriteria]);

  const paginatedData = React.useMemo(
    () => sortedData.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [sortedData, page, rowsPerPage]
  );

  const [openRows, setOpenRows] = useState<Record<number, boolean>>({});

  React.useEffect(() => {
    setOpenRows({});
  }, [searchValue, resetKey]);

  React.useEffect(() => {
    if (page > 0 && page * rowsPerPage >= dataArray.length) {
      setPage(0);
    }
  }, [dataArray.length, page, rowsPerPage]);

  const toggleRow = (index: number) => {
    setOpenRows((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const canExpand = isExpandable ?? isExpendable;

  const preparedColumns = React.useMemo(() => {
    const cellFont = `${isMobile ? bodyFontSizePx - 1 : bodyFontSizePx}px`;
    const cellSx = {
      fontSize: cellFont,
      px: { xs: 0.75, sm: 1, md: 1.5 },
      py: { xs: 0.5, sm: 0.75 },
      maxWidth: isMobile ? 120 : undefined,
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: isMobile ? "nowrap" : "normal",
    };

    return columns.map((column, columnInd) => {
      const isDefDisplay = column?.Default_Display ?? column?.Defult_Display;
      const isColumnVisible = isEqualNumber(isDefDisplay, 1) || isEqualNumber(column?.isVisible, 1);
      const isCustomCell = Boolean(column?.isCustomCell) && Boolean(column.Cell);
      const horizAlign = column.align
        ? COLUMN_ALIGN_CLASS[String(column.align).toLowerCase()] ?? ""
        : "";
      const vertAlign = column.verticalAlign
        ? COLUMN_VERTICAL_ALIGN_CLASS[String(column.verticalAlign).toLowerCase()] ?? "align-middle"
        : "align-middle";
      const dataType = column?.Field_Data ?? column?.Fied_Data;

      return {
        column,
        columnInd,
        isColumnVisible,
        isCustomCell,
        horizAlign,
        vertAlign,
        dataType,
        cellSx,
      };
    });
  }, [columns, isMobile, bodyFontSizePx]);

  const renderRow = (row: TableRowData, index: number) => {
    const open = openRows[index] || false;
    const iconFontSize = "20px";

    return (
      <Fragment key={index}>
        <TableRow>
          {canExpand && expandableComp && (
            <TableCell className="border-r border-gray-300 text-center align-top" sx={{ fontSize: `${bodyFontSizePx}px`, px: { xs: 0.5, sm: 1 } }}>
              <IconButton size="small" onClick={() => toggleRow(index)}>
                {open ? <KeyboardArrowUp sx={{ fontSize: iconFontSize }} /> : <KeyboardArrowDown sx={{ fontSize: iconFontSize }} />}
              </IconButton>
            </TableCell>
          )}
          {EnableSerialNumber && (
            <TableCell className="border-r border-gray-300 text-center align-top" sx={{ fontSize: `${isMobile ? bodyFontSizePx - 1 : bodyFontSizePx}px`, px: { xs: 0.5, sm: 1 } }}>
              {rowsPerPage * page + index + 1}
            </TableCell>
          )}
          {preparedColumns.map((prep) => {
            if (!prep.isColumnVisible) return null;
            const { column, columnInd, isCustomCell, horizAlign, vertAlign, dataType, cellSx } = prep;
            const extraClass = column?.tdClass ? ` ${column.tdClass({ row, Field_Name: column.Field_Name, index })} ` : "";

            if (!isCustomCell) {
              const hasField = column.Field_Name
                ? Object.prototype.propertyIsEnumerable.call(row, column.Field_Name)
                : false;
              return (
                <TableCell
                  key={columnInd}
                  align={column.align || "left"}
                  className={`border-r border-gray-300 ${horizAlign} ${vertAlign} ${extraClass}`}
                  sx={cellSx}
                  onClick={() => onClickFun ? onClickFun(row) : null}
                >
                  {hasField ? formatString(row[column.Field_Name!], dataType) : "-"}
                </TableCell>
              );
            }

            if (column.Cell) {
              return (
                <TableCell
                  key={columnInd}
                  align={column.align || "left"}
                  className={`border-r border-gray-300 ${horizAlign} ${vertAlign} ${extraClass}`}
                  sx={cellSx}
                  onClick={() => onClickFun ? onClickFun(row) : null}
                >
                  {column.Cell({ row, Field_Name: column.Field_Name, index })}
                </TableCell>
              );
            }

            return (
              <TableCell key={columnInd} sx={cellSx} className={`border-r border-gray-300 ${horizAlign} ${vertAlign}`}>
                -
              </TableCell>
            );
          })}
        </TableRow>
        {isExpendable && expandableComp && open && (
          <TableRow>
            <TableCell colSpan={columns.length + (EnableSerialNumber ? 2 : 1)}>
              {expandableComp({ row, index })}
            </TableCell>
          </TableRow>
        )}
      </Fragment>
    );
  };

  const totalColumns =
    columns.length + (isExpendable && expandableComp ? 1 : 0) + (EnableSerialNumber ? 1 : 0);

  // Responsive font sizes
  const responsiveBodyFont = isMobile ? Math.max(bodyFontSizePx - 1, 11) : bodyFontSizePx;
  const responsiveHeaderFont = isMobile ? Math.max(headerFontSizePx - 1, 11) : headerFontSizePx;

  return (
    <Card
      className="rounded-lg bg-white overflow-hidden"
      component={Paper}
      elevation={1}
      sx={{ display: "flex", flexDirection: "column", overflow: "hidden", width: "100%" }}
    >
      {/* ===== UPPER HEADER ROW ===== */}
      {(headerTitle || title || showSearch || headerActions || showCreateButton) && (
        <Box
          sx={{
            backgroundColor: "#c99f65",
            borderBottom: "1px solid #e0e0e0",
            minHeight: { xs: 48, sm: 50 },
            px: { xs: 1.5, sm: 2 },
            py: { xs: 1, sm: 1.5 },
            display: "flex",
            alignItems: { xs: "flex-start", sm: "center" },
            justifyContent: "space-between",
            flexDirection: { xs: "column", sm: "row" },
            gap: { xs: 1, sm: 0 },
            flexShrink: 0,
          }}
        >
          {/* LEFT – Title */}
          <Box flex={1} minWidth={0}>
            {headerTitle && (
              typeof headerTitle === "string" ? (
                <Typography
                  variant={isMobile ? "h6" : "h5"}
                  component="h1"
                  sx={{ fontWeight: 600, color: "#333", fontSize: { xs: "1rem", sm: "1.25rem", md: "1.5rem" } }}
                >
                  {headerTitle}
                </Typography>
              ) : (
                headerTitle
              )
            )}
            {title && !headerTitle && (
              <Typography
                variant="h6"
                sx={{ fontWeight: 600, color: "#333", fontSize: { xs: "0.9rem", sm: "1rem", md: "1.1rem" } }}
              >
                {title}
              </Typography>
            )}
          </Box>

          {/* RIGHT – Search + Create + Actions */}
          <Box
            display="flex"
            alignItems="center"
            gap={{ xs: 1, sm: 2 }}
            flexWrap="wrap"
            width={{ xs: "100%", sm: "auto" }}
          >
            {showSearch && (
              <TextField
                data-testid="data-table-search-input"
                size="small"
                placeholder={searchPlaceholder}
                value={searchValue}
                onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
                InputProps={{
                  startAdornment: <Search fontSize="small" sx={{ mr: 0.5, color: "action.active" }} />,
                }}
                sx={{
                  width: { xs: "100%", sm: "220px", md: "280px" },
                  backgroundColor: "white",
                  "& .MuiOutlinedInput-root": { borderRadius: 1 },
                  "& input": { fontSize: { xs: "0.8rem", sm: "0.875rem" } },
                  ...searchFieldProps?.sx,
                }}
              />
            )}

            {headerActions && headerActions}

            {showCreateButton && onCreateClick && (
              <Tooltip title={createButtonLabel}>
                <Button
                  data-testid="data-table-create-btn"
                  variant="contained"
                  onClick={onCreateClick}
                  size={isMobile ? "small" : createButtonProps?.size || "medium"}
                  sx={{
                    background: createButtonColor,
                    color: "#fff",
                    "&:hover": { background: "#d2a56d" },
                    borderRadius: 1,
                    textTransform: "none",
                    fontWeight: 500,
                    fontSize: { xs: "0.75rem", sm: "0.875rem" },
                    px: { xs: 1.5, sm: 2 },
                    whiteSpace: "nowrap",
                    ...createButtonProps?.sx,
                  }}
                  startIcon={<Add />}
                >
                  {isMobile ? createButtonLabel.slice(0, 10) : createButtonLabel}
                </Button>
              </Tooltip>
            )}
          </Box>
        </Box>
      )}

      {/* ===== TABLE OPTION BUTTONS ROW ===== */}
      {(PDFPrintOption || ExcelPrintOption || MenuButtons.length > 0 || maxHeightOption || ButtonArea) && (
        <Box
          display="flex"
          alignItems="center"
          flexWrap="wrap"
          px={{ xs: 1, sm: 2 }}
          py={0.75}
          gap={1}
          sx={{ backgroundColor: "#c99f65", flexDirection: "row-reverse", flexShrink: 0 }}
        >
          {(PDFPrintOption || ExcelPrintOption || MenuButtons.length > 0 || maxHeightOption) && (
            <ButtonActions
              ToolTipText="Table Options"
              buttonsData={[
                ...(maxHeightOption
                  ? [{
                      name: "Max Height",
                      icon: showFullHeight ? <ToggleOn fontSize="small" sx={{ color: "#000" }} /> : <ToggleOff fontSize="small" sx={{ color: "#000" }} />,
                      onclick: () => setShowFullHeight((p) => !p),
                      disabled: isEqualNumber(dataArray?.length, 0),
                    }]
                  : []),
                ...(PDFPrintOption
                  ? [{
                      name: "PDF Print",
                      icon: <Download fontSize="small" sx={{ color: "#000" }} />,
                      onclick: () => generatePDF(dataArray, columns),
                      disabled: isEqualNumber(dataArray?.length, 0),
                    }]
                  : []),
                ...(ExcelPrintOption
                  ? [{
                      name: "Excel Print",
                      icon: <Download fontSize="small" sx={{ color: "#000" }} />,
                      onclick: () => exportToExcel(dataArray, columns),
                      disabled: isEqualNumber(dataArray?.length, 0),
                    }]
                  : []),
                ...MenuButtons,
              ]}
            />
          )}
          {ButtonArea && ButtonArea}
        </Box>
      )}

      {/* ===== TABLE ===== */}
      <TableContainer
        data-testid={dataTestId || "data-table-container"}
        sx={{
          maxHeight: tableHeight,
          overflowX: "auto",
          overflowY: tableHeight === "none" ? "visible" : "auto",
          WebkitOverflowScrolling: "touch",
          minHeight: 0,
          flex: 1,
          width: "100%",
          maxWidth: "100%",
          // Responsive scrollbar sizing
          "&::-webkit-scrollbar": {
            width: { xs: 4, sm: 6, md: 8 },
            height: { xs: 4, sm: 6, md: 8 },
          },
          "&::-webkit-scrollbar-track": {
            backgroundColor: "#f1f1f1",
            borderRadius: { xs: 2, sm: 4 },
          },
          "&::-webkit-scrollbar-thumb": {
            backgroundColor: "#c99f65",
            borderRadius: { xs: 2, sm: 4 },
            border: { xs: "1px solid #f1f1f1", sm: "2px solid #f1f1f1" },
          },
          "&::-webkit-scrollbar-thumb:hover": {
            backgroundColor: "#a07840",
          },
          "&::-webkit-scrollbar-thumb:active": {
            backgroundColor: "#8a6530",
          },
          "&::-webkit-scrollbar-corner": {
            backgroundColor: "#f1f1f1",
          },
          // Firefox
          scrollbarWidth: isMobile ? "thin" : "thin",
          scrollbarColor: "#c99f65 #f1f1f1",
          ...(() => {
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            const { minWidth, ...rest } = tableProps?.sx || {};
            return rest;
          })(),
        }}
      >
        <Table data-testid="data-table" stickyHeader size={isMobile ? "small" : CellSize} sx={{ minWidth: tableProps?.sx?.minWidth !== undefined ? tableProps.sx.minWidth : { xs: 480, sm: 700, md: 900 } }}>
          <TableHead>
            {showMasterTableHeader && (
              <TableRow>
                <TableCell
                  colSpan={totalColumns}
                  align="center"
                  sx={{
                    backgroundColor: "#c99f65",
                    color: "#000",
                    fontWeight: 700,
                    fontSize: `${responsiveHeaderFont + 1}px`,
                    borderBottom: "1px solid rgba(0,0,0,0.2)",
                  }}
                >
                  MASTER TABLE DETAILS
                </TableCell>
              </TableRow>
            )}
            <TableRow>
              {isExpendable && expandableComp && <TableCell sx={{ px: { xs: 0.5, sm: 1 } }} />}
              {EnableSerialNumber && (
                <TableCell sx={{ fontSize: `${responsiveHeaderFont}px`, fontWeight: 600, px: { xs: 0.5, sm: 1 } }}>
                  #
                </TableCell>
              )}
              {columns.map((column, index) =>
                column.isVisible || column.Defult_Display ? (
                  <TableCell
                    key={index}
                    align={column.align || "left"}
                    sx={{
                      fontSize: `${responsiveHeaderFont}px`,
                      fontWeight: 600,
                      backgroundColor: "#f8f9fa",
                      borderBottom: "2px solid #e0e0e0",
                      px: { xs: 0.75, sm: 1, md: 1.5 },
                      py: { xs: 0.75, sm: 1 },
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                      "&:hover": { backgroundColor: "#e9ecef" },
                    }}
                    onClick={() => column.Field_Name && handleSortRequest(column.Field_Name)}
                  >
                    {column.ColumnHeader ?? column.Field_Name}
                  </TableCell>
                ) : null
              )}
            </TableRow>
          </TableHead>

          <TableBody>
            {paginatedData.length > 0 ? (
              paginatedData.map((row, index) => renderRow(row, index))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={totalColumns}
                  align="center"
                  sx={{ padding: { xs: "24px 8px", sm: "40px" }, fontSize: `${responsiveBodyFont}px`, color: "#6c757d" }}
                >
                  {emptyMessage || "No data available"}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {!disablePagination && dataArray.length > 0 && (
        <TablePagination
          rowsPerPageOptions={
            isMobile
              ? [10, 20, 50]
              : paginationProps?.rowsPerPageOptions || rowsPerPageOptions
          }
          component="div"
          count={dataArray.length}
          rowsPerPage={rowsPerPage}
          page={page}
          onPageChange={handleChangePage}
          onRowsPerPageChange={handleChangeRowsPerPage}
          labelRowsPerPage={isMobile ? "Rows:" : paginationProps?.labelRowsPerPage || "Rows per page:"}
          labelDisplayedRows={({ from, to, count }) =>
            isMobile
              ? `${from}-${to}/${count}`
              : `${from}-${to} of ${count !== -1 ? count : `more than ${to}`}`
          }
          sx={{
            flexShrink: 0,
            "& .MuiTablePagination-root": { fontSize: isMobile ? "0.7rem" : "0.75rem" },
            "& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows": {
              fontSize: isMobile ? "0.7rem" : "0.75rem",
            },
            "& .MuiTablePagination-select": { fontSize: isMobile ? "0.7rem" : "0.75rem" },
            "& .MuiTablePagination-toolbar": { minHeight: isMobile ? 40 : 52, px: { xs: 1, sm: 2 } },
            "& .MuiTablePagination-actions": { ml: { xs: 0, sm: 2 } },
            ...paginationProps?.sx,
          }}
        />
      )}
    </Card>
  );
};

export default FilterableTable;
// eslint-disable-next-line react-refresh/only-export-components
export { createCol, generatePDF, exportToExcel };
