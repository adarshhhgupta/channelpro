import React, { useState } from 'react';
import { useDistributor } from '../context/DistributorContext';
import { Users, CheckSquare, PlusCircle } from 'lucide-react';

export const StaffTasksView: React.FC = () => {
  const { staff, tasks, orders, assignTask, completeTask } = useDistributor();

  const [staffId, setStaffId] = useState(staff[0]?.id || '');
  const [description, setDescription] = useState('Cycle count — Detergent Powder aisle');

  const handleAssignTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim()) {
      assignTask(staffId, description);
      setDescription('');
    }
  };

  const getStaffWorkload = (sId: string) => {
    const openTasks = tasks.filter(t => t.staffId === sId && t.status === 'assigned').length;
    const activeDeliveries = orders.filter(o => o.assignedStaff === sId && o.status === 'dispatched').length;
    return { openTasks, activeDeliveries, total: openTasks + activeDeliveries };
  };

  return (
    <div className="space-y-6">
      {/* Staff Roster Cards */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-[var(--slate)]" />
            <h2 className="display text-sm font-semibold">Warehouse Staff Roster & Live Workload</h2>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--line)]">
          {staff.map(s => {
            const load = getStaffWorkload(s.id);
            return (
              <div key={s.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">{s.name}</span>
                  <span className="mono text-[10px] px-2 py-0.5 bg-slate-100 text-slate-700 rounded-sm font-medium">
                    {s.role}
                  </span>
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  <div>Active Deliveries: <span className="mono font-semibold text-slate-900">{load.activeDeliveries}</span></div>
                  <div>Open Assigned Tasks: <span className="mono font-semibold text-slate-900">{load.openTasks}</span></div>
                </div>
                <div className="pt-2 border-t border-[var(--line)] flex items-center justify-between text-xs mono">
                  <span className="text-slate-500">Current Load:</span>
                  <span className={`font-bold ${load.total > 2 ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {load.total} item(s)
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Task Assignment & Active Tasks Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Assign Task Form */}
        <div className="panel-card overflow-hidden">
          <div className="panel-header">
            <div className="flex items-center gap-2">
              <PlusCircle size={15} />
              <h2 className="display text-sm font-semibold">Assign Ad-hoc Task</h2>
            </div>
          </div>
          <form onSubmit={handleAssignTask} className="p-5 space-y-4">
            <div className="space-y-1">
              <label className="mono text-[11px] uppercase text-slate-500 font-semibold block">Staff Member</label>
              <select
                value={staffId}
                onChange={e => setStaffId(e.target.value)}
                className="w-full px-3 py-2 border border-[var(--line)] rounded-sm text-xs bg-white focus:outline-none"
              >
                {staff.map(s => (
                  <option key={s.id} value={s.id}>{s.name} — {s.role}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="mono text-[11px] uppercase text-slate-500 font-semibold block">Task Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Task instructions..."
                className="w-full px-3 py-2 border border-[var(--line)] rounded-sm text-xs focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2 bg-[var(--ink)] text-white text-xs mono rounded-sm hover:bg-slate-800 transition-colors"
            >
              Assign Task →
            </button>
          </form>
        </div>

        {/* Tasks List */}
        <div className="panel-card overflow-hidden">
          <div className="panel-header">
            <div className="flex items-center gap-2">
              <CheckSquare size={15} />
              <h2 className="display text-sm font-semibold">Open & Completed Tasks</h2>
            </div>
            <span className="mono text-xs text-slate-500">{tasks.length} total</span>
          </div>
          <div className="divide-y divide-[var(--line)] text-xs">
            {tasks.length === 0 ? (
              <div className="p-6 text-center text-slate-400 mono">
                No tasks assigned yet.
              </div>
            ) : (
              tasks.map(t => {
                const s = staff.find(st => st.id === t.staffId);
                return (
                  <div key={t.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-semibold mono">{t.id} · {s?.name}</div>
                      <div className="text-slate-600">{t.description}</div>
                    </div>
                    <div>
                      {t.status === 'assigned' ? (
                        <button
                          onClick={() => completeTask(t.id)}
                          className="px-2.5 py-1 bg-emerald-700 text-white text-[11px] mono rounded-sm hover:bg-emerald-800"
                        >
                          Complete Task
                        </button>
                      ) : (
                        <span className="badge good">DONE</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
