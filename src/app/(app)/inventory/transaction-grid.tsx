'use client';

import { AllCommunityModule, type CellKeyDownEvent, type ColDef } from 'ag-grid-community';
import { AgGridProvider, AgGridReact } from 'ag-grid-react';
import { appGridSingleRowSelection, appGridTheme } from '@/lib/ag-grid';
import type { InventoryTransaction } from './types';

type Row = InventoryTransaction & { balance: number };
const modules = [AllCommunityModule];
const amount = (value: number | null | undefined) => value ? value.toLocaleString() : '—';
const columns: ColDef<Row>[] = [
  { field: 'transaction_date', headerName: '날짜', width: 120, minWidth: 110 },
  { field: 'type', headerName: '구분', width: 110, minWidth: 85, cellRenderer: ({ value, data }: {value: Row['type']; data?: Row}) => <span className={value === 'in' ? 'font-semibold text-emerald-700' : 'font-semibold text-destructive'}>{value === 'in' ? '입고' : '출고'}{data?.adjustment ? ' · 보정' : ''}</span> },
  { field: 'qty', headerName: '수량', width: 85, minWidth: 75, valueFormatter: ({ value }) => amount(value), cellClass: 'text-right tabular-nums' },
  { field: 'defect', headerName: '불량', width: 85, minWidth: 75, valueFormatter: ({ value }) => amount(value), cellClass: 'text-right tabular-nums' },
  { field: 'shortage', headerName: '소재-', width: 85, minWidth: 75, valueFormatter: ({ value }) => amount(value), cellClass: 'text-right tabular-nums' },
  { field: 'surplus', headerName: '소재+', width: 85, minWidth: 75, valueFormatter: ({ value }) => amount(value), cellClass: 'text-right tabular-nums' },
  { field: 'balance', headerName: '잔여', width: 90, minWidth: 75, valueFormatter: ({ value }) => (value ?? 0).toLocaleString(), cellClass: 'text-right tabular-nums' },
  { field: 'lot', headerName: '열처리 LOT No.', width: 155, minWidth: 150 },
  { field: 'note', headerName: '메모', minWidth: 200, flex: 1, tooltipField: 'note' },
];

export function TransactionGrid({ rows, onEdit }: { rows: Row[]; onEdit: (row: Row) => void }) {
  if (!rows.length) return <div className="rounded-xl border p-8 text-center text-muted-foreground">조회할 입출고 내역이 없어요.</div>;
  return <div aria-label="입출고 내역" className="min-h-0 min-w-0 flex-1"><AgGridProvider modules={modules}><AgGridReact<Row>
    columnDefs={columns} defaultColDef={{ resizable: true, sortable: true }} getRowId={({ data }) => data.id}
    onRowClicked={({ data }) => { if (data) onEdit(data); }}
    onCellKeyDown={(event: CellKeyDownEvent<Row>) => { if (event.data && event.event instanceof KeyboardEvent && event.event.key === 'Enter') onEdit(event.data); }}
    rowClassRules={{ 'bg-amber-50': ({ data }) => Boolean(data?.adjustment) }}
    rowData={rows} rowSelection={appGridSingleRowSelection} theme={appGridTheme}
  /></AgGridProvider></div>;
}
