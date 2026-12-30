import { memo } from 'react';
import { CHANNELS } from '../core/channels';
import type { ChannelId } from '../core/types';
import { usePlaygroundStore } from '../state/store';

const NODE_COORDS: Record<
  ChannelId,
  { cx: number; cy: number; rx: number; ry: number; tag: string }
> = {
  armband: { cx: 148, cy: 86, rx: 14, ry: 8, tag: 'ARM' },
  'insole-l': { cx: 88, cy: 196, rx: 13, ry: 20, tag: 'L' },
  'insole-r': { cx: 132, cy: 196, rx: 13, ry: 20, tag: 'R' },
};

export const BodyDiagram = memo(function BodyDiagram() {
  const channels = usePlaygroundStore((state) => state.channels);

  return (
    <div
      data-testid="body-diagram"
      className="clay-card overflow-hidden"
    >
      <div className="flex items-center justify-between border-b-2 border-[var(--rule)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-muted)] font-mono-readout">
        <span>BODY CHANNELS</span>
        <span>3 OUTPUTS</span>
      </div>

      <div className="flex items-center justify-center px-4 py-3">
        <svg
          viewBox="0 0 220 232"
          role="img"
          aria-label="Wearable haptic channels: left insole, right insole, and armband"
          className="h-[156px] w-auto"
        >
          {/* Soft geometric figure */}
          <g fill="none" stroke="var(--rule)" strokeWidth="3" strokeLinecap="round">
            <circle cx="110" cy="28" r="14" />
            <rect x="86" y="48" width="48" height="68" rx="14" />
            <line x1="86" y1="54" x2="66" y2="108" />
            <line x1="134" y1="54" x2="152" y2="108" />
            <line x1="96" y1="116" x2="88" y2="174" />
            <line x1="124" y1="116" x2="132" y2="174" />
          </g>

          {CHANNELS.map((ch) => {
            const pulse = channels[ch.id];
            const pos = NODE_COORDS[ch.id];
            const active = pulse.active;
            return (
              <g key={ch.id} transform={`translate(${pos.cx}, ${pos.cy})`}>
                {active && (
                  <>
                    <ellipse
                      key={`ring-a-${ch.id}-${pulse.seq}`}
                      rx={pos.rx + 8}
                      ry={pos.ry + 8}
                      fill="none"
                      stroke="var(--signal)"
                      strokeWidth="2"
                      className="haptic-pulse-ring"
                      data-active="true"
                    />
                    <ellipse
                      key={`ring-b-${ch.id}-${pulse.seq}`}
                      rx={pos.rx + 15}
                      ry={pos.ry + 15}
                      fill="none"
                      stroke="var(--signal)"
                      strokeWidth="1.5"
                      className="haptic-pulse-ring"
                      data-active="true"
                    />
                  </>
                )}
                <ellipse
                  rx={pos.rx}
                  ry={pos.ry}
                  fill={active ? 'var(--signal)' : 'var(--surface-raised)'}
                  fillOpacity={active ? Math.max(0.45, pulse.intensity) : 1}
                  stroke={active ? 'var(--signal)' : 'var(--ink-muted)'}
                  strokeWidth={active ? 2.5 : 1.5}
                />
                <text
                  x={0}
                  y={4}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fill={active ? 'var(--signal-ink)' : 'var(--ink)'}
                  className="font-mono-readout"
                >
                  {pos.tag}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <ul className="grid grid-cols-1 gap-2 border-t-2 border-[var(--rule)] p-3 sm:grid-cols-3">
        {CHANNELS.map((ch) => {
          const pulse = channels[ch.id];
          return (
            <li
              key={ch.id}
              data-testid={`channel-${ch.id}`}
              data-active={pulse.active ? 'true' : 'false'}
              data-intensity={pulse.intensity.toFixed(2)}
              className="clay-inset flex items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <span className="font-semibold text-[var(--ink)]">{ch.label}</span>
              <span
                className={`font-mono-readout rounded-full px-2 py-0.5 border text-[11px] ${
                  pulse.active
                    ? 'border-[var(--signal)] bg-[var(--signal-fill)] text-[var(--signal-text)] font-bold'
                    : 'border-[var(--rule)] bg-[var(--surface)] text-[var(--ink-muted)]'
                }`}
              >
                {pulse.active ? pulse.intensity.toFixed(2) : 'IDLE'}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
});
