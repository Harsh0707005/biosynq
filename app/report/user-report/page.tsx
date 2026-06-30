'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';

const BLACK = '#111111';
const ORANGE = '#FF4800';
const RULE = '#EEEEEE';

const RESPONSIVE_CSS = `
<style>
.obs-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)) !important; }
.focus-grid-cards { grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)) !important; }
.pcs-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)) !important; }
.addon-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)) !important; }
.safety-list { grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)) !important; }
.cta-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)) !important; }
.timeline-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)) !important; }
.id-band { grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)) !important; }
.sachet-hero { grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)) !important; }
@media (max-width: 768px) {
  .sec { padding-left: 20px !important; padding-right: 20px !important; }
  .sec-sm { padding-left: 20px !important; padding-right: 20px !important; }
  .cover { padding-left: 20px !important; padding-right: 20px !important; }
  .disclaimer { margin-left: 20px !important; margin-right: 20px !important; }
  .footer { padding-left: 20px !important; padding-right: 20px !important; }
  .score-section { grid-template-columns: 1fr !important; }
  .three-mo { grid-template-columns: 1fr !important; padding: 28px 20px !important; }
  .pcs-vs { flex-direction: column !important; }
  .review-strip { flex-direction: column !important; }
  .rv-phase + .rv-phase { border-left: none !important; border-top: 1px solid rgba(26,74,58,0.1) !important; }
  .diet-row { grid-template-columns: 1fr !important; }
  .diet-val { border-left: none !important; border-top: 1px solid rgba(26,74,58,0.08) !important; }
  .id-right { border-left: none !important; border-top: 1px solid rgba(26,74,58,0.12) !important; }
  .supp-wrap { border: none !important; border-radius: 0 !important; overflow: visible !important; }
  .supp-thead { display: none !important; }
  .supp-row { display: block !important; border: 1px solid rgba(26,74,58,0.12) !important; border-radius: 8px !important; margin-bottom: 10px !important; overflow: hidden !important; cursor: pointer; }
  .supp-cell { display: block !important; padding: 11px 14px !important; border-top: 1px solid rgba(26,74,58,0.08) !important; }
  .supp-cell:first-child { border-top: none !important; background: rgba(26,74,58,0.04) !important; position: relative !important; padding-right: 36px !important; user-select: none; }
  .supp-row .supp-cell:not(:first-child) { display: none !important; }
  .supp-row.supp-open .supp-cell { display: block !important; }
  .supp-cell:first-child::after { content: '▾'; position: absolute; right: 14px; top: 50%; transform: translateY(-50%); font-size: 16px; color: #AEA89F; display: inline-block; transition: transform 0.2s; }
  .supp-row.supp-open .supp-cell:first-child::after { transform: translateY(-50%) rotate(180deg); }
  .obs-panel { cursor: pointer !important; }
  .obs-panel .obs-body { display: none !important; }
  .obs-panel.obs-open .obs-body { display: block !important; }
  .obs-panel .obs-heading { position: relative !important; padding-right: 28px !important; margin-bottom: 0 !important; }
  .obs-panel .obs-heading::after { content: '▾'; position: absolute; right: 0; top: 50%; transform: translateY(-50%); font-size: 14px; color: #AEA89F; display: inline-block; transition: transform 0.2s; }
  .obs-panel.obs-open .obs-heading { margin-bottom: 10px !important; }
  .obs-panel.obs-open .obs-heading::after { transform: translateY(-50%) rotate(180deg); }
  .focus-panel { cursor: pointer !important; }
  .focus-panel .focus-panel-body { display: none !important; }
  .focus-panel.focus-open .focus-panel-body { display: block !important; }
  .focus-panel .focus-panel-title { position: relative !important; padding-right: 28px !important; margin-bottom: 0 !important; }
  .focus-panel .focus-panel-title::after { content: '▾'; position: absolute; right: 0; top: 50%; transform: translateY(-50%); font-size: 14px; color: #AEA89F; display: inline-block; transition: transform 0.2s; }
  .focus-panel.focus-open .focus-panel-title { margin-bottom: 10px !important; }
  .focus-panel.focus-open .focus-panel-title::after { transform: translateY(-50%) rotate(180deg); }
  .diet-row { cursor: pointer !important; }
  .diet-val { display: none !important; }
  .diet-row.diet-open .diet-val { display: block !important; }
  .diet-key { position: relative !important; padding-right: 36px !important; user-select: none; }
  .diet-key::after { content: '▾'; position: absolute; right: 14px; top: 50%; transform: translateY(-50%); font-size: 14px; color: #AEA89F; display: inline-block; transition: transform 0.2s; }
  .diet-row.diet-open .diet-key::after { transform: translateY(-50%) rotate(180deg); }
  .cover-headline { font-size: 34px !important; }
  .sec-title { font-size: 22px !important; }
  .pc-amount { font-size: 52px !important; }
  .rc-big { font-size: 52px !important; }
  .sachet-photo { height: 220px !important; }
}
</style>
`;

