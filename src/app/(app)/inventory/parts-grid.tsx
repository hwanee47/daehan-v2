'use client';

import { AllCommunityModule, type CellKeyDownEvent, type ColDef, type ICellRendererParams } from 'ag-grid-community';
import { AgGridProvider, AgGridReact } from 'ag-grid-react';
import { appGridSingleRowSelection, appGridTheme } from '@/lib/ag-grid';
import type { InventoryPart } from './types';

export type InventoryPartRow = InventoryPart & { stock: number; adjustmentCount: number };
const modules = [AllCommunityModule];
const columns: ColDef<InventoryPartRow>[] = [
  { field: 'model', headerName: '모델', minWidth: 150, flex: 1, cellRenderer: ({ data }: ICellRendererParams<InventoryPartRow>) => data && <span className="font-semibold">{data.model}{data.adjustmentCount > 0 && <span className="ml-2 rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800">보정 {data.adjustmentCount}</span>}</span> },
  { field: 'code', headerName: 'NUT품번', minWidth: 140, flex: 1 },
  { field: 'spec', headerName: '소재규격', minWidth: 130, flex: 1 },
  { field: 'default_partner', headerName: '거래처', minWidth: 130, flex: 1 },
  { field: 'stock', headerName: '현재 재고', width: 120, minWidth: 110, valueFormatter: ({ value }) => (value ?? 0).toLocaleString(), cellClass: ({ value }) => `text-right tabular-nums font-semibold ${value <= 0 ? 'text-destructive' : ''}` },
  { colId: 'status', headerName: '상태', width: 100, minWidth: 90, valueGetter: ({ data }) => data && data.stock <= 0 ? '부족' : '정상', cellRenderer: ({ value }: ICellRendererParams<InventoryPartRow, string>) => <span className={value === '부족' ? 'rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800' : 'rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary'}>{value}</span> },
];

export function PartsGrid({ rows, onSelect }: { rows: InventoryPartRow[]; onSelect: (id: string) => void }) {
  return <div aria-label="소재 재고 목록" className="min-h-0 min-w-0 flex-1"><AgGridProvider modules={modules}><AgGridReact<InventoryPartRow>
    columnDefs={columns} defaultColDef={{ resizable: true, sortable: true }} getRowId={({ data }) => data.id}
    onRowClicked={({ data }) => { if (data) onSelect(data.id); }}
    onCellKeyDown={(event: CellKeyDownEvent<InventoryPartRow>) => { if (event.data && event.event instanceof KeyboardEvent && event.event.key === 'Enter') onSelect(event.data.id); }}
    rowData={rows} rowSelection={appGridSingleRowSelection} theme={appGridTheme}
  /></AgGridProvider></div>;
}
