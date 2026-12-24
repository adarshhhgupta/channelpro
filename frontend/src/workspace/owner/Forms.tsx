import React, { useCallback, useMemo, useState } from 'react';
import { PinReveal } from '../ui';
import { ProductModal, StockInModal, TransferModal, type TransferStart, WarehouseModal } from './InventoryPage';
import { NewOrderModal } from './OrdersPage';
import { useOwner } from './OwnerConsole';
import { MfrModal, ReceiveModal } from './PurchasesPage';
import { ShopDetail, ShopModal } from './ShopsPage';
import { AddStaffModal } from './TeamPage';

/** The forms of the other pages, for the places where a task can be finished without going there. */
export type Form =
  | { kind: 'manufacturer' | 'retailer' | 'staff' | 'order' }
  /** With an `id` it is changed, without one it is new. */
  | { kind: 'warehouse' | 'product'; id?: string }
  /** Goods that came without a purchase order. */
  | { kind: 'stock'; id?: string }
  /** Goods from a purchase order, counted. */
  | { kind: 'receive'; id: string }
  | { kind: 'move'; start?: TransferStart }
  /** A shop with its bills and payments. */
  | { kind: 'shop'; id: string };

const Forms: React.FC<{ form: Form; onClose: () => void; onPin: (name: string, phone: string | null, pin: string) => void }> = ({ form, onClose, onPin }) => {
  const { view } = useOwner();
  switch (form.kind) {
    case 'warehouse':
      return <WarehouseModal warehouse={view.warehouses.find((w) => w.id === form.id) ?? null} onClose={onClose} />;
    case 'manufacturer':
      return <MfrModal mfr={null} onClose={onClose} />;
    case 'product':
      return <ProductModal product={view.products.find((p) => p.id === form.id) ?? null} onClose={onClose} />;
    case 'stock':
      return <StockInModal productId={form.id ?? ''} onClose={onClose} />;
    case 'retailer':
      return <ShopModal shop={null} onClose={onClose} />;
    case 'staff':
      return <AddStaffModal onClose={onClose} onAdded={onPin} />;
    case 'order':
      return <NewOrderModal onClose={onClose} />;
    case 'receive':
      return <ReceiveModal id={form.id} onClose={onClose} />;
    case 'move':
      return <TransferModal start={form.start} onClose={onClose} />;
    case 'shop':
      return <ShopDetail id={form.id} onClose={onClose} />;
  }
};

/** Opens any of the forms from anywhere. `node` has to be on the page. */
export function useForms() {
  const { view } = useOwner();
  const [form, setForm] = useState<Form | null>(null);
  const [pin, setPin] = useState<{ name: string; phone: string | null; pin: string } | null>(null);
  const close = useCallback(() => setForm(null), []);
  // Stock belongs to a product and lies in a godown, so those come first.
  const first: Form | null = !view.warehouses.length ? { kind: 'warehouse' } : !view.products.length ? { kind: 'product' } : null;
  const needed = first?.kind;
  const show = useCallback((to: Form) => setForm(to.kind === 'stock' && needed ? { kind: needed } : to), [needed]);
  const onPin = useCallback((name: string, phone: string | null, given: string) => {
    setForm(null);
    setPin({ name, phone, pin: given });
  }, []);
  const node = useMemo(
    () => (
      <>
        {form && <Forms form={form} onClose={close} onPin={onPin} />}
        {pin && <PinReveal {...pin} code={view.tenant.code} onClose={() => setPin(null)} />}
      </>
    ),
    [form, pin, close, onPin, view.tenant.code]
  );
  return { show, node };
}
