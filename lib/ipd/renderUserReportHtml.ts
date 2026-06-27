import type { UserReportAiData, ImprovementPhase } from './userReportTypes';

// HTML-escape user-supplied data
const h = (s: string | number): string =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

function scoreColor(score: number): string {
  if (score >= 75) return '#66BB6A';
  if (score >= 60) return '#F4A460';
  return '#E57373';
}

function gradientStops(score: number): { from: string; to: string } {
  if (score >= 75) return { from: '#66BB6A', to: '#43A047' };
  if (score >= 60) return { from: '#F4A460', to: '#E8833A' };
  return { from: '#E57373', to: '#EF5350' };
}

const CSS = `
:root {
  --forest:    #111111;
  --forest-d:  #0a0a0a;
  --forest-m:  #FF4800;
  --forest-l:  #FF6633;
  --forest-xl: #F4F4F4;
  --gold:      #FF4800;
  --gold-l:    #F4F4F4;
  --cream:     #FFFFFF;
  --parch:     #F4F4F4;
  --white:     #FFFFFF;
  --ink:       #1A1A18;
  --ink-m:     #3D3B38;
  --ink-s:     #78756F;
  --ink-xs:    #AEA89F;
  --rose:      #B84040;
  --rose-l:    #FAE8E8;
  --amber:     #C97B30;
  --amber-l:   #FDF0E0;
  --r: 8px;
}
*, *::before, *::after { box-sizing: border-box; margin:0; padding:0; }
html { font-size: 16px; scroll-behavior: smooth; }
body {
  font-family: 'Lora', Georgia, serif;
  background: var(--cream);
  color: var(--ink);
  -webkit-font-smoothing: antialiased;
}
.wrap { max-width: 900px; margin: 0 auto; padding-bottom: 80px; }
.cover {
  background: var(--forest-d);
  position: relative; overflow: hidden;
  padding: 70px 72px 62px; min-height: 380px;
}
.cover-bg {
  position: absolute; inset: 0;
  background: radial-gradient(ellipse 70% 80% at 90% 110%, rgba(61,138,106,0.18) 0%, transparent 60%),
              radial-gradient(ellipse 50% 60% at -10% -10%, rgba(201,168,76,0.08) 0%, transparent 60%);
}
.cover-grid-lines {
  position: absolute; inset: 0; opacity: 0.04;
  background-image: linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px);
  background-size: 48px 48px;
}
.cover-inner { position: relative; z-index: 1; }
.cover-wordmark {
  font-family: 'Syne', sans-serif; font-size: 11px; font-weight: 700;
  letter-spacing: 0.3em; text-transform: uppercase;
  color: rgba(255,255,255,0.3); margin-bottom: 52px;
  display: flex; align-items: center; gap: 12px;
}
.cover-wordmark::after { content: ''; flex: 1; height: 1px; background: rgba(255,255,255,0.1); max-width: 200px; }
.cover-headline { font-family: 'Playfair Display', serif; font-size: 58px; font-weight: 400; color: var(--white); line-height: 1.08; letter-spacing: -0.01em; margin-bottom: 10px; }
.cover-headline em { color: var(--gold); font-style: italic; }
.cover-tagline { font-family: 'Lora', serif; font-size: 15px; font-style: italic; color: rgba(255,255,255,0.38); margin-bottom: 44px; }
.cover-tags { display: flex; flex-wrap: wrap; gap: 10px; }
.cover-tag { font-family: 'Syne', sans-serif; font-size: 11px; font-weight: 500; letter-spacing: 0.08em; color: rgba(255,255,255,0.55); background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); border-radius: 100px; padding: 7px 16px; }
.sec { padding: 64px 72px 0; }
.sec-sm { padding: 44px 72px 0; }
.sec-head { margin-bottom: 36px; }
.sec-num { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--forest-m); margin-bottom: 6px; display: flex; align-items: center; gap: 10px; }
.sec-num::before { content: ''; width: 20px; height: 2px; background: var(--forest-m); border-radius: 2px; }
.sec-title { font-family: 'Playfair Display', serif; font-size: 30px; font-weight: 400; color: var(--forest); letter-spacing: -0.01em; }
.sec-rule { height: 1px; background: rgba(26,74,58,0.12); margin-bottom: 32px; }
.sec-lede { font-family: 'Syne', sans-serif; font-size: 12px; color: var(--ink-s); letter-spacing: 0.03em; margin-bottom: 16px; line-height: 1.6; }
.sec-lede-sub { font-family: 'Lora', serif; font-style: italic; font-size: 12px; color: var(--ink-xs); margin-bottom: 24px; line-height: 1.6; }
.id-band { display: grid; grid-template-columns: 1fr 1fr; border-radius: var(--r); overflow: hidden; border: 1px solid rgba(26,74,58,0.12); }
.id-left { background: var(--white); padding: 32px 36px; }
.id-right { background: var(--forest-xl); padding: 32px 36px; border-left: 1px solid rgba(26,74,58,0.12); }
.id-name { font-family: 'Playfair Display', serif; font-size: 34px; font-weight: 400; color: var(--forest); margin-bottom: 8px; }
.id-row { font-family: 'Syne', sans-serif; font-size: 12px; color: var(--ink-s); margin-bottom: 4px; letter-spacing: 0.03em; }
.id-goal { margin-top: 14px; font-family: 'Syne', sans-serif; font-size: 12px; font-weight: 600; color: var(--forest-m); letter-spacing: 0.05em; }
.id-sl { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.15em; text-transform: uppercase; color: var(--ink-xs); margin-bottom: 14px; }
.id-status { display: flex; align-items: flex-start; gap: 10px; margin-bottom: 10px; }
.id-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--forest-m); margin-top: 4px; flex-shrink: 0; }
.id-dot.warn { background: var(--amber); }
.id-status-text { font-family: 'Syne', sans-serif; font-size: 12px; color: var(--ink-m); line-height: 1.5; }
.id-italic { font-family: 'Lora', serif; font-style: italic; font-size: 13px; color: var(--ink-s); margin-top: 20px; line-height: 1.7; }
.score-section { display: grid; grid-template-columns: 340px 1fr; gap: 48px; align-items: start; }
.radial-wrap { position: relative; }
.radial-wrap svg { display: block; }
.radial-center { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); text-align: center; }
.rc-big { font-family: 'Playfair Display', serif; font-size: 72px; font-weight: 400; color: var(--forest); line-height: 1; }
.rc-sub { font-family: 'Syne', sans-serif; font-size: 16px; letter-spacing: 0.1em; color: var(--ink-s); text-transform: uppercase; font-weight: 500; }
.rc-verdict { font-family: 'Lora', serif; font-size: 12px; font-style: italic; color: var(--ink-s); margin-top: 6px; }
.domain-list { padding-top: 8px; }
.dl-row { display: grid; grid-template-columns: 156px 36px 1fr; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid rgba(26,74,58,0.08); }
.dl-row:last-child { border-bottom: none; }
.dl-name { font-family: 'Syne', sans-serif; font-size: 12px; font-weight: 500; color: var(--ink-m); }
.dl-score { font-family: 'Playfair Display', serif; font-size: 17px; font-weight: 400; text-align: right; }
.dl-track { height: 6px; background: var(--parch); border-radius: 100px; overflow: hidden; }
.dl-fill { height: 100%; border-radius: 100px; }
.suppressor-block { margin-top: 28px; }
.sb-title { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.15em; text-transform: uppercase; color: var(--ink-xs); margin-bottom: 14px; }
.sb-item { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 9px; }
.sb-pip { width: 18px; height: 18px; border-radius: 50%; background: var(--rose-l); color: var(--rose); font-family: 'Syne', sans-serif; font-size: 9px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px; }
.sb-text { font-family: 'Syne', sans-serif; font-size: 12px; color: var(--ink-m); line-height: 1.6; }
.obs-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.obs-panel { border-radius: var(--r); padding: 26px 28px; position: relative; overflow: hidden; }
.obs-panel.full { grid-column: 1/-1; }
.obs-panel.a { background: var(--forest-xl); border: 1px solid rgba(26,74,58,0.14); }
.obs-panel.b { background: var(--rose-l); border: 1px solid rgba(184,64,64,0.14); }
.obs-panel.c { background: var(--amber-l); border: 1px solid rgba(201,123,48,0.14); }
.obs-panel.d { background: var(--parch); border: 1px solid rgba(26,74,58,0.1); }
.obs-icon-bg { position: absolute; right: -18px; bottom: -18px; font-size: 88px; opacity: 0.07; line-height: 1; pointer-events: none; }
.obs-heading { font-family: 'Playfair Display', serif; font-size: 16px; font-weight: 500; margin-bottom: 10px; }
.obs-panel.a .obs-heading, .obs-panel.d .obs-heading { color: var(--forest); }
.obs-panel.b .obs-heading { color: var(--rose); }
.obs-panel.c .obs-heading { color: var(--amber); }
.obs-body { font-size: 13px; color: var(--ink-m); line-height: 1.75; }
.supp-wrap { border-radius: var(--r); overflow: hidden; border: 1px solid rgba(26,74,58,0.12); }
.supp-thead { background: var(--forest); display: grid; grid-template-columns: 2.2fr 1.3fr 2.4fr 2.1fr; }
.supp-thead-3col { grid-template-columns: 2fr 3fr 2fr; }
.supp-th { padding: 13px 18px; font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: rgba(255,255,255,0.45); }
.supp-row { display: grid; grid-template-columns: 2.2fr 1.3fr 2.4fr 2.1fr; border-top: 1px solid rgba(26,74,58,0.08); }
.supp-row-3col { grid-template-columns: 2fr 3fr 2fr; }
.supp-cell { padding: 17px 18px; font-size: 12.5px; color: var(--ink-m); line-height: 1.6; }
.supp-name { font-family: 'Syne', sans-serif; font-weight: 600; font-size: 13px; color: var(--ink); margin-bottom: 2px; }
.supp-sub { font-family: 'Lora', serif; font-style: italic; font-size: 11.5px; color: var(--ink-xs); }
.supp-freq-badge { display: inline-block; font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; background: rgba(26,74,58,0.1); color: var(--forest-m); padding: 4px 10px; border-radius: 100px; }
.supp-freq-sachet { font-family: 'Lora', serif; font-style: italic; font-size: 11.5px; color: var(--ink-xs); line-height: 1.55; }
.supp-benefit { font-family: 'Syne', sans-serif; font-size: 12px; font-weight: 500; color: var(--forest-m); }
/* Price Compare Strip */
.price-compare-strip { margin-bottom: 28px; }
.pcs-heading { font-family: 'Syne', sans-serif; font-size: 11px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-xs); margin-bottom: 16px; }
.pcs-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; margin-bottom: 24px; }
.pcs-card { background: var(--white); border: 1px solid rgba(26,74,58,0.1); border-radius: var(--r); padding: 18px 20px; }
.pcs-icon { font-size: 20px; margin-bottom: 8px; }
.pcs-label { font-family: 'Syne', sans-serif; font-size: 11px; font-weight: 700; color: var(--ink); margin-bottom: 6px; letter-spacing: 0.02em; }
.pcs-body { font-family: 'Syne', sans-serif; font-size: 11.5px; color: var(--ink-s); line-height: 1.65; }
.pcs-vs { display: flex; align-items: center; background: var(--forest-xl); border: 1px solid rgba(26,74,58,0.12); border-radius: var(--r); padding: 20px 28px; gap: 24px; }
.pcs-vs-left, .pcs-vs-right { flex: 1; }
.pcs-vs-label { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-xs); margin-bottom: 6px; }
.pcs-vs-price { font-family: 'Playfair Display', serif; font-size: 28px; color: var(--ink); line-height: 1; }
.pcs-vs-price.strike { text-decoration: line-through; color: var(--ink-xs); font-size: 24px; }
.pcs-vs-price.green { color: var(--forest); }
.pcs-vs-suffix { font-size: 14px; font-family: 'Syne', sans-serif; }
.pcs-vs-sub { font-family: 'Syne', sans-serif; font-size: 10.5px; color: var(--ink-xs); margin-top: 4px; }
.pcs-vs-divider { font-family: 'Playfair Display', serif; font-size: 22px; color: var(--ink-xs); font-style: italic; padding: 0 8px; }
/* 3-month math strip in Sec 08 */
.tm-math-strip { margin-top: 18px; border-top: 1px solid rgba(26,74,58,0.1); padding-top: 16px; }
.tms-row { display: flex; justify-content: space-between; font-family: 'Syne', sans-serif; font-size: 12px; color: var(--ink-m); padding: 5px 0; border-bottom: 1px solid rgba(26,74,58,0.05); }
.tms-row.tms-total { font-weight: 700; color: var(--forest); font-size: 13px; border-bottom: none; padding-top: 10px; }
.tms-row.tms-today { background: rgba(26,74,58,0.06); padding: 8px 10px; border-radius: 4px; margin: 4px 0; border-bottom: none; }
.tms-row.tms-future { color: var(--ink-s); }
.tms-row.tms-refund { border-bottom: none; padding-top: 8px; }
.tms-green { color: var(--forest); font-weight: 600; }
.tms-divider { border-top: 1px solid rgba(26,74,58,0.12); margin: 10px 0 6px; }
.tms-lbl { color: var(--ink-s); }
.tms-val { font-weight: 600; }
.tmb-eyebrow { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-xs); margin-bottom: 6px; }
.tmb-breakdown { font-family: 'Syne', sans-serif; font-size: 11px; color: var(--ink-xs); margin-top: 4px; line-height: 1.5; }
.tmb-refund { font-family: 'Syne', sans-serif; font-size: 10.5px; color: var(--forest-m); margin-top: 8px; font-style: italic; }
/* Upgrade block (merged sec 08) */
.upgrade-block { margin-top: 32px; background: var(--forest-xl); border: 1px solid rgba(26,74,58,0.14); border-radius: var(--r); padding: 28px 32px; }
.ub-heading { font-family: 'Syne', sans-serif; font-size: 11px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-xs); margin-bottom: 12px; }
.ub-body { font-family: 'Syne', sans-serif; font-size: 13px; color: var(--ink-m); line-height: 1.75; margin-bottom: 24px; }
.ub-body strong { color: var(--forest); }
/* Upgrade reference table */
.upgrade-table-wrap { overflow-x: auto; }
.upgrade-table { width: 100%; border-collapse: collapse; font-family: 'Syne', sans-serif; font-size: 12px; }
.upgrade-table thead th { background: #2D6B52; color: rgba(255,255,255,0.85); font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding: 10px 14px; text-align: center; border: 1px solid rgba(255,255,255,0.1); }
.upgrade-table thead th:first-child { text-align: left; width: 80px; }
.upgrade-table tbody td { padding: 10px 14px; border: 1px solid rgba(26,74,58,0.1); text-align: center; background: white; color: var(--ink-m); }
.ut-label { font-weight: 700; color: var(--ink); text-align: left !important; background: rgba(26,74,58,0.04) !important; }
.ut-num { font-weight: 600; color: var(--ink); }
.ut-muted { color: var(--ink-xs); font-style: italic; font-weight: 400 !important; font-size: 11px; }
.ut-dash { color: var(--ink-xs); }
.ut-disc { font-weight: 700; color: var(--forest); }
.ut-redeem { font-weight: 700; color: var(--gold-d, #9A7835); }
.ut-pay { font-weight: 700; color: var(--ink); background: rgba(26,74,58,0.06) !important; }
.ut-formula { color: var(--ink-s); font-size: 11px; font-style: italic; font-weight: 400 !important; }
.ut-m1 .ut-pay { color: var(--forest); font-size: 13px; }
.ut-footnote { font-family: 'Syne', sans-serif; font-size: 10.5px; color: var(--ink-xs); margin-top: 10px; line-height: 1.6; }
.journey-timeline { display: flex; flex-direction: column; gap: 0; }
.jt-phase { margin-bottom: 28px; }
.jt-phase-label { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: rgba(255,255,255,0.8); background: var(--forest); padding: 7px 18px; border-radius: 6px 6px 0 0; display: inline-block; }
.phase-pre .jt-phase-label { background: var(--ink-xs); }
.phase-active .jt-phase-label { background: var(--forest); }
.phase-deep .jt-phase-label { background: var(--gold-d, #9A7835); }
.jt-events { border: 1px solid rgba(26,74,58,0.12); border-radius: 0 6px 6px 6px; overflow: hidden; }
.jt-event { display: grid; grid-template-columns: 90px 1fr; border-top: 1px solid rgba(26,74,58,0.07); }
.jt-event:first-child { border-top: none; }
.jt-event.highlight { background: var(--forest-xl); }
.jt-day { padding: 16px 18px; font-family: 'Playfair Display', serif; font-size: 14px; font-weight: 500; color: var(--forest); border-right: 1px solid rgba(26,74,58,0.1); background: rgba(26,74,58,0.03); display: flex; align-items: flex-start; justify-content: flex-end; text-align: right; line-height: 1.4; }
.jt-content { padding: 16px 20px; }
.jt-title { font-family: 'Syne', sans-serif; font-size: 12.5px; font-weight: 700; color: var(--ink); margin-bottom: 5px; }
.jt-body { font-family: 'Syne', sans-serif; font-size: 11.5px; color: var(--ink-s); line-height: 1.65; }
/* FDA Badge */
.qual-icon-fda { width: 52px; height: 52px; margin: 0 auto 10px; border: 2px solid var(--forest); border-radius: 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; background: var(--white); padding: 4px; }
.fda-flag { font-size: 14px; line-height: 1; }
.fda-text { font-family: 'Syne', sans-serif; font-size: 11px; font-weight: 800; color: var(--forest); letter-spacing: 0.05em; line-height: 1; }
.fda-sub { font-family: 'Syne', sans-serif; font-size: 8px; font-weight: 600; color: var(--ink-xs); letter-spacing: 0.08em; line-height: 1; }
.supp-foot { font-family: 'Lora', serif; font-style: italic; font-size: 13px; color: var(--ink-s); margin-top: 14px; }
.sachet-hero { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; align-items: center; }
.sachet-photo-wrap { position: relative; border-radius: var(--r); overflow: hidden; }
.sachet-photo { width: 100%; height: 360px; object-fit: cover; object-position: center 30%; display: block; border-radius: var(--r); }
.sachet-photo-caption { position: absolute; bottom: 0; left: 0; right: 0; background: linear-gradient(transparent, rgba(26,74,58,0.82)); padding: 32px 20px 16px; font-family: 'Lora', serif; font-style: italic; font-size: 12px; color: rgba(255,255,255,0.75); text-align: center; }
.sachet-hero-right { padding: 8px 0; }
.sachet-heading { font-family: 'Playfair Display', serif; font-size: 28px; font-weight: 400; color: var(--forest); line-height: 1.2; margin-bottom: 14px; }
.sachet-desc { font-size: 13px; color: var(--ink-m); line-height: 1.75; margin-bottom: 24px; }
.sachet-r-title { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.15em; text-transform: uppercase; color: var(--ink-xs); margin-bottom: 18px; }
.sf { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 13px; }
.sf-check { width: 20px; height: 20px; border-radius: 50%; background: var(--forest-xl); color: var(--forest-m); font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.sf-text { font-family: 'Syne', sans-serif; font-size: 12px; color: var(--ink-m); line-height: 1.55; }
.price-anchor { background: var(--forest-xl); border-radius: var(--r); padding: 24px 28px; margin-bottom: 24px; font-family: 'Syne', sans-serif; font-size: 13px; color: var(--ink-m); line-height: 1.7; border: 1px solid rgba(26,74,58,0.12); }
.price-anchor strong { color: var(--forest); }
.price-card { border: 2px solid var(--forest); border-radius: var(--r); padding: 44px 40px; text-align: center; background: var(--white); }
.pc-label { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--ink-xs); margin-bottom: 10px; }
.pc-amount { font-family: 'Playfair Display', serif; font-size: 72px; font-weight: 400; color: var(--forest); line-height: 1; margin-bottom: 10px; }
.pc-amount sup { font-size: 28px; vertical-align: super; margin-right: 2px; }
.pc-meta { font-family: 'Syne', sans-serif; font-size: 12px; color: var(--ink-xs); margin-bottom: 6px; }
.pc-desc { font-family: 'Syne', sans-serif; font-size: 12px; font-weight: 600; color: var(--forest-m); }
.addon-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.addon-card { background: var(--white); border: 1px solid rgba(26,74,58,0.12); border-radius: var(--r); padding: 22px 24px; display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; transition: border-color 0.2s, box-shadow 0.2s; }
.addon-card:hover { border-color: var(--forest-l); box-shadow: 0 4px 20px rgba(26,74,58,0.1); }
.ao-name { font-family: 'Syne', sans-serif; font-size: 13px; font-weight: 600; color: var(--ink); margin-bottom: 2px; }
.ao-sub { font-family: 'Lora', serif; font-style: italic; font-size: 12px; color: var(--ink-xs); margin-bottom: 10px; }
.ao-why { font-size: 12.5px; color: var(--ink-m); line-height: 1.65; }
.ao-price { font-family: 'Playfair Display', serif; font-size: 24px; font-weight: 400; color: var(--forest); white-space: nowrap; text-align: right; }
.ao-price-note { font-family: 'Syne', sans-serif; font-size: 10px; color: var(--ink-xs); }
.timeline-grid { display: grid; grid-template-columns: repeat(3, 1fr); border-radius: var(--r); overflow: hidden; }
.tl-col { padding: 28px 26px; position: relative; }
.tl-col::after { content: ''; position: absolute; top: 24px; right: 0; bottom: 24px; width: 1px; background: rgba(26,74,58,0.1); }
.tl-col:last-child::after { display: none; }
.tl-col.p1 { background: var(--forest-xl); }
.tl-col.p2 { background: var(--parch); }
.tl-col.p3 { background: var(--gold-l); }
.tl-phase { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.15em; text-transform: uppercase; color: var(--ink-xs); margin-bottom: 4px; }
.tl-when { font-family: 'Playfair Display', serif; font-size: 18px; font-weight: 500; color: var(--forest); margin-bottom: 18px; padding-bottom: 14px; border-bottom: 1px solid rgba(26,74,58,0.12); }
.tl-item { display: flex; gap: 9px; align-items: flex-start; margin-bottom: 9px; }
.tl-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--forest-m); flex-shrink: 0; margin-top: 6px; }
.tl-text { font-family: 'Syne', sans-serif; font-size: 11.5px; color: var(--ink-m); line-height: 1.6; }
.three-mo { background: var(--forest); border-radius: var(--r); padding: 44px 48px; display: grid; grid-template-columns: 1fr auto; gap: 44px; align-items: center; }
.tm-h { font-family: 'Playfair Display', serif; font-size: 26px; font-weight: 400; color: var(--white); margin-bottom: 12px; }
.tm-b { font-family: 'Syne', sans-serif; font-size: 12.5px; color: rgba(255,255,255,0.55); line-height: 1.75; }
.tm-badge { background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.14); border-radius: var(--r); padding: 26px 36px; text-align: center; min-width: 160px; }
.tmb-t { font-family: 'Syne', sans-serif; font-size: 10px; color: rgba(255,255,255,0.4); letter-spacing: 0.12em; text-transform: uppercase; }
.tmb-n { font-family: 'Playfair Display', serif; font-size: 46px; font-weight: 400; color: var(--white); line-height: 1; margin: 4px 0; }
.tmb-save { font-family: 'Syne', sans-serif; font-size: 11px; font-weight: 600; color: var(--gold); letter-spacing: 0.04em; }
.cta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.cta-card { border-radius: var(--r); padding: 32px 36px; text-align: center; }
.cta-card.primary { background: var(--forest); }
.cta-card.secondary { background: var(--white); border: 2px solid var(--forest); }
.cta-ey { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.15em; text-transform: uppercase; margin-bottom: 8px; }
.cta-card.primary .cta-ey { color: rgba(255,255,255,0.4); }
.cta-card.secondary .cta-ey { color: var(--ink-xs); }
.cta-amt { font-family: 'Playfair Display', serif; font-size: 44px; font-weight: 400; line-height: 1; margin-bottom: 6px; }
.cta-card.primary .cta-amt { color: var(--white); }
.cta-card.secondary .cta-amt { color: var(--forest); }
.cta-note { font-family: 'Syne', sans-serif; font-size: 11.5px; }
.cta-card.primary .cta-note { color: rgba(255,255,255,0.4); }
.cta-card.secondary .cta-note { color: var(--ink-xs); }
.cta-btn-inner { display: inline-block; margin-top: 18px; padding: 11px 32px; border-radius: 100px; font-family: 'Syne', sans-serif; font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; cursor: pointer; }
.cta-card.primary .cta-btn-inner { background: rgba(255,255,255,0.12); color: var(--white); border: 1px solid rgba(255,255,255,0.2); }
.cta-card.secondary .cta-btn-inner { background: var(--forest); color: var(--white); }
.cta-math { margin-top: 20px; background: rgba(26,74,58,0.06); border: 1px solid rgba(26,74,58,0.15); border-radius: 8px; padding: 16px 20px; text-align: left; }
.cta-math-row { display: flex; justify-content: space-between; align-items: baseline; padding: 5px 0; }
.cta-math-row span:first-child { font-family: 'Playfair Display', serif; font-size: 18px; font-weight: 400; color: var(--forest); }
.cta-math-lbl { font-family: 'Syne', sans-serif; font-size: 11px; color: var(--ink-s); letter-spacing: 0.03em; }
.cta-math-divider { height: 1px; background: rgba(26,74,58,0.2); margin: 8px 0; }
.cta-math-total span:first-child { font-family: 'Playfair Display', serif; font-size: 22px !important; font-weight: 700 !important; color: var(--forest) !important; }
.cta-math-total .cta-math-lbl { font-weight: 700; color: var(--forest); }
.cta-math-note { font-family: 'Syne', sans-serif; font-size: 10px; color: var(--ink-xs); margin-top: 8px; text-align: center; letter-spacing: 0.04em; }
.diet-table { border-radius: var(--r); overflow: hidden; border: 1px solid rgba(26,74,58,0.12); }
.diet-row { display: grid; grid-template-columns: 140px 1fr; border-bottom: 1px solid rgba(26,74,58,0.08); }
.diet-row:last-child { border-bottom: none; }
.diet-key { padding: 18px 20px; font-family: 'Syne', sans-serif; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; display: flex; align-items: center; gap: 8px; }
.diet-row:nth-child(odd) .diet-key { background: rgba(26,74,58,0.06); color: var(--forest); }
.diet-row:nth-child(even) .diet-key { background: var(--parch); color: var(--amber); }
.diet-row:last-child .diet-key { background: var(--rose-l); color: var(--rose); }
.diet-val { padding: 18px 24px; font-size: 13px; color: var(--ink-m); line-height: 1.72; background: var(--white); border-left: 1px solid rgba(26,74,58,0.08); }
.review-strip { display: flex; border-radius: var(--r); overflow: hidden; border: 1px solid rgba(26,74,58,0.12); }
.rv-phase { flex: 1; padding: 26px 24px; }
.rv-phase + .rv-phase { border-left: 1px solid rgba(26,74,58,0.1); }
.rv-phase:nth-child(1) { background: var(--forest-xl); }
.rv-phase:nth-child(2) { background: var(--parch); }
.rv-phase:nth-child(3) { background: var(--gold-l); }
.rv-day { font-family: 'Playfair Display', serif; font-size: 36px; font-weight: 400; color: var(--forest); line-height: 1; }
.rv-lbl { font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-xs); margin: 6px 0 12px; }
.rv-txt { font-family: 'Syne', sans-serif; font-size: 12px; color: var(--ink-m); line-height: 1.65; }
.qual-row { display: flex; gap: 12px; }
.qual-badge { flex: 1; background: var(--white); border: 1px solid rgba(26,74,58,0.12); border-radius: var(--r); padding: 22px 16px; text-align: center; }
.qual-icon { font-size: 24px; margin-bottom: 10px; }
.qual-label { font-family: 'Syne', sans-serif; font-size: 11px; font-weight: 600; color: var(--forest); line-height: 1.4; }
.clinical-box { background: var(--forest-xl); border: 1px solid rgba(26,74,58,0.14); border-radius: var(--r); padding: 28px 32px; }
.cb-h { font-family: 'Playfair Display', serif; font-size: 17px; font-weight: 500; color: var(--forest); margin-bottom: 10px; }
.cb-b { font-size: 13px; color: var(--ink-m); line-height: 1.75; }
.safety-list { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 20px; }
.safety-item { display: flex; gap: 10px; align-items: flex-start; font-family: 'Syne', sans-serif; font-size: 12px; color: var(--ink-m); line-height: 1.55; }
.si-check { width: 18px; height: 18px; border-radius: 50%; background: rgba(26,74,58,0.1); color: var(--forest-m); font-size: 9px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.support-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.support-card { background: var(--white); border: 1px solid rgba(26,74,58,0.12); border-radius: var(--r); padding: 24px; display: flex; gap: 16px; align-items: flex-start; }
.sup-icon { width: 40px; height: 40px; border-radius: 50%; background: var(--forest-xl); display: flex; align-items: center; justify-content: center; font-size: 18px; flex-shrink: 0; }
.sup-title { font-family: 'Syne', sans-serif; font-size: 13px; font-weight: 700; color: var(--ink); margin-bottom: 4px; }
.sup-body { font-family: 'Syne', sans-serif; font-size: 12px; color: var(--ink-s); line-height: 1.6; }
.disclaimer { margin: 48px 72px 0; background: var(--parch); border-radius: var(--r); padding: 26px 30px; }
.disc-title { font-family: 'Syne', sans-serif; font-size: 9px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--ink-xs); margin-bottom: 10px; }
.disc-body { font-size: 12px; color: var(--ink-s); line-height: 1.75; }
.footer { text-align: center; margin-top: 40px; padding: 0 72px; font-family: 'Syne', sans-serif; font-size: 11px; color: var(--ink-xs); line-height: 1.8; letter-spacing: 0.04em; }
.footer strong { font-family: 'Playfair Display', serif; font-size: 14px; color: var(--forest); }
@keyframes arcDraw { to { stroke-dashoffset: var(--final); } }
@keyframes barGrow { to { width: var(--pct); } }
@keyframes fadeUp { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
.arc-seg { animation: arcDraw 1.8s cubic-bezier(0.4,0,0.2,1) forwards; animation-delay: var(--delay, 0s); }
.dl-fill { width: 0; animation: barGrow 1.4s cubic-bezier(0.4,0,0.2,1) forwards; animation-delay: var(--delay, 0.2s); }
.fadein { animation: fadeUp 0.7s ease forwards; opacity: 0; animation-delay: var(--delay, 0s); }

/* Additional focus areas grid */
.focus-grid-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.focus-card-full { grid-column: 1/-1; }
.focus-panel { border-radius: var(--r); padding: 26px 28px; position: relative; overflow: hidden; }
.focus-panel.fp-a { background: var(--forest-xl); border: 1px solid rgba(26,74,58,0.14); }
.focus-panel.fp-b { background: var(--parch); border: 1px solid rgba(26,74,58,0.1); }
.focus-panel.fp-c { background: var(--gold-l); border: 1px solid rgba(201,168,76,0.18); }
.focus-panel.fp-d { background: var(--rose-l); border: 1px solid rgba(184,64,64,0.12); }
.focus-panel-icon { font-size: 28px; margin-bottom: 10px; }
.focus-panel-title { font-family: 'Playfair Display', serif; font-size: 16px; font-weight: 500; color: var(--forest); margin-bottom: 10px; }
.focus-panel.fp-d .focus-panel-title { color: var(--rose); }
.focus-panel.fp-b .focus-panel-title { color: var(--amber); }
.focus-panel-body { font-size: 13px; color: var(--ink-m); line-height: 1.75; }
`;

