'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AllCommunityModule, type ColDef } from 'ag-grid-community';
import { AgGridProvider, AgGridReact } from 'ag-grid-react';
import { Button } from '@/components/ui/button';
import { SearchConditions } from '@/components/ui/search-conditions';
import { appGridTheme } from '@/lib/ag-grid';
import { InventoryEditorPanel } from './editor-panel';
import { dateReport } from './date-report.mjs';
import { loadInventoryDateReport } from './actions';
import type { InventoryData } from './types';

type Row = { date: string; model: string; code: string; spec: string; partner: string; type: string; qty: number; defect: number; shortage: number; surplus: number; lot: string; note: string };
const columns: ColDef<Row>[] = [
  { field: 'date', headerName: '날짜', width: 120 }, { field: 'model', headerName: '모델', width: 120 },
  { field: 'code', headerName: 'NUT품번', width: 130 }, { field: 'spec', headerName: '소재규격', width: 130 },
  { field: 'partner', headerName: '거래처/납품처', width: 150 }, { field: 'type', headerName: '구분', width: 85, cellRenderer: ({ value }: { value: string }) => <span className={value === '입고' ? 'font-semibold text-emerald-700' : 'font-semibold text-destructive'}>{value}</span> },
  { field: 'qty', headerName: '수량', width: 85 }, { field: 'defect', headerName: '불량', width: 85 },
  { field: 'shortage', headerName: '소재-', width: 85 }, { field: 'surplus', headerName: '소재+', width: 85 },
  { field: 'lot', headerName: '열처리 LOT', width: 140 }, { field: 'note', headerName: '메모', minWidth: 180, flex: 1 },
];
const modules = [AllCommunityModule];
function dateAgo(days: number) { const date = new Date(); date.setDate(date.getDate() - days); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }

