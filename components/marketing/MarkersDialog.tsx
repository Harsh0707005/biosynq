'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

const GROUPS: Array<{ title: string; items: string }> = [
    { title: 'Complete blood count', items: 'WBC, RBC, haemoglobin, haematocrit, MCV, MCH, MCHC, platelets' },
    { title: 'Thyroid profile', items: 'TSH, free T3, free T4, total T3, total T4' },
    { title: 'Lipid profile', items: 'Total cholesterol, LDL, HDL, VLDL, triglycerides, cholesterol ratio' },
    { title: 'Liver function', items: 'ALT, AST, ALP, total and direct bilirubin, albumin, globulin, A/G ratio' },
    { title: 'Kidney function', items: 'Creatinine, blood urea nitrogen, eGFR, uric acid' },
    { title: 'Metabolic panel', items: 'Fasting and random glucose, HbA1c, sodium, potassium, chloride, bicarbonate' },
    { title: 'Iron status', items: 'Serum iron, ferritin, TIBC, iron saturation' },
    { title: 'Vitamins', items: 'Vitamin B12, folate, vitamin D (25-OH)' },
    { title: 'Minerals', items: 'Calcium, phosphorus, magnesium, zinc' },
    { title: 'Inflammation', items: 'High-sensitivity CRP, ESR' },
    { title: 'Cardiovascular risk', items: 'Homocysteine, lipoprotein(a), ApoB' },
    { title: 'Hormones', items: 'Cortisol, DHEA-S, testosterone, free testosterone' },
];

/** A button that opens the list of markers a home collection covers. */
export default function MarkersDialog({ count }: { count: string }) {
    const ref = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        // A click on the backdrop is a click on the dialog element itself.
        const onClick = (e: MouseEvent) => {
            if (e.target === dialog) dialog.close();
        };
        dialog.addEventListener('click', onClick);
        return () => dialog.removeEventListener('click', onClick);
    }, []);

    return (
        <>
            <button
                type="button"
                onClick={() => ref.current?.showModal()}
                className="ml-1 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold"
                style={{ borderColor: '#FF4800', color: '#FF4800' }}
            >
                View list
            </button>
            <dialog
                ref={ref}
                className="m-auto w-[min(92vw,720px)] max-h-[85vh] overflow-y-auto rounded-3xl border p-0 backdrop:bg-black/50"
                style={{ borderColor: '#E7DECF' }}
                aria-labelledby="markers-title"
            >
                <div className="sticky top-0 flex items-center justify-between gap-4 border-b bg-white px-6 py-4" style={{ borderColor: '#E7DECF' }}>
                    <h2 id="markers-title" className="text-[20px]" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: '#111' }}>
                        {count} biomarkers in a home collection
                    </h2>
                    <button
                        type="button"
                        onClick={() => ref.current?.close()}
                        aria-label="Close"
                        className="rounded-full p-1.5 hover:bg-[#F4F4F4]"
                    >
                        <X size={18} />
                    </button>
                </div>
                <div className="grid gap-3 p-6 sm:grid-cols-2">
                    {GROUPS.map((g) => (
                        <div key={g.title} className="rounded-2xl border p-4" style={{ borderColor: '#E7DECF', background: '#FAF7F2' }}>
                            <p className="text-[14px] font-semibold" style={{ color: '#111' }}>
                                {g.title}
                            </p>
                            <p className="mt-1 text-[13px] leading-relaxed" style={{ color: '#555' }}>
                                {g.items}
                            </p>
                        </div>
                    ))}
                </div>
                <p className="px-6 pb-6 text-[12.5px]" style={{ color: '#8a8a84' }}>
                    The exact panel can vary slightly by lab. Your clinical team uses whichever markers come back.
                </p>
            </dialog>
        </>
    );
}
