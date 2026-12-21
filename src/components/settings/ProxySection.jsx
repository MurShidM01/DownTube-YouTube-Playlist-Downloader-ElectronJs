import React, { useState } from 'react';
import { LuWifi, LuRefreshCw } from 'react-icons/lu';
import Toggle from '../Toggle.jsx';
import { downTube } from '../../services/downTube.js';

const SCHEMES = [
  { value: 'http', label: 'HTTP' },
  { value: 'https', label: 'HTTPS' },
  { value: 'socks5', label: 'SOCKS5' }
];

const emptyProxy = {
  enabled: false,
  scheme: 'http',
  host: '',
  port: '',
  auth: false,
  username: '',
  password: ''
};

/** Local draft helper — pulls proxy out of the settings draft safely. */
function getProxy(local) {
  const p = local?.proxy;
  return (p && typeof p === 'object') ? { ...emptyProxy, ...p } : { ...emptyProxy };
}

function setProxy(local, setLocal, patch) {
  setLocal({ ...local, proxy: { ...getProxy(local), ...patch } });
}

export default function ProxySection({ local, setLocal, notify }) {
  const [testing, setTesting] = useState(false);
  const proxy = getProxy(local);

  const portValid = () => {
    const n = Number(proxy.port);
    return Number.isInteger(n) && n >= 1 && n <= 65535;
  };
  const canTest = !testing && proxy.enabled && !!proxy.host.trim() && portValid();

  const handleTest = async () => {
    setTesting(true);
    try {
      const result = await downTube.testProxy(proxy);
      if (result?.ok) {
        notify(`Proxy OK — ${result.latencyMs ?? ''}ms`.trim());
      } else {
        notify(`Proxy test failed: ${result?.message || 'unreachable'}`);
      }
    } catch (e) {
      notify(`Proxy test failed: ${e?.message || 'error'}`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="dt-card p-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="dt-label">Network</p>
          <h3 className="text-lg font-semibold">Proxy</h3>
          <p className="text-sm dt-muted">Route downloads and app requests through a proxy.</p>
        </div>
        <div className="flex items-center gap-2">
          {/* Test proxy — only visible when proxy is configured */}
          <button
            onClick={handleTest}
            disabled={!canTest}
            title={canTest ? 'Test proxy connection' : 'Enter proxy host and port first'}
            className="w-8 h-8 rounded-xl flex items-center justify-center transition disabled:opacity-30 disabled:cursor-not-allowed enabled:hover:bg-[var(--bg-strong)]"
          >
            {testing ? (
              <span className="inline-block w-3.5 h-3.5 border-2 border-[var(--text)]/40 border-t-[var(--text)] rounded-full animate-spin" />
            ) : (
              <LuWifi size={14} />
            )}
          </button>
          {/* Reconnect — always visible, re-runs internet check */}
          <button
            onClick={() => downTube.retryConnection()}
            title="Re-run internet check with current proxy"
            className="w-8 h-8 rounded-xl flex items-center justify-center transition hover:bg-[var(--bg-strong)]"
          >
            <LuRefreshCw size={14} />
          </button>
          <Toggle
            label="Enable proxy"
            hint=""
            checked={!!proxy.enabled}
            onChange={(val) => setProxy(local, setLocal, { enabled: val })}
          />
        </div>
      </div>

      {proxy.enabled ? (
        <div className="mt-6 grid md:grid-cols-2 gap-4">
          <div className="dt-card-soft p-4 md:col-span-2">
            <label className="dt-label">Proxy type</label>
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-2xl p-2" style={{ background: 'var(--surface-soft)', border: '1px solid var(--border)' }}>
              {SCHEMES.map((s) => (
                <button
                  key={s.value}
                  onClick={() => setProxy(local, setLocal, { scheme: s.value })}
                  className={`dt-segment-btn ${proxy.scheme === s.value ? 'active' : ''}`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="dt-card-soft p-4">
            <label className="dt-label">Host</label>
            <input
              value={proxy.host || ''}
              onChange={(e) => setProxy(local, setLocal, { host: e.target.value })}
              placeholder="proxy.example.com"
              className="dt-input mt-2"
              spellCheck={false}
            />
          </div>

          <div className="dt-card-soft p-4">
            <label className="dt-label">Port</label>
            <input
              value={proxy.port || ''}
              onChange={(e) => setProxy(local, setLocal, { port: e.target.value.replace(/[^0-9]/g, '') })}
              placeholder="8080"
              inputMode="numeric"
              className="dt-input mt-2"
              spellCheck={false}
            />
            {proxy.port && !portValid() ? (
              <p className="mt-2 text-xs dt-muted">Port must be between 1 and 65535.</p>
            ) : null}
          </div>

          <div className="dt-card-soft p-4 md:col-span-2 space-y-4">
            <Toggle
              label="Use authentication"
              hint="Send credentials to the proxy."
              checked={!!proxy.auth}
              onChange={(val) => setProxy(local, setLocal, { auth: val })}
            />
            {proxy.auth ? (
              <div className="grid md:grid-cols-2 gap-3">
                <input
                  value={proxy.username || ''}
                  onChange={(e) => setProxy(local, setLocal, { username: e.target.value })}
                  placeholder="Username"
                  className="dt-input"
                  spellCheck={false}
                />
                <input
                  type="password"
                  value={proxy.password || ''}
                  onChange={(e) => setProxy(local, setLocal, { password: e.target.value })}
                  placeholder="Password"
                  className="dt-input"
                  spellCheck={false}
                />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
