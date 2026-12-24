import React from 'react';
import { ClipboardList, KeyRound, LogOut, Menu as MenuIcon, PackagePlus, Plus, Search, Settings, ShoppingCart, Store, Truck, UserPlus } from 'lucide-react';
import { Menu } from '../../components/Menu';
import { ThemeToggle } from '../../components/ThemeToggle';
import { NotificationBell } from '../Notifications';
import { Avatar, useWs } from '../ui';
import type { OwnerPage } from './pages';
import type { Where } from './useYard';

const NEW: { title: string; icon: React.ReactNode; to: Where }[] = [
  { title: 'Order for a shop', icon: <ShoppingCart size={16} />, to: { form: { kind: 'order' } } },
  { title: 'Goods that came in', icon: <PackagePlus size={16} />, to: { form: { kind: 'stock' } } },
  { title: 'Task for my team', icon: <ClipboardList size={16} />, to: { page: 'tasks' } },
];
const ADD: typeof NEW = [
  { title: 'Product', icon: <PackagePlus size={16} />, to: { form: { kind: 'product' } } },
  { title: 'Shop', icon: <Store size={16} />, to: { form: { kind: 'retailer' } } },
  { title: 'Manufacturer', icon: <Truck size={16} />, to: { form: { kind: 'manufacturer' } } },
  { title: 'Staff member', icon: <UserPlus size={16} />, to: { form: { kind: 'staff' } } },
];
const onMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform);

/** The top of every page of the owner's app: where you are, the search, what is new, and you. */
export const TopBar: React.FC<{ title: string; group: string; onMenu: () => void; onSearch: () => void; open: (to: Where) => void; go: (p: OwnerPage) => void; onLink: (link: string) => void }> = ({ title, group, onMenu, onSearch, open, go, onLink }) => {
  const { view, logout } = useWs();
  const { me, tenant } = view;
  const list = (items: typeof NEW) =>
    items.map((n) => (
      <button key={n.title} type="button" className="menu-item is-line" onClick={() => open(n.to)}>
        <span className="menu-icon">{n.icon}</span><b>{n.title}</b>
      </button>
    ));
  return (
    <header className="app-top">
      <button type="button" onClick={onMenu} className="app-key md:hidden" aria-label="Open menu">
        <MenuIcon size={19} aria-hidden="true" />
      </button>
      <h2 className="app-where">
        {group && <span>{group}</span>}
        {title}
      </h2>
      <button type="button" className="app-find" onClick={onSearch} aria-label="Search" aria-keyshortcuts="Control+K">
        <Search size={16} aria-hidden="true" />
        <span>Search or do something</span>
        <kbd>{onMac ? '⌘ K' : 'Ctrl K'}</kbd>
      </button>
      <Menu className="app-new" button={<><Plus size={17} aria-hidden="true" /> <span>New</span></>} label="New">
        {() => (
          <>
            {list(NEW)}
            <div className="menu-line" />
            <p className="menu-title">Add to your business</p>
            <div className="grid grid-cols-2">{list(ADD)}</div>
          </>
        )}
      </Menu>
      <span className="hidden lg:inline-flex"><ThemeToggle compact /></span>
      <NotificationBell onOpenLink={onLink} />
      <Menu className="app-me" label={`${me.name}, ${tenant.companyName}`} button={<Avatar name={me.name} size={32} />}>
        {() => (
          <>
            <div className="app-who">
              <Avatar name={me.name} size={40} />
              <div className="min-w-0">
                <b>{me.name}</b>
                <span>{tenant.companyName}</span>
                <span>{tenant.isDemo ? 'Sample company' : `${tenant.planInfo.name} plan${tenant.trialDaysLeft !== null ? `, ${tenant.trialDaysLeft} days left in the trial` : ''}`}</span>
              </div>
            </div>
            <div className="menu-line" />
            <button type="button" className="menu-item is-line" onClick={() => go('settings')}><span className="menu-icon"><Settings size={16} /></span><b>Settings and plan</b></button>
            {!tenant.isDemo && <button type="button" className="menu-item is-line" onClick={() => go('settings')}><span className="menu-icon"><KeyRound size={16} /></span><b>Password and login</b></button>}
            <div className="menu-item is-line lg:hidden" data-stay>
              <ThemeToggle />
            </div>
            <div className="menu-line" />
            <button type="button" className="menu-item is-line" onClick={logout}><span className="menu-icon"><LogOut size={16} /></span><b>{tenant.isDemo ? 'Leave the demo' : 'Log out'}</b></button>
          </>
        )}
      </Menu>
    </header>
  );
};
