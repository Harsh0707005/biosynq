'use client';

import { useEffect, useState } from 'react';

/**
 * The on-screen keyboard: how much of the layout viewport it covers, and whether it is up at all.
 *
 * Android used to leave the layout viewport full height behind the keyboard, so fixed elements sat
 * underneath it. The app now asks for the content to be resized instead (see the viewport in
 * app/layout.tsx), after which the keyboard covers nothing and `inset` is 0. "Up" is judged against
 * the tallest the window has been, because on a resizing browser the window itself gets shorter.
 *
 * In-app browsers (Instagram, Facebook) on iOS honour neither `interactiveWidget` nor `dvh`: there
 * the layout viewport stays full height and `inset` carries the real number, which is why anything
 * anchored to the bottom of the screen has to offset itself by it.
 */
export function useKeyboard(): { inset: number; open: boolean } {
    const [state, setState] = useState({ inset: 0, open: false });

    useEffect(() => {
        const vv = window.visualViewport;
        if (!vv) return;
        let tallest = Math.max(window.innerHeight, vv.height);
        const sync = () => {
            tallest = Math.max(tallest, window.innerHeight, vv.height);
            const covered = window.innerHeight - (vv.height + vv.offsetTop);
            const shrunk = tallest - vv.height;
            setState((prev) => {
                // Browser chrome collapsing moves this by a few pixels; only a keyboard is this big.
                const next = { inset: covered > 80 ? Math.round(covered) : 0, open: shrunk > 150 };
                return prev.inset === next.inset && prev.open === next.open ? prev : next;
            });
        };
        sync();
        vv.addEventListener('resize', sync);
        vv.addEventListener('scroll', sync);
        return () => {
            vv.removeEventListener('resize', sync);
            vv.removeEventListener('scroll', sync);
        };
    }, []);

    return state;
}

/**
 * The height actually visible right now, as a CSS length.
 *
 * `vh` is the *large* viewport and never shrinks for the keyboard; `dvh` does, but the Instagram and
 * Facebook in-app browsers on iOS do not implement it. visualViewport is the one measurement every
 * one of them reports honestly, so a sheet that must fit on screen sizes itself from this.
 */
export function useVisibleHeight(fallback = '100dvh'): string {
    const [height, setHeight] = useState<string | null>(null);

    useEffect(() => {
        const vv = window.visualViewport;
        if (!vv) return;
        const sync = () => setHeight(`${Math.round(vv.height)}px`);
        sync();
        vv.addEventListener('resize', sync);
        vv.addEventListener('scroll', sync);
        return () => {
            vv.removeEventListener('resize', sync);
            vv.removeEventListener('scroll', sync);
        };
    }, []);

    return height ?? fallback;
}
