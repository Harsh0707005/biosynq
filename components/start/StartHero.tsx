'use client';

import { useRef, useState } from 'react';
import { ArrowRight, FlaskConical, ShieldCheck, Stethoscope, Volume2, VolumeX } from 'lucide-react';

const ORANGE = '#FF4800';
const INK = '#111111';
const INK_2 = '#555555';
const HAIRLINE = '#E7DECF';
const CREAM = '#FAF7F2';
const CLINICAL = '#1B5E3F';

const TRUST = [
    { Icon: Stethoscope, label: 'Doctor + nutritionist reviewed' },
    { Icon: FlaskConical, label: 'Doses backed by blood markers' },
    { Icon: ShieldCheck, label: 'NABL-certified lab partner' },
] as const;

type Props = {
    /** Leaves the hero and opens the questionnaire. */
    onStart: () => void;
};

/**
 * What people meet before the questionnaire asks them for anything.
 *
 * The film is a portrait reel with its captions burned in, so it plays muted and still says
 * what it means; sound is one tap away for anyone who wants it. It keeps its full 9:16 frame
 * rather than being cropped to a landscape box, which would cut the captions off.
 */
export default function StartHero({ onStart }: Props) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [muted, setMuted] = useState(true);

    const toggleSound = () => {
        const video = videoRef.current;
        if (!video) return;
        video.muted = !video.muted;
        setMuted(video.muted);
        if (!video.muted) void video.play().catch(() => {});
    };

    return (
        <section
            className="border-b"
            style={{ borderColor: HAIRLINE, background: '#FFFFFF', fontFamily: 'DM Sans, sans-serif' }}
        >
            <div className="mx-auto grid max-w-[1180px] gap-8 px-5 pb-10 pt-8 sm:px-6 sm:pb-14 sm:pt-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-14 lg:py-14">
                <div className="max-w-[650px]">
                    <div
                        className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[12px] font-medium"
                        style={{ border: `1px solid ${CLINICAL}33`, background: `${CLINICAL}0f`, color: CLINICAL }}
                    >
                        <ShieldCheck size={14} strokeWidth={1.7} />
                        Clinically reviewed · Blood-work backed
                    </div>

                    <h1
                        className="mt-4 text-[38px] leading-[1.04] sm:text-[52px] lg:text-[58px]"
                        style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: INK }}
                    >
                        Supplements chosen for your body. Not everybody.
                    </h1>

                    <p
                        className="mt-4 max-w-[590px] text-[15px] leading-relaxed sm:text-[17px]"
                        style={{ color: INK_2 }}
                    >
                        Tell us how you feel. We confirm the signals with blood work, then a doctor and
                        nutritionist review your personalized supplements and doses.
                    </p>

                    <div className="mt-6 flex flex-col items-start gap-2.5 sm:flex-row sm:items-center">
                        <button
                            type="button"
                            onClick={onStart}
                            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold text-white transition-transform hover:-translate-y-0.5 active:translate-y-0 sm:w-auto"
                            style={{ background: ORANGE }}
                        >
                            Start my assessment
                            <ArrowRight size={16} />
                        </button>
                        <p className="text-[12.5px] leading-snug" style={{ color: '#8a8a84' }}>
                            Free · About 3 minutes · No payment required
                        </p>
                    </div>

                    <ul
                        className="mt-6 grid gap-2 border-t pt-4 sm:grid-cols-3"
                        style={{ borderColor: HAIRLINE }}
                    >
                        {TRUST.map(({ Icon, label }) => (
                            <li
                                key={label}
                                className="flex items-center gap-2 text-[12px] leading-snug"
                                style={{ color: INK_2 }}
                            >
                                <Icon size={15} strokeWidth={1.6} style={{ color: CLINICAL, flexShrink: 0 }} />
                                {label}
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="relative mx-auto w-full max-w-[340px] sm:max-w-[380px] lg:mx-0 lg:ml-auto">
                    <p
                        className="mb-2 text-[11px] uppercase tracking-[0.14em]"
                        style={{ color: ORANGE, fontFamily: 'DM Mono, ui-monospace, monospace' }}
                    >
                        Founder&apos;s message
                    </p>
                    <div
                        className="relative overflow-hidden rounded-2xl"
                        style={{ border: `1px solid ${HAIRLINE}`, background: CREAM }}
                    >
                        <video
                            ref={videoRef}
                            className="block aspect-[9/16] w-full object-cover"
                            src="/start-assets/questionnaire-hero.mp4"
                            poster="/start-assets/questionnaire-hero-poster.jpg"
                            autoPlay
                            muted
                            loop
                            playsInline
                            preload="metadata"
                            aria-label="Uveraa's founder on why supplements chosen without blood work fail"
                        />
                        <button
                            type="button"
                            onClick={toggleSound}
                            aria-label={muted ? 'Unmute video' : 'Mute video'}
                            className="absolute bottom-3 right-3 grid size-10 place-items-center rounded-full backdrop-blur-sm transition-transform hover:scale-105"
                            style={{ background: 'rgba(17,17,17,0.55)', color: '#FFFFFF' }}
                        >
                            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                        </button>
                    </div>
                </div>
            </div>
        </section>
    );
}