function renderRadarSvg(scores: UserReportAiData['domainScores']): string {
  const gA = gradientStops(scores.energy);
  const gB = gradientStops(scores.nutrient);
  const gC = gradientStops(scores.inflammation);
  const gD = gradientStops(scores.sleep);
  const gE = gradientStops(scores.metabolic);
  const gF = gradientStops(scores.gut);

  const scaleA = (scores.energy / 100).toFixed(2);
  const scaleD = (scores.sleep / 100).toFixed(2);
  const scaleE = (scores.metabolic / 100).toFixed(2);
  const scaleF = (scores.gut / 100).toFixed(2);
  const scaleB = (scores.nutrient / 100).toFixed(2);
  const scaleC = (scores.inflammation / 100).toFixed(2);

  return `<svg width="340" height="340" viewBox="0 0 340 340">
        <defs>
          <linearGradient id="gA" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${gA.from}"/><stop offset="100%" stop-color="${gA.to}"/></linearGradient>
          <linearGradient id="gD" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${gD.from}"/><stop offset="100%" stop-color="${gD.to}"/></linearGradient>
          <linearGradient id="gE" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${gE.from}"/><stop offset="100%" stop-color="${gE.to}"/></linearGradient>
          <linearGradient id="gF" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${gF.from}"/><stop offset="100%" stop-color="${gF.to}"/></linearGradient>
          <linearGradient id="gB" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${gB.from}"/><stop offset="100%" stop-color="${gB.to}"/></linearGradient>
          <linearGradient id="gC" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${gC.from}"/><stop offset="100%" stop-color="${gC.to}"/></linearGradient>
        </defs>
        <text x="170" y="18" text-anchor="middle" font-family="Syne,sans-serif" font-size="9" fill="#78756F" letter-spacing="0.06em">ENERGY</text>
        <text x="317" y="105" text-anchor="middle" font-family="Syne,sans-serif" font-size="9" fill="#78756F" letter-spacing="0.06em">SLEEP</text>
        <text x="295" y="262" text-anchor="middle" font-family="Syne,sans-serif" font-size="9" fill="#78756F" letter-spacing="0.06em">METABOLIC</text>
        <text x="170" y="330" text-anchor="middle" font-family="Syne,sans-serif" font-size="9" fill="#78756F" letter-spacing="0.06em">GUT</text>
        <text x="45" y="262" text-anchor="middle" font-family="Syne,sans-serif" font-size="9" fill="#78756F" letter-spacing="0.06em">NUTRIENT</text>
        <text x="23" y="105" text-anchor="middle" font-family="Syne,sans-serif" font-size="9" fill="#78756F" letter-spacing="0.06em">INFLAM.</text>
        <g opacity="0.06">
          <circle cx="170" cy="170" r="140" fill="none" stroke="#111111" stroke-width="1"/>
          <circle cx="170" cy="170" r="112" fill="none" stroke="#111111" stroke-width="1"/>
          <circle cx="170" cy="170" r="84" fill="none" stroke="#111111" stroke-width="1"/>
          <circle cx="170" cy="170" r="56" fill="none" stroke="#111111" stroke-width="1"/>
        </g>
        <g opacity="0.07" stroke="#111111" stroke-width="1">
          <line x1="170" y1="30" x2="170" y2="310"/>
          <line x1="170" y1="170" x2="291" y2="101"/>
          <line x1="170" y1="170" x2="291" y2="239"/>
          <line x1="170" y1="170" x2="49" y2="239"/>
          <line x1="170" y1="170" x2="49" y2="101"/>
        </g>
        <path d="M170,170 L170,31 A139,139 0 0,1 291,100 Z" fill="url(#gA)" opacity="0.42" transform-origin="170 170" transform="scale(${scaleA})"/>
        <path d="M170,170 L291,100 A139,139 0 0,1 291,240 Z" fill="url(#gD)" opacity="0.42" transform-origin="170 170" transform="scale(${scaleD})"/>
        <path d="M170,170 L291,240 A139,139 0 0,1 170,309 Z" fill="url(#gE)" opacity="0.42" transform-origin="170 170" transform="scale(${scaleE})"/>
        <path d="M170,170 L170,309 A139,139 0 0,1 49,240 Z" fill="url(#gF)" opacity="0.42" transform-origin="170 170" transform="scale(${scaleF})"/>
        <path d="M170,170 L49,240 A139,139 0 0,1 49,100 Z" fill="url(#gB)" opacity="0.42" transform-origin="170 170" transform="scale(${scaleB})"/>
        <path d="M170,170 L49,100 A139,139 0 0,1 170,31 Z" fill="url(#gC)" opacity="0.42" transform-origin="170 170" transform="scale(${scaleC})"/>
        <circle cx="170" cy="170" r="139" fill="none" stroke="rgba(26,74,58,0.15)" stroke-width="1.5"/>
        <circle cx="170" cy="170" r="56" fill="white"/>
        <circle cx="170" cy="170" r="56" fill="none" stroke="rgba(26,74,58,0.12)" stroke-width="1"/>
      </svg>`;
}

