// api/create-order.js
import Razorpay from 'razorpay';

export default async function handler(req, res) {
    // CORS must be first
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST')    return res.status(405).json({ error: 'Method Not Allowed' });

    try {
        const { amount, currency, receipt } = req.body || {};

        if (!amount) {
            return res.status(400).json({ error: 'Amount is required' });
        }

        if (parseInt(amount) < 100) {
            return res.status(400).json({ error: 'Amount must be at least 100 paise' });
        }

        const keyId = process.env.RAZORPAY_KEY_ID;
        const keySecret = process.env.RAZORPAY_KEY_SECRET;

        if (!keyId || !keySecret) {
            console.error('FATAL: Razorpay API keys are not configured in environment variables');
            return res.status(500).json({ error: 'Server configuration error' });
        }

        const razorpay = new Razorpay({
            key_id: keyId,
            key_secret: keySecret
        });

        const order = await razorpay.orders.create({
            amount: parseInt(amount),
            currency: currency || 'INR',
            receipt: receipt ? receipt.toString().slice(0, 40) : `rcpt_${Date.now()}`
        });

        return res.status(200).json({
            order_id: order.id,
            amount: order.amount,
            currency: order.currency
        });

    } catch (err) {
        console.error('Create order error:', err);
        const errorMessage = err.error?.description || err.message || 'Failed to create Razorpay order';
        // Handle auth failures from Razorpay
        if (err.statusCode === 401 || errorMessage.toLowerCase().includes('auth')) {
            return res.status(401).json({ error: 'Razorpay authentication failed' });
        }
        return res.status(500).json({ error: errorMessage });
    }
}
