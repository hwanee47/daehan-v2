'use server';

import { createClient } from '@/lib/supabase/server';
import type { InventoryData, InventoryPart, InventoryPartner, InventoryTransaction } from './types';

async function client() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('로그인이 필요해요.');
  return supabase;
}

export async function loadInventory(): Promise<InventoryData> {
  const supabase = await client();
  async function readAll(table: string) {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select('*').order('id').range(from, from + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) return rows;
    }
  }
  try {
    const [parts, partners, transactions] = await Promise.all([readAll('inventory_parts'), readAll('inventory_partners'), readAll('inventory_transactions')]);
    return { parts: parts as InventoryPart[], partners: partners as InventoryPartner[], transactions: transactions as InventoryTransaction[], error: null };
  } catch (error) {
    console.error('Failed to load inventory', error instanceof Error ? error.message : 'database error');
    return { parts: [], partners: [], transactions: [], error: '재고 정보를 불러오지 못했어요.' };
  }
}

type Result = { error: string | null };
const clean = (value: FormDataEntryValue | null) => typeof value === 'string' ? value.trim().slice(0, 1000) : '';

export async function saveInventoryPart(form: FormData): Promise<Result> {
  const supabase = await client();
  const id = clean(form.get('id'));
  const model = clean(form.get('model'));
  const code = clean(form.get('code'));
  const spec = clean(form.get('spec'));
  const default_partner = clean(form.get('partner'));
  if (!model || !code || !spec || !default_partner) return { error: '모델, 품번, 소재규격과 거래처를 입력해 주세요.' };
  const record = { model, code, spec, default_partner };
  const { error } = id ? await supabase.from('inventory_parts').update(record).eq('id', id) : await supabase.from('inventory_parts').insert(record);
  return { error: error ? '부품을 저장하지 못했어요.' : null };
}

export async function saveInventoryPartner(form: FormData): Promise<Result> {
  const supabase = await client();
  const name = clean(form.get('name'));
  if (!name) return { error: '거래처 이름을 입력해 주세요.' };
  const { error } = await supabase.from('inventory_partners').insert({ name });
  return { error: error ? '거래처를 저장하지 못했어요.' : null };
}

export async function saveInventoryTransaction(form: FormData): Promise<Result> {
  const supabase = await client();
  const id = clean(form.get('id'));
  const part_id = clean(form.get('part_id'));
  const type = clean(form.get('type'));
  const transaction_date = clean(form.get('date'));
  const parsedDate = new Date(`${transaction_date}T00:00:00.000Z`);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(transaction_date) && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === transaction_date;
  const partner = clean(form.get('partner'));
  const values = ['qty', 'defect', 'shortage', 'surplus'].map((key) => {
    const raw = clean(form.get(key));
    return raw === '' && key !== 'qty' ? 0 : /^\d+$/.test(raw) ? Number(raw) : NaN;
  });
  if (!part_id || !['in', 'out'].includes(type) || !validDate || !partner || values.some((n) => !Number.isSafeInteger(n) || n < 0) || values[0] === 0) return { error: '입출고 정보와 수량을 확인해 주세요.' };
  const [qty, defect, shortage, surplus] = values;
  const record = { part_id, type, transaction_date, partner, qty, defect, shortage, surplus, note: clean(form.get('note')), lot: clean(form.get('lot')), adjustment: '' };
  const { error } = id ? await supabase.from('inventory_transactions').update(record).eq('id', id) : await supabase.from('inventory_transactions').insert(record);
  return { error: error ? '입출고 내역을 저장하지 못했어요.' : null };
}

export async function deleteInventoryTransaction(id: string): Promise<Result> {
  const supabase = await client();
  const { error } = await supabase.from('inventory_transactions').delete().eq('id', id);
  return { error: error ? '내역을 삭제하지 못했어요.' : null };
}

export async function clearInventoryAdjustments(partId: string): Promise<Result> {
  const supabase = await client();
  const { error } = await supabase.from('inventory_transactions').update({ adjustment: '' }).eq('part_id', partId).in('adjustment', ['adjust', 'flip']);
  return { error: error ? '보정 표시를 해제하지 못했어요.' : null };
}
