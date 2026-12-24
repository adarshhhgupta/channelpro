import React, { useCallback, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { LogoMark } from '../components/Logo';
import { go, Link, useAddress } from '../lib/address';
import { asking, session } from './api';
import { type Day, useDay } from './day';
import { demo } from './demo';
import { type Account, viewFor } from './engine';
import { CATEGORY_LABEL } from './ui';
import { type Act, useWorkspace, Workspace } from './useWorkspace';

/**
 * The live demo at `/demo`: the real app with a sample company, without any login. The strip on top lets the
 * visitor look at it as somebody else, start a working day, and go on to an account of their own.
 */

const RANK = { owner: 0, staff: 1, retailer: 2, manufacturer: 3 };
const nameOf = (a: Account) =>
  a.role === 'owner' ? `Owner: ${a.name.split(' ')[0]}` : a.role === 'staff' ? `${CATEGORY_LABEL[a.staffCategory!]}: ${a.name.split(' ')[0]}` : `${a.role === 'retailer' ? 'Shop' : 'Manufacturer'}: ${a.name}`;
/** `/demo?as=delivery` shows it as the first delivery agent. Others are named by their id. */
const find = (people: Account[], as: string | null) => people.find((a) => a.id === as || a.staffCategory === as || (a.role === as && a.role !== 'staff')) ?? people[0];
const [stay, leave] = [async () => undefined, () => go('/')];
const seenBy = (who: string) => {
  const data = demo.data();
  return viewFor(data, data.accounts.find((a) => a.id === who)!, new Date().toISOString());
};

const DAY_KEY: Record<Day['state'], string> = { before: 'Start the day', running: 'Pause', paused: 'Go on', over: 'Another day' };

export const DemoApp: React.FC = () => {
  const { query } = useAddress();
  const data = useSyncExternalStore(demo.watch, demo.data);
  const people = useMemo(() => data.accounts.filter((a) => a.active).sort((a, b) => RANK[a.role] - RANK[b.role] || a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : 1)), [data]);
  const me = find(people, query.get('as'));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => seenBy(me.id), [data, me.id]);
  const act = useCallback<Act>(async (name, body) => ({ result: demo.act(me.id, name, body), view: seenBy(me.id) }), [me.id]);
  const { ctx, note, toast } = useWorkspace(view, act, stay, leave);
  const day = useDay(data, me.id, toast);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const withDay = useMemo(() => ({ ...ctx!, day }), [ctx, day.state]);
  /** Goes up with every new start, so that nothing of the old one stays on the screen. */
  const [round, setRound] = useState(0);

  // The pages that need the server ask it as this visitor, not with the login of their own account.
  useLayoutEffect(() => {
    asking.login = demo.login;
    return () => void (asking.login = session.get);
  }, []);

  const lookAs = (id: string) => {
    const a = people.find((x) => x.id === id)!;
    const short = a.staffCategory ?? a.role;
    go(a.role === 'owner' ? '/demo' : `/demo?as=${find(people, short).id === a.id ? short : a.id}`, true);
    window.scrollTo(0, 0);
  };
  const startOver = () => {
    day.reset();
    demo.startOver();
    setRound(round + 1);
    go('/demo', true);
    window.scrollTo(0, 0);
    toast('A fresh morning. Everything is as it was at the start.');
  };

  return (
    <div className="has-bar">
      <header className="demo-bar" aria-label="Live demo">
        <Link href="/" className="demo-bar-home" aria-label="ChannelPro, main page">
          <LogoMark size={28} />
        </Link>
        <span className="demo-bar-what">
          <b>Live demo</b> Sample data. Only you see your changes.
        </span>
        <label className="demo-bar-who">
          <span>See it as</span>
          <select value={me.id} onChange={(e) => lookAs(e.target.value)} aria-label="See it as">
            {people.map((a) => (
              <option key={a.id} value={a.id}>
                {nameOf(a)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="demo-bar-key" onClick={day.press} title="Orders come in one by one, trucks arrive and vans come back" aria-label={DAY_KEY[day.state]}>
          {day.state === 'running' ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          <span>{DAY_KEY[day.state]}</span>
          {day.state !== 'before' && <span className="mono demo-bar-clock">{day.clock}</span>}
        </button>
        <button type="button" className="demo-bar-key" onClick={startOver} title="Start over" aria-label="Start over">
          <RotateCcw size={14} aria-hidden="true" />
        </button>
        <Link href="/free-trial" className="demo-bar-own">
          Start your own <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </header>
      <Workspace key={`${me.id} ${round}`} ctx={withDay} />
      {note}
    </div>
  );
};
