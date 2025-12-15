import { Info } from 'lucide-react';

interface MicroPromptProps {
    text: string;
}

export default function MicroPrompt({ text }: MicroPromptProps) {
    return (
        <div className="mt-6 p-4 bg-cyan-50 border-l-4 border-cyan-500 rounded-r-xl">
            <div className="flex items-start gap-3">
                <Info className="w-5 h-5 text-cyan-600 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-cyan-900">
                    {text}
                </p>
            </div>
        </div>
    );
}