function renderDomainRows(scores: UserReportAiData['domainScores']): string {
  const domains: Array<{ name: string; score: number; delay: string }> = [
    { name: 'Energy &amp; Vitality', score: scores.energy, delay: '0.3s' },
    { name: 'Nutrient Resilience', score: scores.nutrient, delay: '0.4s' },
    { name: 'Sleep &amp; Recovery', score: scores.sleep, delay: '0.5s' },
    { name: 'Metabolic Health', score: scores.metabolic, delay: '0.6s' },
    { name: 'Gut &amp; Digestion', score: scores.gut, delay: '0.7s' },
    { name: 'Inflammation Load', score: scores.inflammation, delay: '0.8s' },
  ];
  return domains
    .map(
      (d) =>
        `<div class="dl-row"><div class="dl-name">${d.name}</div><div class="dl-score" style="color:${scoreColor(d.score)}">${d.score}</div><div class="dl-track"><div class="dl-fill" style="background:${scoreColor(d.score)};--pct:${d.score}%;--delay:${d.delay}"></div></div></div>`,
    )
    .join('\n        ');
}

function renderBloodObservations(obs: UserReportAiData['bloodObservations']): string {
  return obs
    .map((o) => {
      const fullClass = o.isFull ? ' full' : '';
      return `<div class="obs-panel ${o.variant}${fullClass}">
      <div class="obs-icon-bg">${o.icon}</div>
      <div class="obs-heading">${h(o.title)}</div>
      <div class="obs-body">${o.body}</div>
    </div>`;
    })
    .join('\n    ');
}

