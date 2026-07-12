export function AdSlot({ label = "Espaço reservado para publicidade" }: { label?: string }) {
  return (
    <aside aria-label={label} className="shell my-8">
      <div className="flex min-h-20 items-center justify-center border-y border-line bg-mist text-center text-xs font-medium uppercase tracking-widest text-slate-400">
        {label}
      </div>
    </aside>
  );
}

