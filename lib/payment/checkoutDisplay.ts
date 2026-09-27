/**
 * How the payment methods are laid out in Razorpay Checkout.
 *
 * Left to itself, Checkout decides for us: on Indian mobile it opens on UPI alone and folds
 * cards, netbanking and wallets behind "More options", which reads as though we only take UPI.
 * Declaring a block per method and naming their order puts all four in front of people.
 *
 * `show_default_blocks` stays true on purpose: anything Razorpay offers that is not named here
 * still appears, so enabling a new method in the dashboard does not need a deploy to show up,
 * and a method the account cannot serve simply drops out rather than leaving a dead end.
 */
export const RAZORPAY_METHOD_DISPLAY = {
    display: {
        blocks: {
            upi: { name: 'UPI', instruments: [{ method: 'upi' }] },
            card: { name: 'Cards', instruments: [{ method: 'card' }] },
            netbanking: { name: 'Netbanking', instruments: [{ method: 'netbanking' }] },
            wallet: { name: 'Wallets', instruments: [{ method: 'wallet' }] },
        },
        sequence: ['block.upi', 'block.card', 'block.netbanking', 'block.wallet'],
        preferences: { show_default_blocks: true },
    },
} as const;
