/** Read-only: build the agent's context for a conversation and print what it would say. Sends nothing. */
import { buildAgentContext } from '@/lib/whatsapp/aiAgent/contextBuilder';
import { getAgentProvider, parseJsonSafely } from '@/lib/whatsapp/aiAgent/provider';
import { prisma } from '@/lib/prisma/db';

(async () => {
    const [name, ...rest] = process.argv.slice(2);
    const msg = rest.join(' ');
    const user = await prisma.user.findFirst({ where: { name: { contains: name, mode: 'insensitive' } }, select: { id: true } });
    const conv = user && (await prisma.whatsAppConversation.findFirst({ where: { userId: user.id }, select: { id: true } }));
    if (!conv) throw new Error('no conversation');
    const ctx = await buildAgentContext({ conversationId: conv.id, userMessage: msg, matchedRule: null });
    console.log('released:', ctx.resultsReleased, 'files:', ctx.availableFiles.map((f) => f.key));
    const out = await getAgentProvider()!.complete({ system: ctx.systemPrompt, messages: [{ role: 'user', content: ctx.userPrompt }], timeoutMs: 60000 });
    const d = parseJsonSafely<any>(out.content);
    console.log(JSON.stringify(d, null, 1));
    if (process.env.SHOW_PROMPT) console.log(ctx.userPrompt);
    await prisma.$disconnect();
})();
