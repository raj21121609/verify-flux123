// api/verify-payment.js
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

export default async function handler(req, res) {
    // CORS must be first
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST')    return res.status(405).json({ error: 'Method Not Allowed' });

    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, email } = req.body || {};

        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
            return res.status(400).json({ error: 'Missing required signature verification fields' });
        }

        if (!email || !email.includes('@')) {
            return res.status(400).json({ error: 'Missing or invalid user email' });
        }

        const keySecret = process.env.RAZORPAY_KEY_SECRET;

        if (!keySecret) {
            console.error('FATAL: Razorpay KEY_SECRET is not configured');
            return res.status(500).json({ error: 'Server configuration error' });
        }

        const expectedSignature = crypto
            .createHmac('sha256', keySecret)
            .update(razorpay_order_id + '|' + razorpay_payment_id)
            .digest('hex');

        if (expectedSignature !== razorpay_signature) {
            return res.status(400).json({ error: 'Payment signature verification failed' });
        }

        // Record the active subscription in the database
        const { error: dbErr } = await supabase
            .from('subscriptions')
            .upsert({
                email,
                status: 'active',
                payment_id: razorpay_payment_id,
                order_id: razorpay_order_id,
                created_at: new Date().toISOString()
            }, { onConflict: 'email' });

        if (dbErr) {
            console.error('Database insertion failed for subscription:', dbErr);
            return res.status(500).json({ error: 'Database update failed', detail: dbErr.message });
        }

        return res.status(200).json({ status: 'success', verified: true });

    } catch (err) {
        console.error('Verify payment error:', err);
        return res.status(500).json({ error: err.message || 'Verification handler failed' });
    }
}
