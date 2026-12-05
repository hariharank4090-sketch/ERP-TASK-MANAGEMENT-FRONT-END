import { FilterList } from "@mui/icons-material";
import { IconButton, Tooltip, type Theme } from "@mui/material";
import type { SystemStyleObject } from "@mui/system";

interface FilterButtonProps {
  onClick: () => void;
  filterButtonSx?: SystemStyleObject<Theme> & {
    iconFontSize?: number;
    iconColor?: string;
  };
}

export default function FilterButton({ onClick, filterButtonSx }: FilterButtonProps) {
  return (
    <Tooltip title="Filter Options">
      <IconButton
        aria-label="Open filter options"
        onClick={onClick}
        sx={{
          color: "#000000",
          border: "1.5px solid #000000",
          backgroundColor: "#ffffff",
          width: 36,
          height: 36,
          padding: 0,
          alignSelf: "center",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          "&:hover": {
            backgroundColor: "#f5f5f5",
            border: "1.5px solid #000000",
          },
          boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
          ...filterButtonSx
        }}
      >
        <FilterList sx={{ fontSize: (filterButtonSx?.iconFontSize ?? 20), color: (filterButtonSx?.iconColor ?? "#000000") }} />
      </IconButton>
    </Tooltip>
  );
}
