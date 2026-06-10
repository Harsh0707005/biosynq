import { Info } from 'lucide-react';

interface MicroPromptProps {
    text: string;
}

export default function MicroPrompt({ text }: MicroPromptProps) {
    return (
        <div className="mt-6 p-4 rounded-r" style={{ background: '#FFF5F0', borderLeft: '4px solid #FF4800' }}>
            <div className="flex items-start gap-3">
                <Info className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: '#FF4800' }} />
                <p className="text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                    {text}
                </p>
            </div>
        </div>
    );
}
