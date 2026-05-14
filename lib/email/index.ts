// Re-export the sendEmail function for convenience
export { sendEmail } from './resend';

// Example usage for sending emails from within your application:
//
// In a server component or API route:
//   import { sendEmail } from '@/lib/email';
//
//   await sendEmail({
//     to: 'user@example.com',
//     subject: 'Welcome to Uveraa',
//     html: '<h1>Welcome!</h1><p>Thanks for joining us.</p>',
//   });
//
// With multiple recipients:
//   await sendEmail({
//     to: ['user1@example.com', 'user2@example.com'],
//     subject: 'Important announcement',
//     text: 'This is important',
//   });
//
// Using the internal API endpoint from external scripts or services:
//   POST /api/internal/email
//   Content-Type: application/json
//
//   {
//     "to": "user@example.com",
//     "subject": "Email subject",
//     "text": "Plain text content",
//     "html": "<h1>HTML content</h1>",
//     "from": "custom@email.com" // optional
//   }
