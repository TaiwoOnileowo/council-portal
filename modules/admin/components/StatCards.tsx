export type StatDef = {
  label: string;
  value: string;
  sub?: string;
};

function StatCard({ stat }: { stat: StatDef }) {
  return (
    <div className="bg-portal-surface border border-portal-border rounded-2xl p-5 flex flex-col justify-between min-h-[120px] hover:shadow-md transition-shadow duration-200">
      <span className="text-[13px] font-medium text-portal-muted mb-4">
        {stat.label}
      </span>
      <div>
        <div className="flex items-center gap-3">
          <div className="w-[3px] h-9 rounded-full flex-shrink-0 bg-portal-accent" />
          <span className="font-heading text-[24px] sm:text-[28px] font-extrabold text-portal-text leading-none tabular-nums truncate">
            {stat.value}
          </span>
        </div>
        {stat.sub && (
          <p className="text-[11px] text-portal-muted mt-2 ml-[15px]">{stat.sub}</p>
        )}
      </div>
    </div>
  );
}

export default function StatCards({ stats }: { stats: StatDef[] }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-8">
      {stats.map((stat) => (
        <StatCard key={stat.label} stat={stat} />
      ))}
    </div>
  );
}
