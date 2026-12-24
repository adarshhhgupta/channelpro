import React from 'react';
import {
  Boxes, ClipboardList, FileText, HelpCircle, History, Home, Map as MapIcon, MessageCircle, Settings, ShieldAlert, ShoppingCart, Store, TrendingUp, Truck, Users, Wallet, Warehouse,
} from 'lucide-react';

export type OwnerPage = 'overview' | 'yard' | 'orders' | 'inventory' | 'shops' | 'purchases' | 'team' | 'tasks' | 'money' | 'reports' | 'settings' | 'forecast' | 'routes' | 'risk' | 'ask' | 'whatsapp' | 'history';

export interface PageInfo {
  id: OwnerPage;
  label: string;
  icon: React.ReactNode;
  /** Other words people look for it with. */
  words: string;
}
/** Every page of the owner's app, in the order of the menu. */
export const GROUPS: { group: string; pages: PageInfo[] }[] = [
  {
    group: '',
    pages: [
      { id: 'overview', label: 'Overview', icon: <Home size={16} />, words: 'home start dashboard today' },
      { id: 'yard', label: '3D yard', icon: <Warehouse size={16} />, words: 'godown gate racks desk bay bank picture' },
    ],
  },
  {
    group: 'Sell',
    pages: [
      { id: 'orders', label: 'Orders', icon: <ShoppingCart size={16} />, words: 'approve sales delivery cancel' },
      { id: 'whatsapp', label: 'WhatsApp orders', icon: <MessageCircle size={16} />, words: 'messages chat' },
      { id: 'routes', label: 'Delivery routes', icon: <MapIcon size={16} />, words: 'map stops van plan' },
      { id: 'shops', label: 'Retail shops', icon: <Store size={16} />, words: 'customers retailers credit limit payment' },
    ],
  },
  {
    group: 'Stock',
    pages: [
      { id: 'inventory', label: 'Products & godowns', icon: <Boxes size={16} />, words: 'stock inventory price warehouse move' },
      { id: 'forecast', label: 'Forecast & reorder', icon: <TrendingUp size={16} />, words: 'demand prediction machine learning' },
      { id: 'purchases', label: 'Manufacturers', icon: <Truck size={16} />, words: 'purchase orders suppliers companies' },
    ],
  },
  {
    group: 'People',
    pages: [
      { id: 'team', label: 'Team & attendance', icon: <Users size={16} />, words: 'staff employees pin login salary' },
      { id: 'tasks', label: 'Tasks', icon: <ClipboardList size={16} />, words: 'work to do' },
      { id: 'reports', label: 'Day reports', icon: <FileText size={16} />, words: 'evening' },
    ],
  },
  {
    group: 'Owner only',
    pages: [
      { id: 'money', label: 'Money & profit', icon: <Wallet size={16} />, words: 'bills invoices cash deposit bank expenses receivables overdue payments' },
      { id: 'risk', label: 'Risk alerts', icon: <ShieldAlert size={16} />, words: 'late payment warning' },
      { id: 'ask', label: 'Ask a question', icon: <HelpCircle size={16} />, words: 'ai assistant help' },
      { id: 'history', label: 'Change history', icon: <History size={16} />, words: 'audit log who' },
      { id: 'settings', label: 'Settings & plan', icon: <Settings size={16} />, words: 'password email recovery code company gstin razorpay' },
    ],
  },
];
export const PAGES = GROUPS.flatMap((g) => g.pages);