const ACCORDION_JS = `
<script>
(function(){
  function initAccordions(){
    if(window.innerWidth>768)return;
    document.querySelectorAll('.supp-row').forEach(function(r){ r.addEventListener('click',function(){ r.classList.toggle('supp-open'); }); });
    document.querySelectorAll('.obs-panel').forEach(function(p){ p.addEventListener('click',function(){ p.classList.toggle('obs-open'); }); });
    document.querySelectorAll('.focus-panel').forEach(function(p){ p.addEventListener('click',function(){ p.classList.toggle('focus-open'); }); });
    document.querySelectorAll('.diet-row').forEach(function(r){ r.addEventListener('click',function(){ r.classList.toggle('diet-open'); }); });
  }
  if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',initAccordions);}
  else{initAccordions();}
})();
</script>
`;

function injectResponsiveCss(html: string): string {
    let out = html.includes('</head>')
        ? html.replace('</head>', `${RESPONSIVE_CSS}</head>`)
        : html + RESPONSIVE_CSS;
    out = out.includes('</body>')
        ? out.replace('</body>', `${ACCORDION_JS}</body>`)
        : out + ACCORDION_JS;
    return out;
}

export default function UserReportPage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const [htmlContent, setHtmlContent] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.push('/');
            return;
        }

        const fetchReport = async () => {
            try {
                // Fast path: check if report is already stored — never triggers generation
                const quick = await fetch('/api/report/user-report/html?noGenerate=true', {
                    signal: AbortSignal.timeout(5000),
                });
                if (quick.ok) {
                    const data = await quick.json();
                    setHtmlContent(injectResponsiveCss(data.htmlContent));
                    setLoading(false);
                    return;
                }
                // 404 = not stored yet or stale; fall through to generate
                // Any other non-ok = unexpected; still fall through so we try generation
            } catch {
                // Timeout on the fast check — fall through to generation
            }

            // Generation path: single request, may take up to ~60s (OpenAI)
            // noGenerate is NOT set here, so the server will generate and store if needed
            setGenerating(true);
            try {
                const res = await fetch('/api/report/user-report/html');
                if (res.ok) {
                    const data = await res.json();
                    setHtmlContent(injectResponsiveCss(data.htmlContent));
                } else if (res.status === 404) {
                    setError('Your report is not available yet. Please check back after admin approval.');
                } else {
                    const body = await res.json().catch(() => ({}));
                    setError(body.error ?? 'Could not load your report. Please try again.');
                }
            } catch {
                setError('Could not load your report. Please try again.');
            } finally {
                setLoading(false);
                setGenerating(false);
            }
        };

        fetchReport();
    }, [user, router, authLoading]);

    if (authLoading || (loading && !generating)) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div
                    className="animate-spin rounded-full h-10 w-10 border-2 border-t-transparent"
                    style={{ borderColor: `${ORANGE} transparent ${ORANGE} ${ORANGE}` }}
                />
            </div>
        );
    }

    if (generating) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-white gap-5 px-6 text-center">
                <div
                    className="animate-spin rounded-full h-10 w-10 border-2 border-t-transparent"
                    style={{ borderColor: `${ORANGE} transparent ${ORANGE} ${ORANGE}` }}
                />
                <div>
                    <p className="text-base font-semibold text-[#111111]">Generating your health report</p>
                    <p className="text-sm text-[#8a8a84] mt-1">This takes about a minute — please keep this page open.</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-white gap-4 px-6 text-center">
                <p className="text-sm text-[#8a8a84]">{error}</p>
                <Link
                    href="/dashboard"
                    className="text-sm font-semibold underline"
                    style={{ color: ORANGE }}
                >
                    Back to dashboard
                </Link>
            </div>
        );
    }

    return (
        <div className="flex flex-col" style={{ height: '100dvh' }}>
            {/* Thin header bar */}
            <div
                className="flex items-center justify-between px-4 md:px-6 py-3 shrink-0 border-b"
                style={{ background: BLACK, borderColor: '#222' }}
            >
                <Link
                    href="/dashboard?tab=account"
                    className="text-xs text-white/60 hover:text-white transition-colors"
                >
                    ← Dashboard
                </Link>
                <span className="text-xs text-white/40 font-medium tracking-wide uppercase hidden sm:block">
                    Your Health Report
                </span>
                <a
                    href="/api/report/user-report/download"
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg text-white border border-white/20 hover:bg-white/10 transition-colors"
                    style={{ color: ORANGE, borderColor: `${ORANGE}66` }}
                >
                    Download ↓
                </a>
            </div>

            {/* Full-height iframe */}
            {htmlContent && (
                <iframe
                    srcDoc={htmlContent}
                    className="flex-1 w-full border-0"
                    title="Your Uveraa Health Report"
                    sandbox="allow-same-origin allow-popups allow-scripts"
                />
            )}
        </div>
    );
}
