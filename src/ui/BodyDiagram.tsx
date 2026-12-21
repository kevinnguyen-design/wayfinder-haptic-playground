import type { VisualChannelState } from '../adapters/visual';
import { CHANNELS } from '../core/channels';
import type { ChannelId } from '../core/types';

export interface BodyDiagramProps {
  channels: VisualChannelState;
}

const NODE_COORDS: Record<
  ChannelId,
  { cx: number; cy: number; rx: number; ry: number; tag: string }
> = {
  armband: { cx: 148, cy: 86, rx: 14, ry: 8, tag: 'ARM' },
  'insole-l': { cx: 88, cy: 196, rx: 13, ry: 20, tag: 'L' },
  'insole-r': { cx: 132, cy: 196, rx: 13, ry: 20, tag: 'R' },
};

export function BodyDiagram({ channels }: BodyDiagramProps) {
  return (
    <div
      data-testid="body-diagram"
      className="flex flex-1 flex-col justify-between border border-[var(--rule)] bg-[var(--surface)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--rule)] px-3 py-2 text-xs text-[var(--ink-muted)] font-mono-readout">
        <span>BODY OUTPUT // 3 CHANNELS</span>
        <span>FRONT VIEW</span>
      </div>

      <div className="flex flex-1 items-center justify-center px-3 py-4">
        <svg
          viewBox="0 0 220 232"
          role="img"
          aria-label="Wearable haptic channels: left insole, right insole, and armband"
          className="h-[168px] sm:h-[210px] w-auto"
        >
          {/* Minimal geometric figure */}
          <g fill="none" stroke="var(--rule)" strokeWidth="2" strokeLinecap="round">
            <circle cx="110" cy="28" r="14" />
            <rect x="86" y="48" width="48" height="68" rx="6" />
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

      <ul className="divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
        {CHANNELS.map((ch) => {
          const pulse = channels[ch.id];
          return (
            <li
              key={ch.id}
              data-testid={`channel-${ch.id}`}
              data-active={pulse.active ? 'true' : 'false'}
              data-intensity={pulse.intensity.toFixed(2)}
              className="flex items-center justify-between px-3 py-2 text-xs"
            >
              <span className="font-medium text-[var(--ink)]">{ch.label}</span>
              <span
                className="font-mono-readout px-2 py-0.5 border text-[11px]"
                style={{
                  borderColor: pulse.active ? 'var(--signal)' : 'var(--rule)',
                  backgroundColor: pulse.active ? 'var(--signal-fill)' : 'transparent',
                  color: pulse.active ? 'var(--signal-text)' : 'var(--ink-muted)',
                }}
              >
                {pulse.active ? `ACTIVE · I ${pulse.intensity.toFixed(2)}` : 'IDLE'}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
