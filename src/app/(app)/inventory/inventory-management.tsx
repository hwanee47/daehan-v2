'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { BarChart3, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { WorkspaceBreadcrumb } from '@/components/layout/workspace-breadcrumb';
import { Select } from '@/components/ui/select';
import { SearchConditions } from '@/components/ui/search-conditions';
import { InventoryEditorPanel, InventoryPanelCancel } from './editor-panel';
import { TransactionGrid } from './transaction-grid';
import { PartsGrid } from './parts-grid';
import { DateReportPanel } from './date-report-panel';
import { clearInventoryAdjustments, deleteInventoryTransaction, loadInventory, saveInventoryPart, saveInventoryPartner, saveInventoryTransaction } from './actions';
import type { InventoryData, InventoryPart } from './types';
import { downloadXlsx } from './xlsx-writer';
import { inventoryDelta, inventoryIndex, inventoryTimeline, inventoryUsage } from './calculations.mjs';

const input = 'h-11 w-full rounded-sm border border-input bg-background px-3';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const blank: InventoryData = { parts: [], partners: [], transactions: [], error: null };

export function InventoryManagement() {
  const [data, setData] = useState<InventoryData>(blank);
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [draftQuery, setDraftQuery] = useState('');
  const [searchPending, setSearchPending] = useState(false);
  const requestId = useRef(0);
  const [selectedId, setSelectedId] = useState('');
  const [editPart, setEditPart] = useState<InventoryPart | null>(null);
  const [showPart, setShowPart] = useState(false);
  const [txnId, setTxnId] = useState('');
  const [showTxn, setShowTxn] = useState(false);
  const [txnType, setTxnType] = useState<'in' | 'out'>('in');
  const [stockFilter, setStockFilter] = useState('all');
  const [adjustmentOnly, setAdjustmentOnly] = useState(false);
  const [detailAdjustmentOnly, setDetailAdjustmentOnly] = useState(false);
  const [partnerFilter, setPartnerFilter] = useState('');
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [dateReportOpen, setDateReportOpen] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [appliedDates, setAppliedDates] = useState({ from: '', to: '' });
  const refresh = useCallback(async () => { const id = ++requestId.current; setSearchPending(true); try { const result = await loadInventory(); if (id !== requestId.current) return false; if (result.error) { setMessage(result.error); return false; } setData(result); return true; } catch { if (id === requestId.current) setMessage('재고 정보를 불러오지 못했어요.'); return false; } finally { if (id === requestId.current) { setLoading(false); setSearchPending(false); } } }, []);
  useEffect(() => { let active = true; void loadInventory().then((result) => { if (active) setData(result); }).catch(() => { if (active) setMessage('재고 정보를 불러오지 못했어요.'); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  const index = useMemo(() => inventoryIndex(data.transactions), [data.transactions]);
  const selected = data.parts.find((part) => part.id === selectedId);
  const transactions = useMemo(() => inventoryTimeline(index.byPart.get(selectedId) ?? []), [index, selectedId]);
  const filteredTransactions = transactions.filter((t) => (!appliedDates.from || t.transaction_date >= appliedDates.from) && (!appliedDates.to || t.transaction_date <= appliedDates.to) && (!detailAdjustmentOnly || t.adjustment));
  const usage = inventoryUsage(transactions);
  const stock = (partId: string) => index.stock.get(partId) ?? 0;
  const partnerParts = data.parts.filter((p) => !partnerFilter || p.default_partner === partnerFilter || index.byPartner.get(partnerFilter)?.has(p.id));
  const inStockCount = partnerParts.filter((p) => stock(p.id) > 0).length;
  const totalStock = partnerParts.reduce((sum, p) => sum + stock(p.id), 0);
  const partnerPartIds = new Set(partnerParts.map((p) => p.id));
  const txnCount = data.transactions.filter((t) => partnerPartIds.has(t.part_id)).length;
  const adjustmentCounts = index.adjustments;
  const shownParts = partnerParts.filter((p) => (!adjustmentOnly || adjustmentCounts.has(p.id)) && [p.model, p.code, p.spec, p.default_partner].join(' ').toLowerCase().includes(query.toLowerCase()) && (stockFilter === 'all' || (stockFilter === 'in' ? stock(p.id) > 0 : stock(p.id) <= 0))).sort((a, b) => a.model.localeCompare(b.model, 'ko') || a.code.localeCompare(b.code, 'ko'));
  const selectPart = (id: string) => { setSelectedId(id); setShowTxn(false); setDetailAdjustmentOnly(false); };
  const statusBadge = (value: number) => <span className={value <= 0 ? 'inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800' : 'inline-flex rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary'}>{value <= 0 ? '부족' : '정상'}</span>;
  const save = (action: (form: FormData) => Promise<{ error: string | null }>, form: HTMLFormElement, done?: () => void) => {
    const formData = new FormData(form);
    startTransition(async () => { try { const result = await action(formData); if (result.error) { setMessage(result.error); return; } setMessage('저장했어요.'); done?.(); await refresh(); } catch { setMessage('저장하지 못했어요.'); } });
  };
  const editTxn = transactions.find((t) => t.id === txnId);
  const exportTransactions = async () => {
    const rows = [['모델', '품번', '소재규격', '날짜', '구분', '수량', '불량', '소재-', '소재+', '잔여 재고', '거래처', '열처리 LOT', '메모', '보정']];
    for (const t of filteredTransactions) rows.push([selected?.model ?? '', selected?.code ?? '', selected?.spec ?? '', t.transaction_date, t.type === 'in' ? '입고' : '출고', String(t.qty), String(t.defect), String(t.shortage), String(t.surplus), String(t.balance), t.partner, t.lot, t.note, t.adjustment ?? '']);
    try { await downloadXlsx(rows, '재고관리-입출고내역.xlsx', '입출고 내역'); } catch { setMessage('엑셀 파일을 만들지 못했어요.'); }
  };
  const exportAllTransactions = async () => {
    const rows = [['모델', 'NUT품번', '소재규격', '거래처', '날짜', '구분', '수량', '불량 수량', '소재- 수량', '소재+ 수량', '잔여 재고', '거래처/납품처', '열처리 LOT No.', '메모']];
    for (const part of shownParts) {
      const timeline = inventoryTimeline(index.byPart.get(part.id) ?? []);
      for (const t of [...timeline].reverse()) {
        if (partnerFilter && t.partner !== partnerFilter) continue;
        rows.push([part.model, part.code, part.spec, part.default_partner, t.transaction_date, t.type === 'in' ? '입고' : '출고', String(t.qty), String(t.defect), String(t.shortage), String(t.surplus), String(t.balance), t.partner, t.lot, t.note]);
      }
    }
    try { await downloadXlsx(rows, '재고관리-전체입출고내역.xlsx', '입출고 내역'); } catch { setMessage('엑셀 파일을 만들지 못했어요.'); }
  };
  const setPeriod = (period: 'all' | '3m' | '6m' | 'year') => {
    if (period === 'all') { setFromDate(''); setToDate(''); return; }
    const date = new Date();
    if (period === 'year') date.setMonth(0, 1);
    else date.setMonth(date.getMonth() - (period === '3m' ? 3 : 6));
    setFromDate(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`);
    setToDate('');
  };
  if (loading) return <><WorkspaceBreadcrumb current="재고관리" parent="재고관리" /><p role="status">재고 정보를 불러오는 중이에요.</p></>;
  if (data.error) return <><WorkspaceBreadcrumb current="재고관리" parent="재고관리" /><p role="alert">{data.error}</p></>;
  return <div className="flex h-full min-h-0 flex-col gap-4">
    <div className="flex min-h-9 shrink-0 items-center justify-between gap-3 [&>nav]:mb-0"><WorkspaceBreadcrumb current="재고관리" parent="재고관리" />{selected && <Button className="h-9 shrink-0" onClick={() => { setSelectedId(''); setShowTxn(false); setShowPart(false); }} variant="ghost">← 목록으로</Button>}</div>
    {message && <p aria-live="polite" className="rounded-xl bg-muted p-3">{message}</p>}
    {!selected && <><div className="flex shrink-0 flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">소재 재고 리스트</h2><div className="flex flex-wrap items-center gap-2"><div className="flex min-w-0 items-center gap-2 text-sm"><span className="shrink-0 whitespace-nowrap">거래처</span><Select aria-label="거래처" className="h-11 w-40" value={partnerFilter ? `partner:${partnerFilter}` : "all"} onValueChange={(value) => setPartnerFilter(value === "all" ? "" : value.slice("partner:".length))} options={[{ label: "전체 거래처", value: "all" }, ...data.partners.map((partner) => ({ label: partner.name, value: `partner:${partner.name}` }))]} /></div><Button onClick={() => { setMessage(''); setPartnerOpen(true); }} variant="secondary">거래처 관리</Button></div></div>
    <div className="grid shrink-0 grid-cols-2 gap-3 @min-[768px]/workspace:grid-cols-5">{([['등록 부품', partnerParts.length, ''], ['총 재고 수량', totalStock, ''], ['재고 있음', inStockCount, 'in'], ['재고 없음', partnerParts.length - inStockCount, 'out'], ['총 거래 내역', txnCount, '']] as const).map(([label, value, filter]) => filter ? <button aria-pressed={stockFilter === filter} className="rounded-xl border p-4 text-left hover:bg-muted aria-pressed:border-primary" key={label} onClick={() => setStockFilter(stockFilter === filter ? 'all' : filter)} type="button"><span className="block text-sm text-muted-foreground">{label}</span><span className={`mt-1 block text-xl font-semibold ${filter === 'out' && value > 0 ? 'text-destructive' : stockFilter === filter ? 'text-primary' : ''}`}>{value.toLocaleString()}</span></button> : <div className="rounded-xl border p-4" key={label}><span className="block text-sm text-muted-foreground">{label}</span><span className="mt-1 block text-xl font-semibold">{value.toLocaleString()}</span></div>)}</div>
    <form className="flex shrink-0 flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void refresh().then((ok) => { if (ok) setQuery(draftQuery.trim()); }); }}><label className="min-w-52 flex-1 text-sm font-semibold">검색<input className={`${input} mt-2`} onChange={(e) => setDraftQuery(e.target.value)} placeholder="모델, 품번, 규격, 거래처" value={draftQuery} /></label><Button disabled={searchPending} type="submit">{searchPending ? '조회 중' : '조회'}</Button><Button disabled={searchPending} onClick={() => { setDraftQuery(''); void refresh().then((ok) => { if (ok) { setQuery(''); setPartnerFilter(''); setStockFilter('all'); setAdjustmentOnly(false); } }); }} type="button" variant="secondary">초기화</Button><Button aria-pressed={adjustmentOnly} onClick={() => setAdjustmentOnly(!adjustmentOnly)} type="button" variant={adjustmentOnly ? "default" : "secondary"}>보정 확인 ({adjustmentCounts.size})</Button><Button onClick={() => setDateReportOpen(true)} type="button" variant="secondary">날짜별 내역</Button><Button onClick={() => void exportAllTransactions()} type="button" variant="secondary">내역 엑셀</Button><Button onClick={() => { setEditPart(null); setShowPart(true); }} type="button">부품 등록</Button></form>
    </>}
    {showPart && <InventoryEditorPanel key={`part-${editPart?.id ?? "new"}`} title={editPart ? "부품 수정" : "부품 등록"} description="부품 정보를 입력해 주세요." pending={pending} onClose={() => setShowPart(false)}>{message && <p role="status" className="mb-3 text-sm">{message}</p>}<form className="grid gap-3 rounded-xl border p-4 @min-[640px]/workspace:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(saveInventoryPart, e.currentTarget, () => setShowPart(false)); }}>
      <input name="id" type="hidden" value={editPart?.id ?? ''} />
      {([['model', '모델', editPart?.model], ['code', '품번', editPart?.code], ['spec', '소재규격', editPart?.spec], ['partner', '기본 거래처', editPart?.default_partner]] as const).map(([name, label, value]) => <label className="text-sm" key={name}>{label}<input className={`${input} mt-1`} defaultValue={value ?? ''} name={name} required /></label>)}
      <div className="flex gap-2"><Button disabled={pending} type="submit">저장</Button><InventoryPanelCancel /></div>
    </form></InventoryEditorPanel>}
    <div className="min-h-0 flex-1">
    {!selected && <section aria-label="부품 목록" className="flex h-full min-h-0 flex-col">
      {shownParts.length === 0 ? <div className="rounded-xl border p-8 text-center text-muted-foreground">{data.parts.length ? '조건에 맞는 부품이 없어요.' : '등록된 부품이 없어요.'}</div> : <PartsGrid rows={shownParts.map((part) => ({ ...part, stock: stock(part.id), adjustmentCount: adjustmentCounts.get(part.id) ?? 0 }))} onSelect={selectPart} />}

    </section>}
    <section className={selected ? "flex h-full min-h-0 flex-col" : undefined}>{selected ? <><div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{selected.model} / {selected.code}</h2><div className="flex gap-2"><Button onClick={() => { setEditPart(selected); setShowPart(true); }} variant="secondary">수정</Button><Button className="bg-emerald-700 text-white hover:bg-emerald-800" onClick={() => { setTxnId(''); setTxnType('in'); setShowTxn(true); }}>＋ 입고</Button><Button onClick={() => { setTxnId(''); setTxnType('out'); setShowTxn(true); }} variant="destructive">－ 출고(납품)</Button></div></div><div className="mb-4 flex shrink-0 flex-wrap items-baseline gap-4 rounded-xl border p-4"><span className="text-sm text-muted-foreground">규격 {selected.spec} · {selected.default_partner}</span><span className="font-semibold">총 입고 {transactions.filter((t) => t.type === 'in').reduce((sum, t) => sum + t.qty, 0).toLocaleString()}개</span><span className={`font-semibold ${stock(selected.id) <= 0 ? 'text-destructive' : ''}`}>현재 재고 {stock(selected.id).toLocaleString()}개</span>{statusBadge(stock(selected.id))}</div>
      {showTxn && <InventoryEditorPanel key={`transaction-${txnId || "new"}`} title={editTxn ? "입출고 수정" : txnType === "in" ? "입고 등록" : "출고 등록"} description="입출고 정보를 입력해 주세요." pending={pending} onClose={() => setShowTxn(false)}>{message && <p role="status" className="mb-3 text-sm">{message}</p>}<form className="mb-4 grid gap-3 rounded-xl border p-4 @min-[640px]/workspace:grid-cols-2" key={txnId} onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const fields = new FormData(form); if (fields.get('type') === 'out') { const deduction = Number(fields.get('qty')) + Number(fields.get('defect')) + Number(fields.get('shortage')) - Number(fields.get('surplus')); const available = stock(selected.id) - (editTxn ? inventoryDelta(editTxn) : 0); if (deduction > available && !window.confirm(`현재 재고(${available.toLocaleString()}개)를 초과해요. 마이너스 재고로 처리할까요?`)) return; } save(saveInventoryTransaction, form, () => setShowTxn(false)); }}><input name="id" type="hidden" value={txnId} /><input name="part_id" type="hidden" value={selected.id} /><div className="grid gap-1"><span>구분</span><Select aria-label="입출고 구분" className="h-11" name="type" value={txnType} onValueChange={(value) => setTxnType(value === "out" ? "out" : "in")} options={[{ label: "입고", value: "in" }, { label: "출고", value: "out" }]} /></div><label>날짜<input className={`${input} mt-1`} defaultValue={editTxn?.transaction_date ?? today()} name="date" required type="date" /></label>{([['qty','수량',editTxn?.qty],['defect','불량',editTxn?.defect],['shortage','소재 부족',editTxn?.shortage],['surplus','소재 과다',editTxn?.surplus]] as const).map(([name,label,value]) => <label key={name}>{label}<input className={`${input} mt-1`} defaultValue={value ?? (name === 'qty' ? '' : 0)} min={name === 'qty' ? 1 : 0} name={name} required type="number" /></label>)}{([['partner','거래처',editTxn?.partner ?? selected.default_partner],['lot','열처리 LOT',editTxn?.lot]] as const).map(([name,label,value]) => <label key={name}>{label}<input className={`${input} mt-1`} defaultValue={value ?? ''} name={name} required={name === 'partner'} /></label>)}<label>메모<textarea className="mt-1 min-h-24 w-full rounded-sm border border-input bg-background p-3" defaultValue={editTxn?.note ?? ''} name="note" /></label><div className="flex flex-wrap gap-2">{editTxn && <Button disabled={pending} onClick={() => { if (!window.confirm("이 입출고 내역을 삭제할까요?")) return; startTransition(async () => { try { const result = await deleteInventoryTransaction(editTxn.id); if (result.error) { setMessage(result.error); return; } setShowTxn(false); setMessage("삭제했어요."); await refresh(); } catch { setMessage("삭제하지 못했어요."); } }); }} type="button" variant="destructive">삭제</Button>}<Button disabled={pending} type="submit">저장</Button><InventoryPanelCancel /></div></form></InventoryEditorPanel>}
      <details className="group/usage mb-4 shrink-0 border-y border-border bg-background">
        <summary className="flex h-12 cursor-pointer list-none items-center justify-between gap-3 px-3 text-sm font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2"><BarChart3 aria-hidden="true" className="size-[18px]" />사용량 분석</span>
          <ChevronDown aria-hidden="true" className="size-[18px] shrink-0 transition-transform group-open/usage:rotate-180" />
        </summary>
        <div className="border-t border-border p-4">
          {usage ? <>
            <dl className="grid grid-cols-2 gap-3 @min-[768px]/workspace:grid-cols-4">
              {[
                ['일평균 출고', usage.daily.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })],
                ['월평균 출고', Math.round(usage.monthly).toLocaleString('ko-KR')],
                ['총 출고', usage.total.toLocaleString('ko-KR')],
                ['관측 기간', `${usage.days.toLocaleString('ko-KR')}일`],
              ].map(([label, value]) => <div className="min-w-0 rounded-xl border border-border bg-muted/40 p-4 text-center" key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-2 break-words text-xl font-semibold tabular-nums">{value}</dd></div>)}
            </dl>
            <p className="mt-3 text-sm text-muted-foreground">{usage.first} ~ {usage.last}</p>
          </> : <p className="text-sm text-muted-foreground">출고 내역이 없어 사용량을 계산할 수 없어요.</p>}
        </div>
      </details>
      {transactions.some((t) => t.adjustment) && <div className="mb-3 flex shrink-0 flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><span className="mr-auto">자동 보정된 내역 {transactions.filter((t) => t.adjustment).length}건</span><Button onClick={() => setDetailAdjustmentOnly(!detailAdjustmentOnly)} variant="secondary">{detailAdjustmentOnly ? '전체 내역 보기' : '보정 내역만 보기'}</Button><Button disabled={pending} onClick={() => { if (!window.confirm('이 부품의 보정 표시를 모두 해제할까요? 내역은 유지돼요.')) return; startTransition(async () => { try { const result = await clearInventoryAdjustments(selected.id); if (result.error) { setMessage(result.error); return; } setDetailAdjustmentOnly(false); setMessage('보정 표시를 해제했어요.'); await refresh(); } catch { setMessage('보정 표시를 해제하지 못했어요.'); } }); }} variant="secondary">보정 표시 모두 해제</Button></div>}
      <SearchConditions className="mb-3 shrink-0" summary={appliedDates.from || appliedDates.to ? `${appliedDates.from || '시작일 없음'} ~ ${appliedDates.to || '종료일 없음'}` : undefined}>
        <div className="flex flex-wrap gap-2 px-4 pt-4">{([['전체', 'all'], ['최근 3개월', '3m'], ['최근 6개월', '6m'], ['올해', 'year']] as const).map(([label, period]) => <Button key={period} onClick={() => setPeriod(period)} type="button" variant="secondary">{label}</Button>)}</div>
        <div className="grid gap-4 p-4 @min-[640px]/workspace:grid-cols-2 @min-[640px]/workspace:p-6">
          <label className="text-sm">조회 시작일<input className="mt-1 h-12 w-full rounded-sm border border-input bg-background px-3" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></label>
          <label className="text-sm">조회 종료일<input className="mt-1 h-12 w-full rounded-sm border border-input bg-background px-3" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} /></label>
        </div>
        <div className="flex gap-2 px-4 pb-4"><Button disabled={searchPending} onClick={() => void refresh().then((ok) => { if (ok) setAppliedDates({ from: fromDate, to: toDate }); })} type="button">{searchPending ? '조회 중' : '조회'}</Button><Button disabled={searchPending} onClick={() => { setFromDate(''); setToDate(''); void refresh().then((ok) => { if (ok) { setAppliedDates({ from: '', to: '' }); setDetailAdjustmentOnly(false); } }); }} type="button" variant="secondary">초기화</Button></div>
      </SearchConditions>
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2"><div><h3 className="font-semibold">입출고 내역</h3><p className="text-sm text-muted-foreground">행을 선택하면 수정할 수 있어요.</p></div><Button onClick={() => void exportTransactions()} variant="secondary">엑셀 다운로드</Button></div><TransactionGrid rows={[...filteredTransactions].reverse()} onEdit={(t) => { setMessage(''); setTxnId(t.id); setTxnType(t.type); setShowTxn(true); }} /></> : null}</section></div>
    {dateReportOpen && <DateReportPanel onClose={() => setDateReportOpen(false)} />}
    {partnerOpen && <InventoryEditorPanel title="거래처 관리" description="거래처를 확인하고 새 거래처를 등록해요." pending={pending} onClose={() => setPartnerOpen(false)}>
      {message && <p aria-live="polite" className="mb-3 text-sm">{message}</p>}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; save(saveInventoryPartner, form, () => { form.reset(); setPartnerOpen(false); }); }}><label className="min-w-0 flex-1"><span className="sr-only">거래처 이름</span><input className={input} name="name" placeholder="거래처 이름" required /></label><Button disabled={pending} type="submit">추가</Button></form>
      <ul className="mt-4 space-y-2">{data.partners.map((partner) => <li className="rounded-xl border px-4 py-3" key={partner.id}>{partner.name}</li>)}</ul>{data.partners.length === 0 && <p className="mt-4 text-sm text-muted-foreground">등록된 거래처가 없어요.</p>}
    </InventoryEditorPanel>}
  </div>;
}
