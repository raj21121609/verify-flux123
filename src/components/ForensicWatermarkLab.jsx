import React, { useEffect, useState } from 'react';
import {
  embedWatermarkInVideoFile,
  extractWatermarkFromVideoFile,
} from '../utils/videoWatermarkPipeline';
import Badge from './ui/Badge';
import Button from './ui/Button';

export default function ForensicWatermarkLab({ assets = [], user, vaultUrl }) {
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [sourceFile, setSourceFile] = useState(null);
  const [embedState, setEmbedState] = useState('Idle'); // Idle | Processing video | Watermark embedded | Waiting for leaked recording | Error
  const [embedProgress, setEmbedProgress] = useState(0);
  const [issuedCopy, setIssuedCopy] = useState(null);
  const [watermarkedOutput, setWatermarkedOutput] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState('');
  const [embedError, setEmbedError] = useState('');

  const [leakedFile, setLeakedFile] = useState(null);
  const [extractState, setExtractState] = useState('Waiting for leaked recording');
  const [extractProgress, setExtractProgress] = useState(0);
  const [extractionResult, setExtractionResult] = useState(null);
  const [verificationResult, setVerificationResult] = useState(null);
  const [extractError, setExtractError] = useState('');

  useEffect(() => {
    if (!selectedAssetId && assets.length > 0) {
      setSelectedAssetId(assets[0].id);
    }
  }, [assets, selectedAssetId]);

  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  const getToken = async () => (await user?.getIdToken?.(true)) || 'dev-session-token';

  const handleEmbedWatermark = async () => {
    if (!sourceFile) {
      setEmbedError('Select an original sample video first.');
      return;
    }
    if (!selectedAssetId) {
      setEmbedError('Select one of your protected assets to bind the Copy ID.');
      return;
    }

    setEmbedError('');
    setEmbedProgress(0);
    setEmbedState('Processing video');
    setIssuedCopy(null);
    setWatermarkedOutput(null);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl('');
    }

    try {
      const idToken = await getToken();
      const issueRes = await fetch(`${vaultUrl}/api/forensics/verify-watermark`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'issue',
          assetID: selectedAssetId,
          email: user?.email,
        }),
      });
      const issueData = await issueRes.json();
      if (!issueRes.ok || !issueData.copyID) {
        throw new Error(issueData.error || 'Failed to issue server Copy ID');
      }

      setIssuedCopy(issueData);

      const output = await embedWatermarkInVideoFile(sourceFile, issueData.copyID, {
        strength: 'medium',
        onProgress: (pct) => setEmbedProgress(pct),
      });

      const url = URL.createObjectURL(output.blob);
      setDownloadUrl(url);
      setWatermarkedOutput(output);
      setEmbedState('Watermark embedded');
    } catch (err) {
      setEmbedError(err?.message || 'Failed to embed pixel watermark.');
      setEmbedState('Error');
    }
  };

  const handleExtractAndVerify = async () => {
    if (!leakedFile) {
      setExtractError('Upload a leaked or separately recorded video file first.');
      return;
    }

    setExtractError('');
    setExtractProgress(0);
    setExtractState('Extracting watermark');
    setExtractionResult(null);
    setVerificationResult(null);

    try {
      const extraction = await extractWatermarkFromVideoFile(leakedFile, {
        sampleCount: 20,
        onProgress: (pct) => setExtractProgress(pct),
      });
      setExtractionResult(extraction);

      if (extraction.status === 'not_found') {
        setExtractState('Watermark not found');
        return;
      }
      if (extraction.status === 'partial_recovery') {
        setExtractState('Watermark not found');
        return;
      }

      setExtractState('Watermark recovered');

      const idToken = await getToken();
      const verifyRes = await fetch(`${vaultUrl}/api/forensics/verify-watermark`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'verify',
          email: user?.email,
          recoveredCopyId: extraction.recoveredCopyId,
          syncMatch: extraction.syncMatch,
          crcMatch: extraction.crcMatch,
          confidence: extraction.confidence,
          framesAnalyzed: extraction.framesAnalyzed,
          fileSize: leakedFile.size,
          mimeType: leakedFile.type || 'video/mp4',
        }),
      });
      const verifyData = await verifyRes.json();
      setVerificationResult(verifyData);

      if (verifyData.verified) {
        setExtractState('Attribution verified');
      } else if (verifyData.status === 'authentication_failed') {
        setExtractState('Authentication failed');
      } else {
        setExtractState('Watermark not found');
      }
    } catch (err) {
      setExtractError(err?.message || 'Watermark extraction failed.');
      setExtractState('Watermark not found');
    }
  };

  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        borderRadius: '16px',
        border: '1px solid var(--border)',
        padding: '24px',
        marginBottom: '24px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
              Forensic Watermark Lab (Pixel-Level DSSS)
            </h3>
            <Badge variant="live" size="sm" dot>PIXEL EMBEDDING</Badge>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0, maxWidth: '760px' }}>
            Embeds a 144-bit invisible spread-spectrum fingerprint directly into video frame luminance pixels (never a visible overlay or metadata tag) and extracts/verifies it from leaked recordings.
          </p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
        {/* Left: Embed Personalized Watermark */}
        <div style={{ padding: '16px', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <strong style={{ fontSize: '14px', color: 'var(--text-primary)' }}>1. Embed Invisible Fingerprint</strong>
            <Badge variant={embedState === 'Watermark embedded' ? 'live' : 'neutral'} size="sm">{embedState}</Badge>
          </div>

          <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
            Target Protected Asset (for cryptographic Copy ID binding)
          </label>
          <select
            value={selectedAssetId}
            onChange={(e) => setSelectedAssetId(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 10px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              fontSize: '12px',
              marginBottom: '12px',
            }}
          >
            {assets.length === 0 ? (
              <option value="">No protected assets found — protect a video in Studio first</option>
            ) : (
              assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.file_name} ({a.id.slice(0, 8)}…)
                </option>
              ))
            )}
          </select>

          <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
            Original Sample Video
          </label>
          <input
            type="file"
            accept="video/*"
            onChange={(e) => setSourceFile(e.target.files?.[0] || null)}
            style={{ fontSize: '12px', marginBottom: '12px', width: '100%' }}
          />

          <Button
            variant="primary"
            size="sm"
            disabled={embedState === 'Processing video' || !sourceFile || !selectedAssetId}
            onClick={handleEmbedWatermark}
          >
            {embedState === 'Processing video' ? `Embedding Pixels… ${embedProgress}%` : 'Generate & Embed Pixel Watermark'}
          </Button>

          {embedError && (
            <div style={{ marginTop: '10px', fontSize: '12px', color: '#dc2626' }}>{embedError}</div>
          )}

          {issuedCopy && (
            <div style={{ marginTop: '12px', padding: '10px', borderRadius: '8px', background: 'var(--bg-surface)', border: '1px solid var(--border)', fontSize: '12px' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '11px' }}>ADMINISTRATIVE COPY ID (NOT RENDERED ON VIDEO)</div>
              <div style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                {issuedCopy.copyID}
              </div>
            </div>
          )}

          {watermarkedOutput && downloadUrl && (
            <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {watermarkedOutput.width}×{watermarkedOutput.height} • {(watermarkedOutput.outputSizeBytes / 1024 / 1024).toFixed(2)} MB • {watermarkedOutput.processingTimeMs} ms
              </div>
              <a
                href={downloadUrl}
                download={watermarkedOutput.fileName}
                style={{
                  display: 'inline-block',
                  textAlign: 'center',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: '#16a34a',
                  color: '#fff',
                  fontSize: '12px',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                ⬇ Download Watermarked Video
              </a>
            </div>
          )}
        </div>

        {/* Right: Extract & Verify Leaked Recording */}
        <div style={{ padding: '16px', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <strong style={{ fontSize: '14px', color: 'var(--text-primary)' }}>2. Extract &amp; Verify Leaked Recording</strong>
            <Badge
              variant={extractState === 'Attribution verified' ? 'live' : extractState === 'Authentication failed' ? 'killed' : 'neutral'}
              size="sm"
            >
              {extractState}
            </Badge>
          </div>

          <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
            Upload Leaked / Recorded Video (.mp4 / .webm)
          </label>
          <input
            type="file"
            accept="video/*"
            onChange={(e) => setLeakedFile(e.target.files?.[0] || null)}
            style={{ fontSize: '12px', marginBottom: '12px', width: '100%' }}
          />

          <Button
            variant="secondary"
            size="sm"
            disabled={extractState === 'Extracting watermark' || !leakedFile}
            onClick={handleExtractAndVerify}
          >
            {extractState === 'Extracting watermark' ? `Extracting Frames… ${extractProgress}%` : 'Extract & Verify Fingerprint'}
          </Button>

          {extractError && (
            <div style={{ marginTop: '10px', fontSize: '12px', color: '#dc2626' }}>{extractError}</div>
          )}

          {extractionResult && (
            <div style={{ marginTop: '12px', padding: '10px', borderRadius: '8px', background: 'var(--bg-surface)', border: '1px solid var(--border)', fontSize: '12px', display: 'grid', gap: '4px' }}>
              <div><strong>Pixel Extraction:</strong> {extractionResult.status}</div>
              <div><strong>Frames Analyzed:</strong> {extractionResult.framesAnalyzed} ({extractionResult.bestHypothesis || 'clean'})</div>
              <div><strong>Confidence:</strong> {extractionResult.confidence} • <strong>CRC-16:</strong> {extractionResult.crcMatch ? 'Valid' : 'Failed'}</div>
              <div><strong>Recovered Copy ID:</strong> <span style={{ fontFamily: 'monospace' }}>{extractionResult.recoveredCopyId || 'None'}</span></div>
              {verificationResult && (
                <div style={{ marginTop: '6px', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
                  <strong>Server Attribution:</strong>{' '}
                  {verificationResult.verified
                    ? `Verified (${verificationResult.attribution.fileName} • ${verificationResult.attribution.source})`
                    : verificationResult.status}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
