export type InventoryPart = { id: string; model: string; code: string; spec: string; default_partner: string };
export type InventoryPartner = { id: string; name: string };
export type InventoryTransaction = { id: string; part_id: string; type: 'in' | 'out'; qty: number; defect: number; shortage: number; surplus: number; transaction_date: string; note: string; partner: string; lot: string; adjustment: string | null; legacy_created_at: number | null; created_at: string };
export type InventoryData = { parts: InventoryPart[]; partners: InventoryPartner[]; transactions: InventoryTransaction[]; error: string | null };