function renderFocusAreas(areas: UserReportAiData['focusAreas']): string {
  return areas
    .map((a) => {
      const wrapClass = a.isFull ? ' focus-card-full' : '';
      return `<div class="${wrapClass.trim() ? wrapClass.trim() : ''}"><div class="focus-panel ${a.variant}">
      <div class="focus-panel-icon">${a.icon}</div>
      <div class="focus-panel-title">${h(a.title)}</div>
      <div class="focus-panel-body">${a.body}</div>
    </div></div>`;
    })
    .join('\n    ');
}

function renderSupplementRows(supplements: UserReportAiData['supplements']): string {
  return supplements
    .map((s, i) => {
      const bg = i % 2 === 1 ? ' style="background:rgba(26,74,58,0.025)"' : '';
      return `<div class="supp-row supp-row-3col"${bg}>
      <div class="supp-cell"><div class="supp-name">${h(s.name)}</div><div class="supp-sub">${h(s.sub)}</div></div>
      <div class="supp-cell">${h(s.why)}</div>
      <div class="supp-cell"><div class="supp-benefit">${h(s.benefit)}</div></div>
    </div>`;
    })
    .join('\n    ');
}

function renderOptionalAddons(addons: UserReportAiData['optionalAddons']): string {
  return addons
    .map(
      (a) => `<div class="addon-card">
      <div class="addon-info">
        <div class="ao-name">${h(a.name)}</div>
        <div class="ao-sub">${h(a.sub)}</div>
        <div class="ao-why">${h(a.why)}</div>
      </div>
      <div><div class="ao-price">&#x20B9;${h(a.pricePerMonth)}</div><div class="ao-price-note">per month</div></div>
    </div>`,
    )
    .join('\n    ');
}

