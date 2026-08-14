// src/pages/PricingPage.jsx
import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const VAULT_URL = (() => {
  if (import.meta.env.VITE_VAULT_URL) return import.meta.env.VITE_VAULT_URL;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' ? 'http://localhost:3001' : window.location.origin;
})();

export default function PricingPage() {
  const { user } = useAuth();
  const [isPremium, setPremium] = useState(false);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [razorpayReady, setRazorpayReady] = useState(!!window.Razorpay);

  // Dynamically load Razorpay checkout SDK (not loaded globally to avoid COEP conflicts)
  useEffect(() => {
    if (window.Razorpay) {
      setRazorpayReady(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => setRazorpayReady(true);
    script.onerror = () => setError('Failed to load Razorpay checkout. Please refresh the page.');
    document.head.appendChild(script);
    return () => {
      // Cleanup on unmount if still loading
      if (!window.Razorpay) {
        document.head.removeChild(script);
      }
    };
  }, []);

  useEffect(() => {
    async function checkStatus() {
      if (!user?.email) return;
      try {
        const res = await fetch(`${VAULT_URL}/api/subscription-status?email=${encodeURIComponent(user.email)}`);
        if (res.ok) {
          const data = await res.json();
          setPremium(!!data.isPremium);
        }
      } catch (err) {
        console.error('Failed to fetch subscription status:', err);
      } finally {
        setChecking(false);
      }
    }
    checkStatus();
  }, [user?.email]);

  const handleCheckout = async () => {
    if (!razorpayReady || !window.Razorpay) {
      setError('Razorpay checkout is still loading. Please wait a moment and try again.');
      return;
    }
    setLoading(true);
    setError('');
    setSuccess(false);

    try {
      const orderRes = await fetch(`${VAULT_URL}/api/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 160000, // $20 USD equivalent (approx. 1600 INR) in paise
          currency: 'INR',
          receipt: `rcpt_${Date.now()}`
        })
      });

      if (!orderRes.ok) {
        const errBody = await orderRes.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to initialize order with server');
      }

      const { order_id, amount, currency } = await orderRes.json();
      const keyId = import.meta.env.VITE_RAZORPAY_KEY_ID;

      if (!keyId) {
        throw new Error('Frontend Razorpay Key ID not configured. Ensure VITE_RAZORPAY_KEY_ID is set.');
      }

      const options = {
        key: keyId,
        amount: amount,
        currency: currency,
        name: 'Verify Flux',
        description: 'Pro Creator Unlimited Plan',
        order_id: order_id,
        handler: async (response) => {
          setLoading(true);
          try {
            const verifyRes = await fetch(`${VAULT_URL}/api/verify-payment`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                email: user.email
              })
            });

            if (!verifyRes.ok) {
              const verifyErr = await verifyRes.json().catch(() => ({}));
              throw new Error(verifyErr.error || 'Signature verification failed');
            }

            setPremium(true);
            setSuccess(true);
          } catch (verifyErr) {
            console.error('Verification failed:', verifyErr);
            setError(`Verification error: ${verifyErr.message || 'Could not verify payment'}`);
          } finally {
            setLoading(false);
          }
        },
        prefill: {
          email: user?.email || '',
        },
        theme: {
          color: '#0062ff'
        },
        modal: {
          ondismiss: () => {
            setLoading(false);
            setError('Payment checkout cancelled.');
          }
        }
      };

      const rzp = new window.Razorpay(options);

      rzp.on('payment.failed', function (response) {
        console.error('Razorpay payment failed:', response.error);
        setError(`Payment failed: ${response.error.description}`);
        setLoading(false);
      });

      rzp.open();

    } catch (err) {
      console.error('Checkout creation error:', err);
      setError(err.message || 'Checkout failed to launch');
      setLoading(false);
    }
  };

  if (checking) {
    return (
      <div className="ev-pricing-root" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{
          width: '32px', height: '32px',
          border: '2px solid var(--border)',
          borderTop: '2px solid var(--accent)',
          borderRadius: '50%', animation: 'spin 1s linear infinite'
        }} />
      </div>
    );
  }

  return (
    <div className="ev-pricing-root">
      <div className="glow-backdrop" />
      
      {/* Header */}
      <div className="ev-pricing-header">
        <span className="ev-pricing-breadcrumb">PLANS & UPGRADES</span>
        <h1 className="ev-pricing-title">Simple, Transparent Pricing</h1>
        <p className="ev-pricing-subtitle">
          Protect your high-value video assets with unbreakable encryption. Protect one for free, upgrade when you need unlimited coverage.
        </p>
      </div>

      {/* Messages */}
      {error && <div className="ev-pricing-alert error">⚠️ {error}</div>}
      {success && <div className="ev-pricing-alert success">🎉 Subscription upgraded successfully! You now have unlimited video conversions.</div>}

      {/* Plan Cards */}
      <div className="ev-pricing-grid">
        {/* Free Plan */}
        <div className={`ev-plan-card ${!isPremium ? 'active-plan' : ''}`}>
          <div className="ev-plan-header">
            <h3 className="ev-plan-name">Starter (Free)</h3>
            <div className="ev-plan-price">
              <span className="ev-currency">₹</span>0
              <span className="ev-period">/ lifetime</span>
            </div>
            <p className="ev-plan-desc">Great for trying out Verify-Flux features on a single video.</p>
          </div>
          
          <ul className="ev-plan-features">
            <li>✓ Protect exactly <strong>1 video</strong></li>
            <li>✓ Domain restrictions whitelist</li>
            <li>✓ Heartbeat playhead tracking</li>
            <li>✓ Secure local decryption browser-side</li>
          </ul>

          <div className="ev-plan-footer">
            {!isPremium ? (
              <span className="ev-plan-badge">Current Subscription</span>
            ) : (
              <button disabled className="ev-plan-btn disabled">Free Plan</button>
            )}
          </div>
        </div>

        {/* Pro Creator Plan */}
        <div className={`ev-plan-card popular ${isPremium ? 'active-plan' : ''}`}>
          <div className="ev-plan-popular-tag">RECOMMENDED</div>
          <div className="ev-plan-header">
            <h3 className="ev-plan-name">Pro Creator</h3>
            <div className="ev-plan-price">
              <span className="ev-currency">$</span>20
              <span className="ev-period">/ month</span>
            </div>
            <p className="ev-plan-desc" style={{ fontSize: '0.75rem', marginTop: '-8px', marginBottom: '8px', color: 'var(--text-muted)' }}>
              (charged in INR at approx. ₹1,600 / month)
            </p>
            <p className="ev-plan-desc">For professional creators, studios, and agencies needing regular protection.</p>
          </div>

          <ul className="ev-plan-features">
            <li className="highlight">✓ <strong>Unlimited video conversions</strong></li>
            <li>✓ Advanced domain whitelisting & instant blocking</li>
            <li>✓ Real-time Live geotracking visual map</li>
            <li>✓ Geolocation IP tracking cache</li>
            <li>✓ Full playhead heartbeat tracking & session controls</li>
            <li>✓ Web LLM decryptors compatibility</li>
          </ul>

          <div className="ev-plan-footer">
            {isPremium ? (
              <span className="ev-plan-badge success">Active Subscription</span>
            ) : (
              <button 
                onClick={handleCheckout} 
                disabled={loading} 
                className="ev-plan-btn premium"
              >
                {loading ? 'Processing…' : 'Upgrade to Pro Creator'}
              </button>
            )}
          </div>
        </div>
      </div>

      <style>{`
        .ev-pricing-root {
          padding: 40px 24px 80px;
          max-width: 1000px;
          margin: 0 auto;
          color: var(--text-primary);
          position: relative;
        }

        .ev-pricing-header {
          text-align: center;
          margin-bottom: 50px;
          position: relative;
          z-index: 1;
        }

        .ev-pricing-breadcrumb {
          font-family: var(--font-mono);
          font-size: 0.75rem;
          color: var(--accent);
          text-transform: uppercase;
          letter-spacing: 1.5px;
          display: block;
          margin-bottom: 8px;
        }

        .ev-pricing-title {
          font-family: var(--font-display);
          font-size: clamp(2rem, 5vw, 3rem);
          font-weight: 800;
          letter-spacing: -1px;
          margin: 0;
        }

        .ev-pricing-subtitle {
          font-size: 1rem;
          color: var(--text-secondary);
          max-width: 600px;
          margin: 12px auto 0;
          line-height: 1.6;
        }

        /* Alerts */
        .ev-pricing-alert {
          max-width: 800px;
          margin: 0 auto 30px;
          padding: 16px 20px;
          border-radius: 12px;
          font-size: 0.9rem;
          line-height: 1.5;
          text-align: left;
        }
        .ev-pricing-alert.error {
          background: rgba(239, 68, 68, 0.08);
          border: 1px solid rgba(239, 68, 68, 0.25);
          color: #ef4444;
        }
        .ev-pricing-alert.success {
          background: rgba(16, 185, 129, 0.08);
          border: 1px solid rgba(16, 185, 129, 0.25);
          color: #10b981;
        }

        /* Grid */
        .ev-pricing-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
          gap: 32px;
          position: relative;
          z-index: 1;
          max-width: 800px;
          margin: 0 auto;
        }

        .ev-plan-card {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 24px;
          padding: 36px;
          display: flex;
          flex-direction: column;
          position: relative;
          transition: var(--transition);
        }

        .ev-plan-card:hover {
          transform: translateY(-4px);
          box-shadow: var(--shadow-md);
        }

        .ev-plan-card.popular {
          border-color: var(--accent);
          background: var(--bg-secondary);
          box-shadow: var(--shadow-sm);
        }
        
        .ev-plan-card.popular::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: 24px;
          padding: 1px;
          background: linear-gradient(to bottom, var(--accent), transparent);
          -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          -webkit-mask-composite: xor;
          mask-composite: exclude;
          pointer-events: none;
        }

        .ev-plan-card.active-plan {
          border-color: #10b981;
        }

        .ev-plan-popular-tag {
          position: absolute;
          top: -12px;
          left: 50%;
          transform: translateX(-50%);
          background: var(--accent);
          color: white;
          font-family: var(--font-mono);
          font-size: 0.65rem;
          font-weight: 800;
          padding: 4px 14px;
          border-radius: 20px;
          letter-spacing: 1px;
        }

        .ev-plan-header {
          margin-bottom: 28px;
          text-align: left;
        }

        .ev-plan-name {
          font-family: var(--font-sans);
          font-size: 1.25rem;
          font-weight: 800;
          margin-bottom: 12px;
        }

        .ev-plan-price {
          font-size: 3rem;
          font-weight: 800;
          font-family: var(--font-sans);
          line-height: 1;
          display: flex;
          align-items: baseline;
          margin-bottom: 12px;
        }

        .ev-currency {
          font-size: 1.75rem;
          font-weight: 600;
          margin-right: 4px;
        }

        .ev-period {
          font-size: 0.9rem;
          color: var(--text-muted);
          font-weight: 500;
          margin-left: 6px;
        }

        .ev-plan-desc {
          font-size: 0.85rem;
          color: var(--text-secondary);
          line-height: 1.5;
        }

        .ev-plan-features {
          list-style: none;
          padding: 0;
          margin: 0 0 36px;
          display: flex;
          flex-direction: column;
          gap: 14px;
          text-align: left;
          flex-grow: 1;
        }

        .ev-plan-features li {
          font-size: 0.9rem;
          color: var(--text-secondary);
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .ev-plan-features li.highlight {
          color: var(--text-primary);
          font-weight: 600;
        }

        .ev-plan-footer {
          margin-top: auto;
        }

        .ev-plan-btn {
          width: 100%;
          padding: 14px 24px;
          border-radius: 30px;
          font-family: var(--font-sans);
          font-weight: 700;
          font-size: 0.9rem;
          cursor: pointer;
          transition: var(--transition);
          border: 1px solid var(--border);
          background: var(--bg-surface);
          color: var(--text-secondary);
        }

        .ev-plan-btn:hover:not(:disabled) {
          border-color: var(--text-primary);
          color: var(--text-primary);
        }

        .ev-plan-btn.premium {
          background: var(--accent);
          border: none;
          color: white;
          box-shadow: 0 4px 14px var(--accent-soft);
        }

        .ev-plan-btn.premium:hover:not(:disabled) {
          background: var(--accent-hover);
        }

        .ev-plan-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .ev-plan-badge {
          display: inline-block;
          width: 100%;
          padding: 12px;
          border-radius: 30px;
          font-size: 0.85rem;
          font-weight: 700;
          text-align: center;
          background: var(--bg-surface);
          border: 1px solid var(--border);
          color: var(--text-secondary);
        }

        .ev-plan-badge.success {
          background: rgba(16, 185, 129, 0.06);
          border-color: rgba(16, 185, 129, 0.2);
          color: #10b981;
        }
      `}</style>
    </div>
  );
}
