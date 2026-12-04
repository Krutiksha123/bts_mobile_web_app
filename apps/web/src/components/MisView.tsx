import { Link } from 'react-router-dom';
import {
  ACHIEVEMENT_CATEGORY_LABELS, PROJECT_STATUS_LABELS, REVIEW_STATUS_LABELS, TASK_STATUS_LABELS,
  type AchievementCategory, type MisReport, type MisTaskRow, type ReviewStatus, type TaskStatus,
} from '@bts/shared';
import { fmtDate } from './common';
import { Bars } from './Chart';
import { Progress } from './work';

const pct = (n: number | null) => (n === null ? '—' : `${n}%`);

function Stat({ label, value, note, warn, to }: { label: string; value: string | number; note?: string; warn?: boolean; to?: string }) {
  const body = <><span>{label}</span><b className={warn ? 'warn' : ''}>{value}</b>{note && <small className="muted">{note}</small>}</>;
  return to ? <Link to={to} className="stat link">{body}</Link> : <div className="stat">{body}</div>;
}

function Section({ title, link, children }: { title: string; link?: { to: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="mis-section">
      <div className="row between"><h2>{title}</h2>{link && <Link className="small" to={link.to}>{link.label} →</Link>}</div>
      {children}
    </section>
  );
}

function Table({ cols, rows, num = [] }: { cols: string[]; rows: (React.ReactNode)[][]; num?: number[] }) {
  if (!rows.length) return null;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{cols.map((c, i) => <th key={c} className={num.includes(i) ? 'num' : ''}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={num.includes(j) ? 'num' : ''}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function TaskTable({ rows }: { rows: MisTaskRow[] }) {
  return (
    <Table cols={['Task', 'Owner', 'Project', 'Priority', 'Status', 'Due']} rows={rows.map((t) => [
      <Link to={`/tasks/${t.id}`}>#{t.number} {t.title}</Link>, t.owner, t.project ?? '—', t.priority[0] + t.priority.slice(1).toLowerCase(), TASK_STATUS_LABELS[t.status], t.dueDate ? fmtDate(t.dueDate) : '—',
    ])} />
  );
}

/** Renders a live or stored MIS report. `live` turns on drill-down links into the modules. */
export function MisView({ r, live }: { r: MisReport; live?: boolean }) {
  const L = (to: string, label: string) => (live ? { to, label } : undefined);
  const sameDay = r.periodStart === r.periodEnd;
  return (
    <div className="mis">
      {r.workforce && (() => {
        const w = r.workforce;
        return (
          <Section title="Workforce" link={L('/employees', 'Employee directory')}>
            <div className="stats">
              <Stat label="Active employees" value={w.active} />
              <Stat label="New joiners" value={w.newJoiners.length} note="in the period" />
              <Stat label="Onboarding in progress" value={w.onboarding.open} to={live ? '/onboarding' : undefined} />
              <Stat label="Overdue onboarding items" value={w.onboarding.overdueItems} warn={w.onboarding.overdueItems > 0} />
            </div>
            <div className="grid2">
              {w.byDepartment.length > 0 && (
                <div className="card"><h3>Headcount by department</h3>
                  <Bars horizontal categories={w.byDepartment.map((d) => d.name)} series={[{ name: 'Employees', values: w.byDepartment.map((d) => d.count) }]} height={Math.max(120, w.byDepartment.length * 34)} />
                  <Table cols={['Department', 'Employees']} num={[1]} rows={w.byDepartment.map((d) => [d.name, d.count])} />
                </div>
              )}
              {w.newJoiners.length > 0 && (
                <div className="card"><h3>New joiners</h3>
                  <Table cols={['Employee', 'Department', 'Joined']} rows={w.newJoiners.map((e) => [live ? <Link to={`/employees/${e.id}`}>{e.fullName}</Link> : e.fullName, e.department ?? '—', fmtDate(e.dateOfJoining)])} />
                </div>
              )}
            </div>
          </Section>
        );
      })()}

      {r.attendance && (() => {
        const a = r.attendance;
        return (
          <Section title="Attendance" link={L('/attendance?tab=register', 'Team register')}>
            <p className="small muted">Snapshot for {fmtDate(a.date)}; percentages cover the whole period.</p>
            <div className="stats">
              <Stat label={`Present on ${fmtDate(a.date)}`} value={`${a.snapshot.present} / ${a.snapshot.expected}`} note={`${a.snapshot.workFromHome} remote`} />
              <Stat label="Late" value={a.snapshot.late} warn={a.snapshot.late > 0} />
              <Stat label="On leave" value={a.snapshot.onLeave} />
              <Stat label="Not checked in / absent" value={a.snapshot.notMarked} warn={a.snapshot.notMarked > 0} />
              <Stat label="Missed check-out" value={a.snapshot.missedCheckout} />
              <Stat label="Attendance %" value={pct(a.period.attendancePercent)} note={`${a.period.lateMarks} late marks · ${a.period.absentDays} absent days`} />
            </div>
            <div className="grid2">
              {a.trend.length > 1 && (
                <div className="card"><h3>Daily attendance</h3>
                  <Bars stacked categories={a.trend.map((t) => fmtDate(t.date))} series={[
                    { name: 'Present', values: a.trend.map((t) => t.present) },
                    { name: 'Absent or not checked in', values: a.trend.map((t) => t.absent) },
                    { name: 'On leave', values: a.trend.map((t) => t.onLeave) },
                  ]} />
                  <details className="small"><summary>Show as a table</summary>
                    <Table cols={['Date', 'Present', 'Absent or not checked in', 'On leave']} num={[1, 2, 3]} rows={a.trend.map((t) => [fmtDate(t.date), t.present, t.absent, t.onLeave])} />
                  </details>
                </div>
              )}
              <div className="card"><h3>By department</h3>
                <Table cols={['Department', 'Attendance', 'Late marks', 'Absent days']} num={[1, 2, 3]} rows={a.byDepartment.map((d) => [d.name, pct(d.attendancePercent), d.lateMarks, d.absentDays])} />
              </div>
            </div>
          </Section>
        );
      })()}

      {r.leave && (() => {
        const l = r.leave;
        return (
          <Section title="Leave" link={L('/leave?tab=approvals', 'Leave approvals')}>
            <div className="stats">
              <Stat label="Pending now" value={l.pending} warn={l.pending > 0} />
              <Stat label="Approved" value={l.approved} note="overlapping the period" />
              <Stat label="Rejected" value={l.rejected} />
              <Stat label="Leave days taken" value={l.daysTaken} note="working days" />
            </div>
            <div className="grid2">
              {l.byType.length > 0 && <div className="card"><h3>By leave type</h3><Table cols={['Type', 'Days']} num={[1]} rows={l.byType.map((t) => [t.name, t.days])} /></div>}
              {l.byDepartment.length > 0 && <div className="card"><h3>By department</h3><Table cols={['Department', 'Requests', 'Days']} num={[1, 2]} rows={l.byDepartment.map((d) => [d.name, d.requests, d.days])} /></div>}
            </div>
          </Section>
        );
      })()}

      {r.tasks && (() => {
        const t = r.tasks;
        return (
          <Section title="Tasks" link={L('/tasks?tab=team', 'Team tasks')}>
            <div className="stats">
              <Stat label="Open" value={t.open} />
              <Stat label="Assigned" value={t.assignedInPeriod} note="in the period" />
              <Stat label="Completed" value={t.completedInPeriod} note={`${t.completedOnTime} on time`} />
              <Stat label="Overdue" value={t.overdue} warn={t.overdue > 0} />
              <Stat label={sameDay ? 'No update that day' : 'No update on the last day'} value={t.noUpdateToday} warn={t.noUpdateToday > 0} />
            </div>
            <div className="row wrap" style={{ marginBottom: 12 }}>
              {(Object.entries(t.byStatus) as [TaskStatus, number][]).map(([s, n]) => <span key={s} className="chip">{TASK_STATUS_LABELS[s]}: {n}</span>)}
            </div>
            <div className="grid2">
              {t.byDepartment.length > 0 && (
                <div className="card"><h3>Tasks by department</h3>
                  <Bars categories={t.byDepartment.map((d) => d.name)} series={[
                    { name: 'Open', values: t.byDepartment.map((d) => d.open) },
                    { name: 'Overdue', values: t.byDepartment.map((d) => d.overdue) },
                    { name: 'Completed', values: t.byDepartment.map((d) => d.completed) },
                  ]} />
                  <Table cols={['Department', 'Open', 'Overdue', 'Completed']} num={[1, 2, 3]} rows={t.byDepartment.map((d) => [d.name, d.open, d.overdue, d.completed])} />
                </div>
              )}
              <div className="card"><h3>Critical overdue tasks</h3>
                {t.criticalOverdue.length ? <TaskTable rows={t.criticalOverdue} /> : <p className="muted">No overdue tasks.</p>}
              </div>
              {t.withoutUpdate.length > 0 && <div className="card"><h3>In progress, no daily update</h3><TaskTable rows={t.withoutUpdate} /></div>}
            </div>
          </Section>
        );
      })()}

      {r.projects && (() => {
        const p = r.projects;
        return (
          <Section title="Projects" link={L('/projects', 'All projects')}>
            <div className="stats">
              <Stat label="Active projects" value={p.active} />
              <Stat label="Delayed milestones" value={p.list.reduce((n, x) => n + x.delayedMilestones, 0)} warn={p.list.some((x) => x.delayedMilestones > 0)} />
              <Stat label="Blocked tasks" value={p.list.reduce((n, x) => n + x.blockedTasks, 0)} warn={p.list.some((x) => x.blockedTasks > 0)} />
            </div>
            {p.list.length > 0 && (
              <div className="card">
                <Table cols={['Project', 'Status', 'Owner', 'Progress', 'Milestones', 'Delayed', 'Blocked tasks']} num={[5, 6]} rows={p.list.map((x) => [
                  live ? <Link to={`/projects/${x.id}`}>{x.code} · {x.name}</Link> : `${x.code} · ${x.name}`,
                  PROJECT_STATUS_LABELS[x.status], x.owner ?? '—',
                  <div style={{ minWidth: 120 }}><Progress value={x.percent} label={`${x.percent}%`} /></div>,
                  `${x.milestonesDone}/${x.milestonesTotal}`, x.delayedMilestones, x.blockedTasks,
                ])} />
              </div>
            )}
            {p.blockers.length > 0 && (
              <div className="card"><h3>Blockers reported in daily updates</h3>
                <Table cols={['Task', 'Owner', 'Blocker', 'Reported']} rows={p.blockers.map((b) => [
                  live ? <Link to={`/tasks/${b.taskId}`}>#{b.taskNumber} {b.task}</Link> : `#${b.taskNumber} ${b.task}`, b.owner, <span className="prewrap">{b.blocker}</span>, fmtDate(b.date),
                ])} />
              </div>
            )}
          </Section>
        );
      })()}

      {r.kpi && (() => {
        const k = r.kpi;
        const depts = k.byDepartment.filter((d) => d.averageScore !== null);
        return (
          <Section title="KPI" link={L('/kpi?tab=team', 'Team KPIs')}>
            <div className="stats">
              <Stat label="KPIs assigned" value={k.assigned} note={`${k.withProgress} with progress`} />
              <Stat label="Achieved" value={k.achieved} note="100% or more" />
              <Stat label="Not yet achieved" value={k.pending} />
              <Stat label="Average weighted score" value={pct(k.averageScore)} />
              <Stat label="Progress updates" value={k.updatesInPeriod} note="in the period" />
            </div>
            {depts.length > 0 && (
              <div className="card"><h3>Average KPI score by department</h3>
                <Bars horizontal unit="%" max={100} categories={depts.map((d) => d.name)} series={[{ name: 'Average score', values: depts.map((d) => d.averageScore!) }]} height={Math.max(110, depts.length * 34)} />
                <Table cols={['Department', 'People with KPIs', 'Average score']} num={[1, 2]} rows={k.byDepartment.map((d) => [d.name, d.people, pct(d.averageScore)])} />
              </div>
            )}
          </Section>
        );
      })()}

      {r.performance && (() => {
        const p = r.performance;
        const ratings = (['5', '4', '3', '2', '1'] as const);
        return (
          <Section title="Performance reviews" link={L('/kpi?tab=reviews', 'Reviews')}>
            <div className="stats">
              {(Object.entries(p.byStatus) as [ReviewStatus, number][]).map(([s, n]) => <Stat key={s} label={REVIEW_STATUS_LABELS[s]} value={n} />)}
              <Stat label="Overdue drafts" value={p.overdueDrafts} warn={p.overdueDrafts > 0} />
              <Stat label="Feedback completion" value={pct(p.feedbackCompletion)} note="shared with the employee" />
            </div>
            <div className="grid2">
              {Object.values(p.ratings).some(Boolean) && (
                <div className="card"><h3>Ratings given</h3>
                  <Bars categories={ratings.map((x) => `${x}`)} series={[{ name: 'Reviews', values: ratings.map((x) => p.ratings[x]) }]} height={180} />
                  <Table cols={['Rating', 'Reviews']} num={[1]} rows={ratings.map((x) => [x, p.ratings[x]])} />
                </div>
              )}
              {p.byDepartment.length > 0 && (
                <div className="card"><h3>By department</h3>
                  <Table cols={['Department', 'Reviews', 'Shared', 'Avg rating']} num={[1, 2, 3]} rows={p.byDepartment.map((d) => [d.name, d.reviews, d.shared, d.averageRating ?? '—'])} />
                </div>
              )}
            </div>
          </Section>
        );
      })()}

      {r.achievements && (() => {
        const a = r.achievements;
        const cats = Object.entries(a.byCategory) as [AchievementCategory, number][];
        return (
          <Section title="Achievements" link={L('/achievements', 'Recognition wall')}>
            <div className="stats">
              <Stat label="Approved" value={a.approvedInPeriod} note="in the period" />
              <Stat label="Waiting for review" value={a.pendingReview} to={live ? '/achievements?tab=review' : undefined} />
              {cats.map(([c, n]) => <Stat key={c} label={ACHIEVEMENT_CATEGORY_LABELS[c]} value={n} />)}
            </div>
            <div className="grid2">
              {a.recent.length > 0 && (
                <div className="card"><h3>Highlights</h3>
                  <Table cols={['Date', 'Employee', 'Achievement']} rows={a.recent.map((x) => [fmtDate(x.date), `${x.employee}${x.department ? ` · ${x.department}` : ''}`, `${x.title} (${ACHIEVEMENT_CATEGORY_LABELS[x.category]})`])} />
                </div>
              )}
              {a.byDepartment.length > 0 && <div className="card"><h3>Recognition by department</h3><Table cols={['Department', 'Achievements']} num={[1]} rows={a.byDepartment.map((d) => [d.name, d.count])} /></div>}
            </div>
          </Section>
        );
      })()}
    </div>
  );
}