function renderImprovementPhases(phases: ImprovementPhase[]): string {
  const colClasses = ['p1', 'p2', 'p3'];
  return phases
    .map((p, i) => {
      const items = p.items
        .map(
          (item) =>
            `<div class="tl-item"><div class="tl-dot"></div><div class="tl-text">${h(item)}</div></div>`,
        )
        .join('\n      ');
      return `<div class="tl-col ${colClasses[i] ?? 'p1'}">
      <div class="tl-phase">${h(p.phase)}</div>
      <div class="tl-when">${h(p.when)}</div>
      ${items}
    </div>`;
    })
    .join('\n    ');
}

function renderDietaryRows(rows: UserReportAiData['dietaryRows']): string {
  return rows
    .map((r) => {
      const reduceStyle = r.isReduce
        ? ' style=""'
        : '';
      const keyStyle = r.isReduce
        ? ' style="background:var(--rose-l);color:var(--rose);"'
        : '';
      return `<div class="diet-row"${reduceStyle}>
      <div class="diet-key"${keyStyle}>${r.icon} ${h(r.label)}</div>
      <div class="diet-val">${h(r.value)}</div>
    </div>`;
    })
    .join('\n    ');
}

function renderTimingNotes(notes: string[]): string {
  return notes
    .map(
      (n) =>
        `<div style="font-family:'Syne',sans-serif;font-size:12.5px;color:var(--ink-m);">${n}</div>`,
    )
    .join('\n      ');
}

function renderInteractionChecklist(items: UserReportAiData['interactionChecklist']): string {
  return items
    .map(
      (item) =>
        `<div class="safety-item"><div class="si-check">${item.isWarning ? '⚠' : '✓'}</div>${h(item.text)}</div>`,
    )
    .join('\n      ');
}

function renderSuppressors(suppressors: string[]): string {
  return suppressors
    .map(
      (s) =>
        `<div class="sb-item"><div class="sb-pip">↓</div><div class="sb-text">${h(s)}</div></div>`,
    )
    .join('\n        ');
}

