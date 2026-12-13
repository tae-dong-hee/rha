import { useState, type DragEvent, type ReactNode } from "react";
import type { PageInfo } from "@/api/generated/api";
import { MenuEmpty, MenuPanel } from "@/components/layout/MenuPanel";
import { PAGE_SIZE, Pagination } from "@/components/ui/Pagination";
import { SortHeaderButton } from "@/components/ui/SortHeaderButton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function DataTable<T extends { id: number }>({
  rows,
  columns,
  pageInfo,
  onPage,
  action,
  description,
  empty = "조회 결과가 없습니다",
  emptyDescription = "조회 조건을 변경하거나 새 항목을 등록해 주세요.",
  paginate = true,
  selectedId,
  onRowClick,
  onRowDragStart,
  onRowDragEnd,
  title,
  titleAction,
  tableClassName,
}: {
  rows: T[];
  columns: {
    label: string;
    render: (row: T) => ReactNode;
    money?: boolean;
    sort?: { direction: "asc" | "desc"; onToggle: () => void };
  }[];
  pageInfo?: PageInfo;
  onPage?: (page: number) => void;
  action?: ReactNode;
  description?: ReactNode;
  empty?: string;
  emptyDescription?: string;
  paginate?: boolean;
  selectedId?: number | null;
  onRowClick?: (row: T) => void;
  onRowDragStart?: (row: T, event: DragEvent<HTMLTableRowElement>) => void;
  onRowDragEnd?: () => void;
  title?: string;
  titleAction?: ReactNode;
  tableClassName?: string;
}) {
  const [localPage, setLocalPage] = useState(1);
  const localTotalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const visiblePage = Math.min(localPage, localTotalPages);
  const visibleRows =
    pageInfo || !paginate
      ? rows
      : rows.slice((visiblePage - 1) * PAGE_SIZE, visiblePage * PAGE_SIZE);
  const panel = (
    <MenuPanel
      variant="table"
      title={title}
      action={titleAction}
    >
      {rows.length ? (
        <Table
          variant="management"
          className={[tableClassName, selectedId === undefined ? null : "timetable-list-table"]
            .filter(Boolean)
            .join(" ")}
        >
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead
                  key={c.label}
                  aria-sort={
                    c.sort ? (c.sort.direction === "asc" ? "ascending" : "descending") : undefined
                  }
                >
                  {c.sort ? (
                    <SortHeaderButton
                      label={c.label}
                      direction={c.sort.direction}
                      onClick={c.sort.onToggle}
                    />
                  ) : (
                    c.label
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleRows.map((row) => (
              <TableRow
                key={row.id}
                draggable={onRowDragStart ? true : undefined}
                onDragStart={onRowDragStart ? (event) => onRowDragStart(row, event) : undefined}
                onDragEnd={onRowDragEnd}
                data-selected={selectedId === row.id}
                data-selectable={onRowClick ? "true" : undefined}
                aria-selected={onRowClick ? selectedId === row.id : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={
                  onRowClick
                    ? (event) => {
                        if (
                          event.target instanceof Element &&
                          event.target.closest(
                            "button, a, input, select, textarea, [role='button']",
                          )
                        )
                          return;
                        onRowClick(row);
                      }
                    : undefined
                }
                onKeyDown={
                  onRowClick
                    ? (event) => {
                        if (
                          event.target === event.currentTarget &&
                          (event.key === "Enter" || event.key === " ")
                        ) {
                          event.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
              >
                {columns.map((c) => (
                  <TableCell
                    key={c.label}
                    data-label={c.label}
                    className={c.money ? "admin-money" : undefined}
                  >
                    {c.render(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <MenuEmpty
          title={empty}
          description={emptyDescription}
        />
      )}
    </MenuPanel>
  );
  return action || description || pageInfo || (paginate && localTotalPages > 1) ? (
    <div className="admin-table-area">
      {(action || description) && (
        <div className="admin-table-toolbar">
          {description && <p className="admin-table-description">{description}</p>}
          {action}
        </div>
      )}
      {panel}
      {pageInfo ? (
        <Pagination
          total={pageInfo.totalElements}
          page={pageInfo.page}
          totalPages={pageInfo.totalPages}
          onPageChange={onPage}
        />
      ) : (
        paginate &&
        localTotalPages > 1 && (
          <Pagination
            total={rows.length}
            page={visiblePage}
            totalPages={localTotalPages}
            onPageChange={setLocalPage}
          />
        )
      )}
    </div>
  ) : (
    panel
  );
}
