import { Info } from 'lucide-react';

interface MicroPromptProps {
    text: string;
}

export default function MicroPrompt({ text }: MicroPromptProps) {
    return (
        <div className="mt-6 p-4 rounded-r-xl border-l-4" style={{ background: '#f5e9e2', borderColor: '#b85c35' }}>
            <div className="flex items-start gap-3">
                <Info className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: '#b85c35' }} />
                <p className="text-sm" style={{ color: '#7a3d22' }}>
                    {text}
                </p>
            </div>
        </div>
    );
}
