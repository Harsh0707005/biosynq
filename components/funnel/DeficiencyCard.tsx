import type { CSSProperties } from 'react';
import type { DeficiencyForUI } from '@/lib/assessment/preliminaryLlmPack';

const PRIMARY_ORANGE = '#FF4800';
const WHITE = '#FFFFFF';

function priorityStyle(severity: string): CSSProperties {
    if (severity === 'high') return { background: PRIMARY_ORANGE, color: WHITE };
    if (severity === 'moderate') return { background: '#D4AF37', color: WHITE };
    return { background: '#888888', color: WHITE };
}

function priorityLabel(severity: string): string {
    if (severity === 'high') return 'HIGH';
    if (severity === 'moderate') return 'MODERATE';
    return 'POSSIBLE';
}

export default function DeficiencyCard({ def }: { def: DeficiencyForUI }) {
    return (
        <div
            className="uv-def-card"
            style={{
                border: '1px solid #EEE',
                padding: 20,
                borderRadius: 6,
                background: WHITE,
                transition: 'border-color 0.2s, box-shadow 0.2s',
                height: '100%',
                boxSizing: 'border-box',
            }}
        >
            <div
                style={{
                    fontWeight: 600,
                    fontSize: 14,
                    color: '#111111',
                    marginBottom: 8,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                }}
            >
                <span>{def.name}</span>
                <span
                    style={{
                        fontSize: 9,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        padding: '4px 8px',
                        borderRadius: 3,
                        flexShrink: 0,
                        ...priorityStyle(def.severity),
                    }}
                >
                    {priorityLabel(def.severity)}
                </span>
            </div>
            <p style={{ fontSize: 12, color: '#999', lineHeight: 1.6, marginBottom: 10 }}>
                {def.explanation || def.description}
            </p>
            <p style={{ fontSize: 11, color: '#999' }}>🩸 Blood confirms exact levels and corrective dose</p>
        </div>
    );
}
