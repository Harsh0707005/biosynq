/**
 * WhatsApp Integration Helper
 * 
 * In production, this would use the WhatsApp Cloud API or Twilio.
 * For now, we simulate sending messages by logging to console 
 * or creating a record in the database if we had a NotificationLog model.
 */

interface WhatsAppMessage {
    to: string;
    type: 'template';
    template: {
        name: string;
        language: { code: string };
        components?: any[];
    };
}

export async function sendWhatsAppMessage(to: string, templateName: string, variables: string[] = []) {
    const isProd = process.env.NODE_ENV === 'production';
    const hasKeys = process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID;

    // Sanitize phone number (remove +, spaces, etc)
    const formattedPhone = to.replace(/\D/g, '');

    if (!isProd || !hasKeys) {
        // Simulation Mode
        console.log(`[WhatsApp Simulation] Sending '${templateName}' to ${formattedPhone}`);
        console.log(`[WhatsApp Simulation] Variables:`, variables);
        return { success: true, messageId: `mock_msg_${Date.now()}` };
    }

    try {
        const url = `https://graph.facebook.com/v17.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

        const payload: WhatsAppMessage = {
            to: formattedPhone,
            type: 'template',
            template: {
                name: templateName,
                language: { code: 'en_US' },
                components: [
                    {
                        type: 'body',
                        parameters: variables.map(v => ({
                            type: 'text',
                            text: v
                        }))
                    }
                ]
            }
        };

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (!response.ok) {
            console.error('WhatsApp API Error:', data);
            return { success: false, error: data };
        }

        return { success: true, messageId: data.messages[0].id };

    } catch (error) {
        console.error('WhatsApp Send Error:', error);
        return { success: false, error };
    }
}
