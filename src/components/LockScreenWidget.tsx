import React, { useState, useEffect } from 'react';
import { Tablet, Copy, Check, ShieldAlert, Zap, AppWindow, ArrowRight, Sun, Calendar } from 'lucide-react';

interface LockScreenWidgetProps {
  onWidgetTrigger: () => void;
}

export default function LockScreenWidget({ onWidgetTrigger }: LockScreenWidgetProps) {
  const [copied, setCopied] = useState(false);
  const [phoneTime, setPhoneTime] = useState('');
  const [phoneDate, setPhoneDate] = useState('');
  const [widgetLocked, setWidgetLocked] = useState(true);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setPhoneTime(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }));
      setPhoneDate(now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }));
    };
    updateTime();
    const interval = setInterval(updateTime, 60000);
    return () => clearInterval(interval);
  }, []);

  const triggerUrl = `${window.location.origin}${window.location.pathname}?trigger=sos`;

  const copyToClipboard = () => {
    navigator.clipboard.writeText(triggerUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Real-World Configuration Guide */}
      <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-5">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-2 mb-2 font-display">
          <Zap className="w-4 h-4 text-amber-400 animate-pulse" />
          Real Device 1-Tap Widget Setup
        </h3>
        <p className="text-xs text-slate-400 mb-4 leading-relaxed">
          Because web apps have security limitations, you can configure a direct lock-screen widget using native bookmarks. Follow these simple steps:
        </p>

        <div className="space-y-3">
          <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-900 flex gap-3 items-start">
            <span className="w-5 h-5 rounded-full bg-amber-500/10 text-amber-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
              1
            </span>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-200">Copy the Action Link</p>
              <p className="text-[10px] text-slate-400 leading-normal">
                Copy your customized rapid action URL below. This query link bypasses normal splash screens to trigger an immediate SOS broadcast.
              </p>
              
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="text"
                  readOnly
                  value={triggerUrl}
                  className="flex-1 text-[10px] font-mono px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-slate-300 outline-none select-all"
                />
                <button
                  onClick={copyToClipboard}
                  className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 transition"
                  title="Copy link"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-900 flex gap-3 items-start">
            <span className="w-5 h-5 rounded-full bg-amber-500/10 text-amber-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
              2
            </span>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-200">Set Up Native Widget / Bookmark</p>
              <div className="text-[10px] text-slate-400 leading-normal space-y-1.5 mt-1">
                <p>
                  <strong> Apple iOS Setup:</strong> Open the built-in <strong className="text-slate-300">"Shortcuts"</strong> app, create a new Shortcut, add an action <strong className="text-slate-300">"Open URLs"</strong>, paste the link above, and save. Go to your Lock Screen, long-press, choose Customize, and add the Shortcuts widget pointing directly to your rapid SOS shortcut!
                </p>
                <p>
                  <strong>🤖 Android Setup:</strong> Open this app in Chrome, tap the three dots icon, choose <strong className="text-slate-300">"Add to Home Screen"</strong>. Next, use Chrome's widget library to drag the web shortcut directly to your locked dashboard, or configure your power-button gesture to launch this specific URL!
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* LOCK SCREEN WIDGET SIMULATOR */}
      <div className="bg-slate-900/20 border border-slate-900 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-2 font-display">
              <Tablet className="w-4 h-4 text-emerald-400" />
              Interactive Lock-Screen Simulator
            </h3>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Test how the rapid action widget behaves directly from your lock screen.
            </p>
          </div>
          <button
            onClick={() => setWidgetLocked(!widgetLocked)}
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition ${
              widgetLocked 
                ? 'bg-red-500/10 text-red-400 border border-red-500/20' 
                : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
            }`}
          >
            {widgetLocked ? 'SIMULATOR: LOCKED' : 'SIMULATOR: UNLOCKED'}
          </button>
        </div>

        {widgetLocked ? (
          /* Phone Lock Screen representation */
          <div className="w-full max-w-[280px] mx-auto bg-zinc-950 aspect-[9/16] rounded-[36px] border-[8px] border-zinc-800 shadow-2xl overflow-hidden relative flex flex-col justify-between p-5 select-none animate-fadeIn">
            {/* Camera / Speaker Notch */}
            <div className="absolute top-2 left-1/2 -translate-x-1/2 w-20 h-4 bg-zinc-800 rounded-full z-20" />

            {/* Time / Date */}
            <div className="text-center mt-6 z-10">
              <div className="text-[10px] font-medium text-slate-400 uppercase tracking-widest flex items-center justify-center gap-1">
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                <span>24°C Sunny</span>
              </div>
              <div className="text-3xl font-extrabold tracking-tight font-display text-zinc-100 mt-1">
                {phoneTime}
              </div>
              <div className="text-[10px] font-medium text-slate-400 mt-0.5">
                {phoneDate}
              </div>
            </div>

            {/* Dynamic lock screen widgets */}
            <div className="my-auto z-10 px-2 space-y-3">
              {/* iOS style square widgets block */}
              <div className="grid grid-cols-2 gap-2 justify-center max-w-[180px] mx-auto">
                {/* Weather widget */}
                <div className="aspect-square bg-white/5 border border-white/10 rounded-xl p-2 flex flex-col justify-between">
                  <span className="text-[8px] text-slate-500 font-bold tracking-wider">BATTERY</span>
                  <div className="text-xs font-bold text-zinc-300">88%</div>
                  <div className="w-full bg-white/10 h-1 rounded-full overflow-hidden">
                    <div className="bg-emerald-500 h-full w-[88%]" />
                  </div>
                </div>

                {/* THE SOS RAPID ACTIVATION WIDGET */}
                <button
                  onClick={() => {
                    setWidgetLocked(false);
                    onWidgetTrigger();
                  }}
                  className="aspect-square bg-red-500/20 border border-red-500/40 hover:bg-red-500/35 rounded-xl p-2 flex flex-col justify-between items-center text-center transition cursor-pointer pulse-ripple relative"
                >
                  <ShieldAlert className="w-5 h-5 text-red-500 fill-red-500/30 animate-pulse mt-1" />
                  <span className="text-[8px] font-bold text-red-400 tracking-wider uppercase font-display">
                    RAPID SOS
                  </span>
                </button>
              </div>

              {/* Toast info prompt */}
              <div className="text-center text-[8px] text-slate-500 leading-normal pt-2">
                Tap the red <strong className="text-red-400">RAPID SOS</strong> lock widget to simulate instant emergency activation.
              </div>
            </div>

            {/* Bottom swipe bar */}
            <div className="flex flex-col items-center justify-end mb-2 z-10">
              <div className="w-16 h-1 bg-white/20 rounded-full mb-1 animate-pulse" />
              <span className="text-[8px] font-bold text-zinc-500 uppercase tracking-widest">
                Swipe up to unlock
              </span>
            </div>

            {/* Ambient Background Graphic */}
            <div className="absolute inset-0 bg-gradient-to-b from-purple-950/20 via-slate-950 to-indigo-950/20 pointer-events-none z-0" />
          </div>
        ) : (
          /* Success prompt after simulated click */
          <div className="py-12 text-center bg-slate-950/40 rounded-2xl border border-slate-900 p-6 max-w-sm mx-auto animate-pulse">
            <ShieldAlert className="w-12 h-12 text-red-500 mx-auto mb-3" />
            <h4 className="text-sm font-bold text-slate-200">SOS Triggered Successfully</h4>
            <p className="text-xs text-slate-400 mt-1">
              The lock screen simulator successfully bypassed standard navigation and initialized the immediate emergency alert.
            </p>
            <button
              onClick={() => setWidgetLocked(true)}
              className="mt-4 px-4 py-1.5 bg-slate-900 hover:bg-slate-850 rounded-xl text-xs text-slate-300 transition"
            >
              Reset Simulator
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
