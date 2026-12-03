export function ComingSoon({ title, stage }: { title: string; stage: string }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      <p className="muted">This module is planned for {stage} of the Phase 1 build plan.</p>
    </div>
  );
}