export function DateReportPanel({ onClose }: { onClose: () => void }) {
  const [from, setFrom] = useState(() => dateAgo(0));
  const [to, setTo] = useState(() => dateAgo(0));
  const [applied, setApplied] = useState(() => ({ from: dateAgo(0), to: dateAgo(0) }));
  const [data, setData] = useState<InventoryData>({ parts: [], partners: [], transactions: [], error: null });
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const search = useCallback(async (start: string, end: string) => {
    const id = ++requestId.current;
    setPending(true); setError('');
    try {
      const result = await loadInventoryDateReport(start, end);
      if (id !== requestId.current) return;
      if (result.error) { setError(result.error); return; }
      setData(result); setApplied({ from: start, to: end });
    } catch { if (id === requestId.current) setError('날짜별 내역을 불러오지 못했어요.'); }
    finally { if (id === requestId.current) setPending(false); }
  }, []);
  useEffect(() => {
    const day = dateAgo(0);
    let active = true;
    void loadInventoryDateReport(day, day).then((result) => {
      if (!active) return;
      if (result.error) setError(result.error); else setData(result);
    }).catch(() => { if (active) setError('날짜별 내역을 불러오지 못했어요.'); }).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, []);
  const report = dateReport(data.parts, data.transactions, applied.from, applied.to);
  const rows: Row[] = report.rows.map(({ part, transaction: t }) => ({ date: t.transaction_date, model: part.model, code: part.code, spec: part.spec, partner: t.partner || part.default_partner, type: t.type === 'in' ? '입고' : '출고', qty: t.qty, defect: t.defect, shortage: t.shortage, surplus: t.surplus, lot: t.lot, note: t.note }));
  const print = () => {
    const frame = document.createElement('iframe');
    frame.title = '날짜별 입출고 내역 인쇄';
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
    document.body.append(frame);
    const printWindow = frame.contentWindow;
    const doc = frame.contentDocument;
    if (!printWindow || !doc) { frame.remove(); return; }
    doc.title = '날짜별 입출고 내역';
    const style = doc.createElement('style'); style.textContent = '@page{size:A4 landscape;margin:0}*{box-sizing:border-box}body{margin:0;padding:10mm;color:#1e293b;font:11px/1.5 Arial,"Apple SD Gothic Neo",sans-serif}h1{margin:0 0 8px;font-size:18px}p{margin:0 0 14px;font-size:14px}table{width:100%;border-collapse:collapse;table-layout:fixed;font:inherit}thead{display:table-header-group}tr{break-inside:avoid}th,td{padding:7px 8px;border-bottom:1px solid #999;text-align:left;vertical-align:top;white-space:pre-wrap;overflow-wrap:break-word}th{font-weight:700;white-space:nowrap}th:nth-child(1){width:7%}th:nth-child(2){width:8%}th:nth-child(3){width:7%}th:nth-child(4){width:6%}th:nth-child(5){width:9%}th:nth-child(6){width:5%}th:nth-child(7),th:nth-child(8),th:nth-child(9),th:nth-child(10){width:4%}th:nth-child(11){width:20%}th:nth-child(12){width:22%}td:nth-child(1),td:nth-child(4),th:nth-child(1),th:nth-child(4){white-space:nowrap}td:nth-child(n+7):nth-child(-n+10),th:nth-child(n+7):nth-child(-n+10){text-align:right}td:nth-child(11),th:nth-child(11){padding-left:30px}.in{color:#00966e;font-weight:700}.out{color:#e03434;font-weight:700}'; doc.head.append(style);
    const heading = doc.createElement('h1'); heading.textContent = `입출고 내역 · ${applied.from} ~ ${applied.to}`; doc.body.append(heading);
    const summary = doc.createElement('p'); summary.textContent = `입고 ${report.summary.inCount.toLocaleString('ko-KR')}건 / 수량 ${report.summary.inQty.toLocaleString('ko-KR')}　 출고 ${report.summary.outCount.toLocaleString('ko-KR')}건 / 수량 ${report.summary.outQty.toLocaleString('ko-KR')}`; doc.body.append(summary);
    const table = doc.createElement('table'); const header = table.createTHead().insertRow();
    for (const col of columns) { const th = doc.createElement('th'); th.textContent = col.headerName ?? ''; header.append(th); }
    const body = table.createTBody(); for (const row of rows) { const tr = body.insertRow(); for (const col of columns) { const td = tr.insertCell(); const value = row[col.field as keyof Row]; td.textContent = typeof value === 'number' ? (value === 0 ? '' : value.toLocaleString('ko-KR')) : String(value ?? ''); if (col.field === 'type') td.className = row.type === '입고' ? 'in' : 'out'; } }
    doc.body.append(table);
    printWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
    printWindow.focus(); printWindow.print();
  };
  return <InventoryEditorPanel title="날짜별 입출고 내역" description="모든 소재의 기간별 입출고 내역을 확인해요." onClose={onClose} wide>
    <SearchConditions summary={`${applied.from || '시작일 없음'} ~ ${applied.to || '종료일 없음'}`}>
      <div className="flex flex-wrap items-end gap-2 p-4">
        <label className="min-w-0 flex-1 text-sm sm:w-48 sm:flex-none">시작일<input className="mt-1 h-12 w-full rounded-sm border border-input bg-background px-3" type="date" value={from} onChange={(e) => { const value = e.target.value; setFrom(value); if (value && to && value > to) setTo(value); }} /></label>
        <label className="min-w-0 flex-1 text-sm sm:w-48 sm:flex-none">종료일<input className="mt-1 h-12 w-full rounded-sm border border-input bg-background px-3" type="date" value={to} onChange={(e) => { const value = e.target.value; setTo(value); if (value && from && value < from) setFrom(value); }} /></label>
        {([['오늘', 0], ['어제', 1], ['최근 7일', 6]] as const).map(([label, days]) => <Button key={label} onClick={() => { setFrom(dateAgo(days)); setTo(dateAgo(days === 6 ? 0 : days)); }} variant="secondary">{label}</Button>)}
        <Button disabled={pending || !from || !to} onClick={() => void search(from, to)}>{pending ? '조회 중' : '조회'}</Button>
        <Button disabled={pending} onClick={() => { const day = dateAgo(0); setFrom(day); setTo(day); void search(day, day); }} variant="secondary">초기화</Button>
      </div>
    </SearchConditions>
    {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
    <div className="my-4 flex flex-wrap items-center justify-between gap-3"><p className="text-sm">입고 {report.summary.inCount.toLocaleString()}건 / 수량 {report.summary.inQty.toLocaleString()} · 출고 {report.summary.outCount.toLocaleString()}건 / 수량 {report.summary.outQty.toLocaleString()}</p><Button disabled={pending || !rows.length} onClick={print} variant="secondary">인쇄</Button></div>
    {rows.length ? <div className="h-[min(65vh,800px)] w-full"><AgGridProvider modules={modules}><AgGridReact<Row> columnDefs={columns} defaultColDef={{ resizable: true, sortable: true }} rowData={rows} theme={appGridTheme} /></AgGridProvider></div> : <p className="border p-6 text-center text-sm text-muted-foreground">해당 기간에 입출고 내역이 없어요.</p>}
  </InventoryEditorPanel>;
}