export function renderUserReportHtml(
  aiData: UserReportAiData,
  patient: {
    name: string;
    firstName: string;
    lastName: string;
    age: number;
    gender: string;
    diet: string;
    goals: string;
    reportDate: string;
    supplementCount: number;
    patientRef?: string;
  },
  doctorName: string,
  approvalDate: string,
): string {
  const overallScore = Math.round(
    (aiData.domainScores.energy +
      aiData.domainScores.nutrient +
      aiData.domainScores.sleep +
      aiData.domainScores.metabolic +
      aiData.domainScores.gut +
      aiData.domainScores.inflammation) /
      6,
  );

  const uveraaMRP = aiData.uveraaMRP ?? '—';
  const marketMRP = aiData.marketMRP ?? '—';
  const uveraaPriceDisplay = aiData.uveraaMRP ? `&#x20B9;${aiData.uveraaMRP}` : '—';
  const marketPriceDisplay = aiData.marketMRP ? `&#x20B9;${aiData.marketMRP}` : '—';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Uveraa — ${h(patient.name)} · Health Report</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,500;0,700;1,400;1,500&family=Syne:wght@400;500;600;700&family=Lora:ital,wght@0,400;0,500;1,400&display=swap" rel="stylesheet">
<style>
${CSS}
</style>
</head>
<body>

<div class="wrap">

<!-- COVER -->
<div class="cover">
  <div class="cover-bg"></div>
  <div class="cover-grid-lines"></div>
  <div class="cover-inner">
    <div class="cover-wordmark">Uveraa — Personalized Health System</div>
    <div class="cover-headline">${h(patient.firstName)}<br><em>${h(patient.lastName)}</em></div>
    <div class="cover-tagline">Your personalized health report · Full plan with blood analysis</div>
    <div class="cover-tags">
      <span class="cover-tag">${h(patient.age)} years · ${h(patient.gender)} · ${h(aiData.city)}</span>
      <span class="cover-tag">${h(patient.diet)}</span>
      <span class="cover-tag">${h(patient.reportDate)}</span>
      <span class="cover-tag">Goals: ${h(patient.goals)}</span>
    </div>
  </div>
</div>

<!-- 01 HEALTH IDENTITY -->
<div class="sec fadein" style="--delay:0.1s">
  <div class="sec-head"><div class="sec-num">01</div><div class="sec-title">Your Health Identity</div></div>
  <div class="sec-rule"></div>
  <div class="id-band">
    <div class="id-left">
      <div class="id-name">${h(patient.name)}</div>
      <div class="id-row">${h(patient.age)} years &nbsp;·&nbsp; ${h(patient.gender)} &nbsp;·&nbsp; ${h(aiData.city)}</div>
      <div class="id-row">${h(patient.diet)} &nbsp;·&nbsp; Full Plan Active</div>
      <div class="id-goal">↗ ${h(patient.goals)}</div>
    </div>
    <div class="id-right">
      <div class="id-sl">Plan Status</div>
      <div class="id-status"><div class="id-dot"></div><div class="id-status-text">Full Plan — Blood Report Integrated</div></div>
      <div class="id-status"><div class="id-dot"></div><div class="id-status-text">Clinical Review: Cleared &amp; Approved</div></div>
      <div class="id-status"><div class="id-dot"></div><div class="id-status-text">${h(patient.supplementCount)} Nutrients Selected For Your Biology</div></div>
    </div>
  </div>
  <div class="id-italic">Your plan has been built using your lifestyle assessment and blood biomarkers. It is personalized to your biology — not a general recommendation.</div>
</div>

<!-- 02 BODY SCORE -->
<div class="sec fadein" style="--delay:0.15s">
  <div class="sec-head"><div class="sec-num">02</div><div class="sec-title">Your Body Score</div></div>
  <div class="sec-rule"></div>
  <div class="score-section">
    <div class="radial-wrap">
      ${renderRadarSvg(aiData.domainScores)}
      <div class="radial-center">
        <div class="rc-big">${overallScore}</div>
        <div class="rc-sub">/ 100</div>
        <div class="rc-verdict">${h(aiData.scoreVerdict)}</div>
      </div>
    </div>
    <div>
      <div style="display:grid;grid-template-columns:156px 36px 1fr;gap:12px;padding:10px 0;border-bottom:1px solid rgba(26,74,58,0.08);">
        <span style="font-family:'Syne',sans-serif;font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#AEA89F;">Domain</span>
        <span style="font-family:'Syne',sans-serif;font-size:10px;font-weight:700;text-align:right;color:#AEA89F;">Score</span>
        <span style="font-family:'Syne',sans-serif;font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#AEA89F;">Progress</span>
      </div>
      <div class="domain-list">
        ${renderDomainRows(aiData.domainScores)}
      </div>
      <div class="suppressor-block">
        <div class="sb-title">What's pulling your score down</div>
        ${renderSuppressors(aiData.suppressors)}
      </div>
    </div>
  </div>
</div>

<!-- 03 WHAT YOUR BLOOD WORK REVEALED -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">03</div><div class="sec-title">What Your Blood Work Revealed</div></div>
  <div class="sec-rule"></div>
  <div class="obs-grid">
    ${renderBloodObservations(aiData.bloodObservations)}
  </div>
</div>

<!-- 03B YOUR CLINICAL FOCUS AREAS -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">03 — Focus</div><div class="sec-title">Your Clinical Focus Areas</div></div>
  <div class="sec-rule"></div>
  <div class="sec-lede">Four clinical signals identified in your profile — explained in plain language. Your plan addresses each of these directly.</div>
  <div class="focus-grid-cards">
    ${renderFocusAreas(aiData.focusAreas)}
  </div>
</div>

<!-- 04 PERSONALIZED NUTRIENT SYSTEM -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">04</div><div class="sec-title">Your Personalized Nutrient System</div></div>
  <div class="sec-rule"></div>
  <div class="sec-lede">Based on your biology, our clinical team has selected <strong>${h(patient.supplementCount)} supplements</strong> tailored specifically for you. Nothing generic. Nothing unnecessary.</div>
  <div class="sec-lede-sub">Your daily sachet covers all timing and nutrient sequencing — engineered for your biology so you never have to think about it.</div>
  <div class="supp-wrap">
    <div class="supp-thead supp-thead-3col">
      <div class="supp-th">Supplement</div>
      <div class="supp-th">Why You Need It</div>
      <div class="supp-th">Primary Benefit</div>
    </div>
    ${renderSupplementRows(aiData.supplements)}
  </div>
  <div class="supp-foot">Your personalized stack is clinically reviewed and optimized for absorption timing, safety, and daily compliance. No dosages are shown in this document — your exact formulation is included in your kit documentation.</div>
</div>

<!-- 05 SACHET -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">05</div><div class="sec-title">The Sachet Advantage</div></div>
  <div class="sec-rule"></div>
  <div class="sachet-hero">
    <div class="sachet-photo-wrap">
      <div class="sachet-photo-caption">Your daily sachet — pre-measured, personalized, ready.</div>
    </div>
    <div class="sachet-hero-right">
      <div class="sachet-heading">One Sachet.<br>One Day.<br>Your exact stack.</div>
      <div class="sachet-desc">Your 30-day kit arrives as 30 pre-measured daily sachets — each containing your exact personal stack, calibrated for absorption timing and nutrient synergy.</div>
      <div class="sachet-r-title">Unlike multiple supplement bottles</div>
      <div class="sf"><div class="sf-check">✓</div><div class="sf-text">No guesswork on daily doses — pre-calibrated to precision</div></div>
      <div class="sf"><div class="sf-check">✓</div><div class="sf-text">Optimized for nutrient interaction and absorption sequencing</div></div>
      <div class="sf"><div class="sf-check">✓</div><div class="sf-text">Travel-friendly, tamper-evident, one action per day</div></div>
      <div class="sf"><div class="sf-check">✓</div><div class="sf-text">Higher compliance — no dosing confusion or over-supplementation</div></div>
      <div class="sf"><div class="sf-check">✓</div><div class="sf-text">Built only for your biology. Nothing extra. Nothing missing.</div></div>
    </div>
  </div>
</div>


<!-- 06 YOUR PLAN INVESTMENT -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">06</div><div class="sec-title">Your Plan Investment</div></div>
  <div class="sec-rule"></div>
  <div class="price-compare-strip">
    <div class="pcs-heading">Why buying supplements separately doesn't work</div>
    <div class="pcs-grid">
      <div class="pcs-card">
        <div class="pcs-icon">📦</div>
        <div class="pcs-label">The Waste Problem</div>
        <div class="pcs-body">Most supplement bottles contain 60–90 tablets. You'd open ${h(patient.supplementCount)} separate bottles a month — buying far more than you need, at full retail markup.</div>
      </div>
      <div class="pcs-card">
        <div class="pcs-icon">⚗️</div>
        <div class="pcs-label">The Precision Problem</div>
        <div class="pcs-body">Generic dosages are population averages. They are not calibrated to your specific blood markers, deficiency depth, or lifestyle biology.</div>
      </div>
      <div class="pcs-card">
        <div class="pcs-icon">🔄</div>
        <div class="pcs-label">The Compliance Problem</div>
        <div class="pcs-body">Managing ${h(patient.supplementCount)} separate bottles, timings, and interactions every single day leads to confusion — and stops within 2 weeks for most people.</div>
      </div>
    </div>
    <div class="pcs-vs">
      <div class="pcs-vs-left">
        <div class="pcs-vs-label">Buying these supplements separately</div>
        <div class="pcs-vs-price strike">${marketPriceDisplay}<span class="pcs-vs-suffix">/month</span></div>
        <div class="pcs-vs-sub">Generic · Bottles · No personalization · No clinical review</div>
      </div>
      <div class="pcs-vs-divider">vs</div>
      <div class="pcs-vs-right">
        <div class="pcs-vs-label">Your Uveraa plan</div>
        <div class="pcs-vs-price green">${uveraaPriceDisplay}<span class="pcs-vs-suffix">/month</span></div>
        <div class="pcs-vs-sub">Calibrated · Sachet · Built for your biology · Doctor reviewed</div>
      </div>
    </div>
  </div>
  <div class="price-card">
    <div class="pc-label">Your 30-Day Personalized Kit — ${h(patient.supplementCount)} Supplements</div>
    <div class="pc-amount"><sup>&#x20B9;</sup>${h(uveraaMRP)}</div>
    <div class="pc-meta">GST inclusive &nbsp;·&nbsp; Free delivery &nbsp;·&nbsp; 30 personalized daily sachets</div>
    <div class="pc-desc">Every supplement selected exclusively for ${h(patient.firstName)}'s biology &nbsp;·&nbsp; Clinically reviewed &amp; cleared</div>
  </div>
</div>

<!-- 07 WANT MORE IMPACT? -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">07</div><div class="sec-title">Want More Impact? — Optional Add-Ons Built for Your Biology</div></div>
  <div class="sec-rule"></div>
  <div class="sec-lede">Your core plan is complete as it is. These add-ons are matched to your biology for an extra edge — not required, but if you want stronger results, they're already waiting. <strong>Select any or all and they'll be included in your daily sachet automatically.</strong></div>
  <div class="addon-grid">
    ${renderOptionalAddons(aiData.optionalAddons)}
  </div>
</div>

<!-- 08 START YOUR JOURNEY + RESET ADVANTAGE -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">08</div><div class="sec-title">Start Your Personalized Journey</div></div>
  <div class="sec-rule"></div>
  <div style="font-family:'Playfair Display',serif;font-size:18px;font-style:italic;color:var(--forest);line-height:1.65;margin-bottom:28px;">Your health transformation does not require extremes. It requires structure, consistency, and precision.</div>

  <div class="cta-grid">
    <div class="cta-card primary">
      <div class="cta-ey">1-Month Plan</div>
      <div class="cta-amt">${uveraaPriceDisplay}</div>
      <div class="cta-note">GST inclusive · Free delivery · 30 daily sachets</div>
      <div class="cta-btn-inner">Start 1-Month Plan</div>
    </div>
    <div class="cta-card secondary">
      <div class="cta-ey">3-Month Health Upgrade</div>
      <div class="cta-amt">${aiData.uveraaMRP ? `&#x20B9;${aiData.uveraaMRP + 1000}` : '—'} <span style="font-size:14px;color:var(--ink-s);font-family:'Syne',sans-serif">due today</span></div>
      <div class="cta-note">${uveraaPriceDisplay} Month 1 &nbsp;+&nbsp; &#x20B9;1,000 redeemable in Month 3</div>
      <div class="cta-btn-inner">Start 3-Month Plan</div>
    </div>
  </div>

  <div class="upgrade-block">
    <div class="ub-heading">How the Reset Advantage works</div>
    <div class="ub-body">Pay just <strong>&#x20B9;1,000 extra today</strong> as a fully redeemable deposit — and we promise you <strong>12% off your personalized kit for both Month 2 and Month 3</strong>, whatever your updated plan comes out to be. The &#x20B9;1,000 is fully adjusted in Month 3. Your biology may change, your stack may update, your price may shift — the 12% discount is guaranteed regardless.</div>

    <div class="upgrade-table-wrap">
      <table class="upgrade-table">
        <thead>
          <tr>
            <th></th>
            <th>Base Price</th>
            <th>Deposit</th>
            <th>Discount</th>
            <th>Redeem</th>
            <th>You Pay</th>
          </tr>
        </thead>
        <tbody>
          <tr class="ut-m1">
            <td class="ut-label">Month 1</td>
            <td class="ut-num">${uveraaPriceDisplay}</td>
            <td class="ut-num">&#x20B9;1,000</td>
            <td class="ut-dash">—</td>
            <td class="ut-dash">—</td>
            <td class="ut-pay">${aiData.uveraaMRP ? `&#x20B9;${aiData.uveraaMRP + 1000}` : '—'}</td>
          </tr>
          <tr class="ut-m2">
            <td class="ut-label">Month 2</td>
            <td class="ut-num ut-muted">Your kit price</td>
            <td class="ut-dash">—</td>
            <td class="ut-disc">12%</td>
            <td class="ut-dash">—</td>
            <td class="ut-pay ut-formula">Kit × 0.88</td>
          </tr>
          <tr class="ut-m3">
            <td class="ut-label">Month 3</td>
            <td class="ut-num ut-muted">Your kit price</td>
            <td class="ut-dash">—</td>
            <td class="ut-disc">12%</td>
            <td class="ut-redeem">&#x20B9;1,000</td>
            <td class="ut-pay ut-formula">(Kit × 0.88) − &#x20B9;1,000</td>
          </tr>
        </tbody>
      </table>
      <div class="ut-footnote">* Base price for Months 2 and 3 is recalculated based on your updated stack at each reassessment. The 12% discount and &#x20B9;1,000 redemption apply regardless of the updated amount. &nbsp;·&nbsp; Cancel before Month 2 dispatch and your &#x20B9;1,000 deposit is refunded in full.</div>
    </div>
  </div>
</div>

<!-- 09 EXPECTED IMPROVEMENT OUTLOOK -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">09</div><div class="sec-title">Your Expected Improvement Outlook</div></div>
  <div class="sec-rule"></div>
  <div class="timeline-grid">
    ${renderImprovementPhases(aiData.improvementPhases)}
  </div>
</div>

<!-- 10 YOUR PERSONALIZED DIETARY GUIDANCE -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">10</div><div class="sec-title">Your Personalized Dietary Guidance</div></div>
  <div class="sec-rule"></div>
  <div class="sec-lede">Your dietary plan works alongside your supplement stack. Built from your blood work, diet type, and the specific signals in your profile — not generic guidance.</div>

  <div style="background:var(--forest);border-radius:var(--r);padding:26px 32px;display:flex;gap:28px;align-items:center;margin-bottom:20px;">
    <div>
      <div style="font-family:'Syne',sans-serif;font-size:10px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:rgba(255,255,255,0.5);margin-bottom:6px;">Your protein target</div>
      <div style="font-family:'Playfair Display',serif;font-size:64px;font-weight:400;color:#fff;line-height:1;">${h(aiData.proteinTarget)}<span style="font-size:22px;opacity:0.55;font-family:'Syne',sans-serif;font-weight:400;"> g</span></div>
      <div style="font-family:'Syne',sans-serif;font-size:12px;color:rgba(255,255,255,0.5);margin-top:4px;">~${(aiData.proteinTarget / aiData.weightKg).toFixed(1)} g per kg body weight · per day</div>
    </div>
    <div style="font-family:'Syne',sans-serif;font-size:12.5px;color:rgba(255,255,255,0.75);line-height:1.7;">${h(aiData.proteinRationale)}</div>
  </div>

  <div class="diet-table">
    ${renderDietaryRows(aiData.dietaryRows)}
  </div>

  <div style="margin-top:16px;background:var(--forest-xl);border:1px solid rgba(26,74,58,0.14);border-radius:var(--r);padding:20px 24px;">
    <div style="font-family:'Syne',sans-serif;font-size:10px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:var(--ink-xs);margin-bottom:14px;">Supplement Timing Notes</div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${renderTimingNotes(aiData.timingNotes)}
    </div>
  </div>
</div>

<!-- 11 DRUG & SUPPLEMENT INTERACTION CHECK -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">11</div><div class="sec-title">Drug &amp; Supplement Interaction Check</div></div>
  <div class="sec-rule"></div>
  <div class="clinical-box">
    <div class="cb-h">${h(aiData.interactionTitle)}</div>
    <div class="cb-b">${h(aiData.interactionText)}</div>
    <div class="safety-list">
      ${renderInteractionChecklist(aiData.interactionChecklist)}
    </div>
  </div>
</div>

<!-- 12 TRACKING YOUR RESULTS -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">12</div><div class="sec-title">Tracking Your Results</div></div>
  <div class="sec-rule"></div>
  <div class="review-strip">
    <div class="rv-phase">
      <div class="rv-day">30</div>
      <div class="rv-lbl">Day Check-In</div>
      <div class="rv-txt">WhatsApp survey — energy, sleep, gut scored 1–10 vs Day 0. Biosynq profile updates. Month 2 stack adapted based on your actual response.</div>
    </div>
    <div class="rv-phase">
      <div class="rv-day">60</div>
      <div class="rv-lbl">B12 Mini-Retest</div>
      <div class="rv-txt">B12 blood draw via Thyrocare home collection. Stack adjusted based on where your levels land. Month 2 plan finalized with updated data.</div>
    </div>
    <div class="rv-phase">
      <div class="rv-day">90</div>
      <div class="rv-lbl">Full Thyrocare Panel</div>
      <div class="rv-txt">Complete panel — Vitamin D, B12, lipids, inflammation, liver, kidney, thyroid. New Body Score calculated. Month 3 plan built from your verified numbers.</div>
    </div>
  </div>
</div>

<!-- 13 MONTH 2 & 3 ADAPTATION PREVIEW -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">13</div><div class="sec-title">Month 2 &amp; 3 Adaptation Preview</div></div>
  <div class="sec-rule"></div>
  <div class="sec-lede">Month 2 is different from Month 1. Your stack adapts to your progress — not a static repeat.</div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
    <div style="border-radius:var(--r);padding:24px 26px;background:var(--parch);">
      <div style="font-family:'Syne',sans-serif;font-size:10px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:var(--ink-xs);margin-bottom:6px;">Month 2 · Days 31–60</div>
      <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:500;color:var(--forest);margin-bottom:12px;">${h(aiData.month2Title)}</div>
      <div style="font-size:13px;color:var(--ink-m);line-height:1.7;">${h(aiData.month2Text)}</div>
      <div style="font-family:'Syne',sans-serif;font-size:11px;font-weight:600;color:var(--forest-m);margin-top:10px;">${h(aiData.month2Footnote)}</div>
    </div>
    <div style="border-radius:var(--r);padding:24px 26px;background:var(--gold-l);">
      <div style="font-family:'Syne',sans-serif;font-size:10px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:var(--ink-xs);margin-bottom:6px;">Month 3 · Days 61–90</div>
      <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:500;color:var(--forest);margin-bottom:12px;">${h(aiData.month3Title)}</div>
      <div style="font-size:13px;color:var(--ink-m);line-height:1.7;">${h(aiData.month3Text)}</div>
      <div style="font-family:'Syne',sans-serif;font-size:11px;font-weight:600;color:var(--forest-m);margin-top:10px;">${h(aiData.month3Footnote)}</div>
    </div>
  </div>
</div>

<!-- 14 DOCTOR SIGNATURE -->
<div class="sec-sm fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">14</div><div class="sec-title">Doctor's Note</div></div>
  <div class="sec-rule"></div>
  <div style="background:var(--white);border:1px solid rgba(26,74,58,0.12);border-radius:var(--r);padding:36px 40px;text-align:center;">
    <div style="display:inline-block;background:var(--forest-xl);border:1px solid rgba(26,74,58,0.2);border-radius:100px;padding:7px 18px;font-family:'Syne',sans-serif;font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:var(--forest);margin-bottom:20px;">✓ Clinically Reviewed &amp; Approved</div>
    <div style="height:56px;border-bottom:1px solid rgba(26,74,58,0.15);margin-bottom:10px;"></div>
    <div style="font-family:'Playfair Display',serif;font-size:17px;color:var(--forest);">${h(doctorName)}</div>
    <div style="font-family:'Syne',sans-serif;font-size:11px;color:var(--ink-xs);margin-top:4px;">Approved ${h(approvalDate)} · Uveraa Clinical Partner</div>
    <div style="font-family:'Lora',serif;font-style:italic;font-size:14px;color:var(--ink-s);margin-top:18px;line-height:1.7;">"${h(aiData.doctorNote)}"</div>
  </div>
</div>

<!-- 15 JOURNEY -->
<div class="sec fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">15</div><div class="sec-title">Your Uveraa Journey — What Happens Next</div></div>
  <div class="sec-rule"></div>
  <div class="sec-lede">From the moment you confirm your plan to your 90-day biological review — here is exactly what Uveraa does, and when.</div>
  <div class="journey-timeline">

    <div class="jt-phase phase-pre">
      <div class="jt-phase-label">Before You Begin</div>
      <div class="jt-events">
        <div class="jt-event">
          <div class="jt-day">Day −6</div>
          <div class="jt-content">
            <div class="jt-title">You confirm your personalized plan</div>
            <div class="jt-body">Review your report, confirm your stack, and activate your plan. Our clinical team is notified.</div>
          </div>
        </div>
        <div class="jt-event">
          <div class="jt-day">Day −3</div>
          <div class="jt-content">
            <div class="jt-title">Your personalized supplement kit is dispatched</div>
            <div class="jt-body">Your 30 pre-measured daily sachets are packed and shipped. You'll receive a tracking link via WhatsApp and email.</div>
          </div>
        </div>
        <div class="jt-event highlight">
          <div class="jt-day">Day 0</div>
          <div class="jt-content">
            <div class="jt-title">Kit arrives at your doorstep</div>
            <div class="jt-body">Your sachet kit is delivered. Open Day 1 sachet and you're ready to begin.</div>
          </div>
        </div>
      </div>
    </div>

    <div class="jt-phase phase-active">
      <div class="jt-phase-label">Your Active Month</div>
      <div class="jt-events">
        <div class="jt-event highlight">
          <div class="jt-day">Day 1</div>
          <div class="jt-content">
            <div class="jt-title">Your plan begins</div>
            <div class="jt-body">Take your first sachet. Your Uveraa tracker activates. Daily check-in nudges begin via WhatsApp.</div>
          </div>
        </div>
        <div class="jt-event">
          <div class="jt-day">Days 1–7</div>
          <div class="jt-content">
            <div class="jt-title">Onboarding check-in</div>
            <div class="jt-body">Our care team checks in on Day 3 and Day 7 — confirming you're comfortable with your sachet routine and answering any early questions.</div>
          </div>
        </div>
        <div class="jt-event">
          <div class="jt-day">Days 1–25</div>
          <div class="jt-content">
            <div class="jt-title">Daily sachet tracker &amp; ongoing support</div>
            <div class="jt-body">Mark your daily sachet consumed in your Uveraa app. Your compliance score is tracked live. Doctor is available on chat for any questions, discomforts, or observations. Weekly energy and symptom nudges keep you on track.</div>
          </div>
        </div>
        <div class="jt-event">
          <div class="jt-day">Day 15</div>
          <div class="jt-content">
            <div class="jt-title">Midway progress review</div>
            <div class="jt-body">A brief 5-question check-in from your clinical team. We note early improvements, flag any discomforts, and confirm the stack is working as expected. No changes to your plan at this stage — only listening.</div>
          </div>
        </div>
        <div class="jt-event">
          <div class="jt-day">Day 25</div>
          <div class="jt-content">
            <div class="jt-title">Reassessment &amp; Body Score recalculation</div>
            <div class="jt-body">You receive a full reassessment prompt. Your Body Score is recalculated using your progress data and compliance score. Optional: upload updated lab reports for marker-level tracking. Stack refinements are prepared for Month 2.</div>
          </div>
        </div>
        <div class="jt-event">
          <div class="jt-day">Day 27</div>
          <div class="jt-content">
            <div class="jt-title">Month 2 kit dispatched</div>
            <div class="jt-body">Your updated Month 2 plan is finalized and dispatched — so it arrives before Day 30 with zero gap in your routine.</div>
          </div>
        </div>
        <div class="jt-event highlight">
          <div class="jt-day">Day 30</div>
          <div class="jt-content">
            <div class="jt-title">Month 2 kit arrives</div>
            <div class="jt-body">Seamless continuation. No interruption. Your Month 2 stack may be refined based on your reassessment — fewer supplements if deficiencies have corrected, stronger doses if needed.</div>
          </div>
        </div>
      </div>
    </div>

    <div class="jt-phase phase-deep">
      <div class="jt-phase-label">Deep Correction</div>
      <div class="jt-events">
        <div class="jt-event highlight">
          <div class="jt-day">Day 90</div>
          <div class="jt-content">
            <div class="jt-title">Full biological review &amp; future dosage planning</div>
            <div class="jt-body">A complete re-evaluation of your biology using updated blood markers and lifestyle data. Your Body Score is recalculated from fresh labs. Your supplement plan for the next quarter is built from your new baseline — not the old one.</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>

<!-- 16 QUALITY -->
<div class="sec-sm fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">16</div><div class="sec-title">Quality &amp; Efficacy Assurance</div></div>
  <div class="sec-rule"></div>
  <div class="qual-row">
    <div class="qual-badge">
      <div class="qual-icon-fda">
        <div class="fda-flag">🇺🇸</div>
        <div class="fda-text">US FDA</div>
        <div class="fda-sub">FACILITY</div>
      </div>
      <div class="qual-label">Manufactured in a US FDA<br>Registered Facility</div>
    </div>
    <div class="qual-badge"><div class="qual-icon">🏭</div><div class="qual-label">GMP-Certified Manufacturing</div></div>
    <div class="qual-badge"><div class="qual-icon">🔬</div><div class="qual-label">Third-Party Tested</div></div>
    <div class="qual-badge"><div class="qual-icon">🧪</div><div class="qual-label">Stability Tested</div></div>
    <div class="qual-badge"><div class="qual-icon">📚</div><div class="qual-label">Evidence-Backed Dosages</div></div>
  </div>
</div>

<!-- 17 CLINICAL -->
<div class="sec-sm fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">17</div><div class="sec-title">Clinically Reviewed &amp; Safety Assured</div></div>
  <div class="sec-rule"></div>
  <div class="clinical-box">
    <div class="cb-h">Reviewed by Uveraa Clinical Advisory Panel</div>
    <div class="cb-b">All recommendations in this report have been reviewed through Uveraa's structured clinical validation process involving experienced doctors and certified nutritionists. Your supplement stack has been checked for interactions, upper safety limits, dosage appropriateness, and biological eligibility before being finalized.</div>
    <div class="safety-list">
      <div class="safety-item"><div class="si-check">✓</div>Continue all prescribed medications — this plan complements, not replaces, medical care</div>
      <div class="safety-item"><div class="si-check">✓</div>Time-bound formulations are reviewed and adjusted at your monthly cycle</div>
      <div class="safety-item"><div class="si-check">✓</div>If unexpected symptoms occur, discontinue and consult your physician</div>
      <div class="safety-item"><div class="si-check">✓</div>Your plan is within all established nutrient interaction and safety thresholds</div>
    </div>
  </div>
</div>



<!-- DISCLAIMER -->
<div class="disclaimer">
  <div class="disc-title">Report Governance &amp; Disclaimer</div>
  <div class="disc-body">This report is generated from the lifestyle information and blood marker data submitted by you. Please ensure your details are accurate, as your personalized plan is based on this data. This document is not a medical diagnosis. Uveraa uses language such as "support", "improve", "restore", and "stabilize" intentionally — we do not claim to cure, treat, reverse, or eliminate any medical condition. Generated using Uveraa's deterministic clinical engine (Biosynq) and reviewed by the Uveraa Clinical Advisory Panel before dispatch.</div>
</div>

<!-- 18 SUPPORT -->
<div class="sec-sm fadein" style="--delay:0.2s">
  <div class="sec-head"><div class="sec-num">18</div><div class="sec-title">We're Here For You</div></div>
  <div class="sec-rule"></div>
  <div class="support-grid">
    <div class="support-card"><div class="sup-icon">💬</div><div><div class="sup-title">Chat With Us</div><div class="sup-body">Available on WhatsApp. Questions about your plan, sachets, or progress — we respond within hours.</div></div></div>
    <div class="support-card"><div class="sup-icon">📞</div><div><div class="sup-title">Call Our Care Team</div><div class="sup-body">Speak with a nutritionist or clinical coordinator. Book a call from your dashboard at any time.</div></div></div>
  </div>
</div>



<!-- FOOTER -->
<div class="footer">
  <strong>UVERAA</strong><br>
  Your biology, understood.<br>
  ${h(patient.name)} &nbsp;·&nbsp; ${h(approvalDate)} &nbsp;·&nbsp; Personal &amp; Confidential
</div>

</div><!-- /wrap -->
<script>
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.style.animationPlayState = 'running';
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });
document.querySelectorAll('.fadein').forEach(el => {
  el.style.animationPlayState = 'paused';
  observer.observe(el);
});
const barObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.querySelectorAll('.dl-fill').forEach(bar => { bar.style.animationPlayState = 'running'; });
      barObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.3 });
document.querySelectorAll('.score-section').forEach(el => {
  el.querySelectorAll('.dl-fill').forEach(bar => { bar.style.animationPlayState = 'paused'; });
  barObserver.observe(el);
});
</script>
</body>
</html>`;
}
