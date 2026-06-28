// api/subscription-status.js
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

export default async function handler(req, res) {
    // CORS must be first
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'GET')    return res.status(405).json({ error: 'Method Not Allowed' });

    try {
        const { email } = req.query;
        if (!email || !email.includes('@')) {
            return res.status(400).json({ error: 'Missing or invalid email' });
        }

        const { data: sub, error } = await supabase
            .from('subscriptions')
            .select('status')
            .eq('email', email)
            .eq('status', 'active')
            .maybeSingle();

        if (error) {
            // Handle missing table error gracefully (user hasn't run migration yet)
            if (error.code === '42P01') {
                return res.status(200).json({ isPremium: false, requiresMigration: true });
            }
            console.error('Subscription query error:', error);
            return res.status(500).json({ error: 'Database query failed' });
        }

        return res.status(200).json({ isPremium: !!sub });

    } catch (err) {
        console.error('Subscription status handler error:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
}
