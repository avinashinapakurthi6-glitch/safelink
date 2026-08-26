import React, { useState, useEffect, useRef } from 'react';
import { AppSettings } from '../types';
import { 
  Sliders, Mic, Activity, Volume2, Shield, Eye, EyeOff, 
  Smartphone, Check, RefreshCw, AlertTriangle, Play, Square,
  Sparkles, CheckCircle2, XCircle, HelpCircle, Radio, Gauge, Zap
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface SettingsConfigProps {
  settings: AppSettings;
  onUpdateSettings: (updated: AppSettings) => void;
  onTriggerSOS?: (reason: string) => void;
}

const WAKE_WORD_PRESETS = [
  'help help',
  'safelink emergency',
  'emergency 911',
  'mayday mayday',
  'code red alert',
  'i need help now'
];

const LANGUAGE_OPTIONS = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'en-AU', label: 'English (Australia)' },
  { code: 'es-ES', label: 'Spanish (Español)' },
  { code: 'fr-FR', label: 'French (Français)' },
  { code: 'de-DE', label: 'German (Deutsch)' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी)' }
];

export default function SettingsConfig({
  settings,
  onUpdateSettings,
  onTriggerSOS
}: SettingsConfigProps) {
  // Voice Calibration & Testing States
  const [isVoiceTesting, setIsVoiceTesting] = useState(false);
  const [isRecordingCustomWakeWord, setIsRecordingCustomWakeWord] = useState(false);
  const [voiceTestTranscript, setVoiceTestTranscript] = useState('');
  const [voiceMatchSuccess, setVoiceMatchSuccess] = useState(false);
  const [speechApiSupported, setSpeechApiSupported] = useState(true);
  const [micVolume, setMicVolume] = useState(0);
  const [voiceError, setVoiceError] = useState('');
  
  const testRecognitionRef = useRef<any>(null);
  const testMicStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Shake Calibration & Real-Time Accelerometer States
  const [isShakeTesting, setIsShakeTesting] = useState(false);
  const [currentLiveAccel, setCurrentLiveAccel] = useState(0);
  const [peakLiveAccel, setPeakLiveAccel] = useState(0);
  const [liveShakeCount, setLiveShakeCount] = useState(0);
  const [shakeTestSuccess, setShakeTestSuccess] = useState(false);
  const [motionSupported, setMotionSupported] = useState(true);
  const lastShakeTimeRef = useRef(0);
  const shakeDecayTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Save confirmation notification toast
  const [showSavedToast, setShowSavedToast] = useState(false);

  const notifySave = () => {
    setShowSavedToast(true);
    setTimeout(() => setShowSavedToast(false), 2000);
  };

  // Check Web Speech API support
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechApiSupported(false);
    }
  }, []);

  // Voice Test Sandbox: Speech Recognition Runner
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    if (isVoiceTesting || isRecordingCustomWakeWord) {
      setVoiceError('');
      try {
        const rec = new SpeechRecognition();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = settings.wakeWordLanguage || 'en-US';

        rec.onresult = (event: any) => {
          const currentTranscript = Array.from(event.results)
            .map((result: any) => result[0].transcript)
            .join(' ')
            .trim()
            .toLowerCase();

          setVoiceTestTranscript(currentTranscript);

          if (isRecordingCustomWakeWord) {
            // Pick up spoken words and auto-set as wake word
            const lastResult = event.results[event.results.length - 1];
            if (lastResult && lastResult.isFinal) {
              const spokenPhrase = lastResult[0].transcript.trim().toLowerCase();
              if (spokenPhrase) {
                onUpdateSettings({ ...settings, triggerPhrase: spokenPhrase });
                setIsRecordingCustomWakeWord(false);
                notifySave();
              }
            }
          } else {
            // Testing current wake-word
            const targetPhrase = settings.triggerPhrase.trim().toLowerCase();
            const isMatch = settings.voiceSensitivity === 'strict'
              ? currentTranscript.endsWith(targetPhrase) || currentTranscript === targetPhrase
              : currentTranscript.includes(targetPhrase);

            if (isMatch && targetPhrase.length > 0) {
              setVoiceMatchSuccess(true);
              if ('vibrate' in navigator) {
                try { navigator.vibrate([80, 40, 80]); } catch (e) {}
              }
              setTimeout(() => setVoiceMatchSuccess(false), 2500);
            }
          }
        };

        rec.onerror = (e: any) => {
          if (e.error !== 'no-speech') {
            setVoiceError(`Speech service notice: ${e.error}`);
          }
        };

        rec.onend = () => {
          if (isVoiceTesting || isRecordingCustomWakeWord) {
            try { rec.start(); } catch (e) {}
          }
        };

        rec.start();
        testRecognitionRef.current = rec;
        startMicVisualizer();
      } catch (err: any) {
        setVoiceError('Failed to initialize microphone listener: ' + err.message);
      }
    } else {
      if (testRecognitionRef.current) {
        testRecognitionRef.current.stop();
        testRecognitionRef.current = null;
      }
      stopMicVisualizer();
    }

    return () => {
      if (testRecognitionRef.current) {
        testRecognitionRef.current.stop();
      }
      stopMicVisualizer();
    };
  }, [isVoiceTesting, isRecordingCustomWakeWord, settings.triggerPhrase, settings.wakeWordLanguage, settings.voiceSensitivity]);

  // Audio Amplitude Meter
  const startMicVisualizer = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      testMicStreamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioContextRef.current = ctx;
      const analyser = ctx.createAnalyser();
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      analyser.fftSize = 256;
      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const updateMeter = () => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const avg = sum / bufferLength;
        setMicVolume(Math.min(100, Math.round((avg / 128) * 100)));
        animFrameRef.current = requestAnimationFrame(updateMeter);
      };
      updateMeter();
    } catch (e) {
      console.warn('Mic visualizer unavailable:', e);
    }
  };

  const stopMicVisualizer = () => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (testMicStreamRef.current) {
      testMicStreamRef.current.getTracks().forEach(t => t.stop());
      testMicStreamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    setMicVolume(0);
  };

  // Accelerometer Live Sandbox for Shake-to-SOS
  useEffect(() => {
    if (typeof window === 'undefined' || !window.DeviceMotionEvent) {
      setMotionSupported(false);
      return;
    }

    const handleMotion = (event: DeviceMotionEvent) => {
      const accel = event.accelerationIncludingGravity || event.acceleration;
      if (!accel || accel.x === null || accel.y === null || accel.z === null) return;

      const magnitude = Math.sqrt(
        (accel.x || 0) ** 2 + (accel.y || 0) ** 2 + (accel.z || 0) ** 2
      );

      const normalized = Math.round(magnitude * 10) / 10;
      setCurrentLiveAccel(normalized);

      if (normalized > peakLiveAccel) {
        setPeakLiveAccel(normalized);
      }

      // Check against configured sensitivity threshold
      if (normalized >= settings.shakeSensitivity) {
        const now = Date.now();
        if (now - lastShakeTimeRef.current > 280) { // debounce individual peak
          lastShakeTimeRef.current = now;
          setLiveShakeCount(prev => {
            const nextCount = prev + 1;
            const required = settings.shakeCountRequired || 3;
            if (nextCount >= required) {
              setShakeTestSuccess(true);
              if ('vibrate' in navigator) {
                try { navigator.vibrate([100, 50, 100, 50, 150]); } catch (e) {}
              }
              setTimeout(() => setShakeTestSuccess(false), 2500);
              return 0;
            }
            return nextCount;
          });
        }
      }
    };

    if (isShakeTesting) {
      window.addEventListener('devicemotion', handleMotion);
      // Auto-decay shake count if idle for 2.5 seconds
      shakeDecayTimerRef.current = setInterval(() => {
        setLiveShakeCount(prev => (prev > 0 ? prev - 1 : 0));
      }, 2500);
    }

    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      if (shakeDecayTimerRef.current) {
        clearInterval(shakeDecayTimerRef.current);
      }
    };
  }, [isShakeTesting, settings.shakeSensitivity, settings.shakeCountRequired, peakLiveAccel]);

  const getSensitivityLabel = (val: number) => {
    if (val <= 16) return { label: 'Sensitive / Light Shake', color: 'text-amber-400', desc: 'Triggers with light wrist flicks. Recommended for limited mobility.' };
    if (val <= 30) return { label: 'Balanced / Firm Shake', color: 'text-emerald-400', desc: 'Standard calibration. Eliminates false triggers while walking or jogging.' };
    return { label: 'Stiff / High-Force Shake', color: 'text-red-400', desc: 'Requires vigorous shaking. Ideal for high-impact sports and vehicle transit.' };
  };

  const sensInfo = getSensitivityLabel(settings.shakeSensitivity);

  return (
    <div className="space-y-6">
      {/* HEADER WITH REALTIME STATUS */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-900/60 border border-slate-800 p-5 rounded-3xl">
        <div>
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-red-400" />
            <h2 className="text-lg font-bold text-slate-100 font-display">
              Trigger & Hardware Calibration
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Configure hands-free Web Speech wake-words, calibrate accelerometer force thresholds, and customize anti-accidental safety safeguards.
          </p>
        </div>

        {/* Quick Reset & Saved Indicators */}
        <div className="flex items-center gap-2">
          {showSavedToast && (
            <motion.span 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-3 py-1.5 rounded-xl flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              Settings Saved
            </motion.span>
          )}

          <button
            onClick={() => {
              onUpdateSettings({
                ...settings,
                triggerPhrase: 'help help',
                shakeSensitivity: 25,
                shakeCountRequired: 3,
                voiceSensitivity: 'flexible',
                wakeWordLanguage: 'en-US',
                useSirensOnSOS: false,
                useBeepOnTriggers: true,
                autoRecordDurationSec: 30
              });
              notifySave();
            }}
            className="px-3 py-1.5 bg-slate-950 hover:bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
            title="Reset to recommended safety defaults"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
        </div>
      </div>

      {/* 1. VOICE TRIGGER & WAKE-WORD CONFIGURATION (WEB SPEECH API) */}
      <div className="bg-slate-900/40 border border-slate-800 rounded-3xl p-5 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Mic className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100 uppercase tracking-wider font-display">
                Voice Wake-Word Trigger (Web Speech API)
              </h3>
              <p className="text-xs text-slate-400">
                Initiate immediate silent or siren SOS hands-free by speaking your customized keyphrase.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded-full border ${
              speechApiSupported 
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' 
                : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
            }`}>
              {speechApiSupported ? '● Speech API Ready' : '⚠ Limited Browser Support'}
            </span>
          </div>
        </div>

        {/* WAKE-WORD SPECIFICATION & AUDIO RECORDING */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Left: Input and Record button */}
          <div className="md:col-span-7 space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  Active Wake-Word Phrase
                </label>
                <span className="text-[10px] text-slate-500">Case-insensitive</span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={settings.triggerPhrase}
                  onChange={(e) => {
                    onUpdateSettings({ ...settings, triggerPhrase: e.target.value });
                    notifySave();
                  }}
                  placeholder='e.g., help help, safelink emergency'
                  className="flex-1 text-sm px-3.5 py-2.5 bg-slate-950 border border-slate-800 focus:border-emerald-500/60 rounded-xl text-slate-100 font-medium outline-none transition"
                />

                {/* Direct Audio Speech-to-Text Record Wake-Word */}
                <button
                  onClick={() => {
                    if (isRecordingCustomWakeWord) {
                      setIsRecordingCustomWakeWord(false);
                    } else {
                      setIsVoiceTesting(false);
                      setIsRecordingCustomWakeWord(true);
                    }
                  }}
                  disabled={!speechApiSupported}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                    isRecordingCustomWakeWord
                      ? 'bg-red-600 text-white animate-pulse shadow-lg shadow-red-950/50'
                      : 'bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40'
                  }`}
                  title="Speak into microphone to automatically set wake-word"
                >
                  <Mic className="w-4 h-4" />
                  <span>{isRecordingCustomWakeWord ? 'Listening to Word...' : 'Record Voice'}</span>
                </button>
              </div>

              {isRecordingCustomWakeWord && (
                <p className="text-[11px] text-emerald-400 bg-emerald-500/10 p-2 rounded-lg border border-emerald-500/20 animate-pulse">
                  🎙️ Speak your emergency wake-word clearly into the microphone now...
                </p>
              )}
            </div>

            {/* Presets */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Quick Preset Wake-Words
              </span>
              <div className="flex flex-wrap gap-1.5">
                {WAKE_WORD_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    onClick={() => {
                      onUpdateSettings({ ...settings, triggerPhrase: preset });
                      notifySave();
                    }}
                    className={`px-2.5 py-1 text-xs rounded-lg transition font-mono ${
                      settings.triggerPhrase.toLowerCase() === preset
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                        : 'bg-slate-950 hover:bg-slate-900 text-slate-400 border border-slate-850'
                    }`}
                  >
                    "{preset}"
                  </button>
                ))}
              </div>
            </div>

            {/* Language & Match Tuning */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Recognition Language
                </label>
                <select
                  value={settings.wakeWordLanguage || 'en-US'}
                  onChange={(e) => {
                    onUpdateSettings({ ...settings, wakeWordLanguage: e.target.value });
                    notifySave();
                  }}
                  className="w-full text-xs bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-slate-200 outline-none focus:border-emerald-500/50"
                >
                  {LANGUAGE_OPTIONS.map(opt => (
                    <option key={opt.code} value={opt.code}>{opt.label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Phrase Sensitivity
                </label>
                <select
                  value={settings.voiceSensitivity || 'flexible'}
                  onChange={(e) => {
                    onUpdateSettings({ ...settings, voiceSensitivity: e.target.value as 'strict' | 'flexible' });
                    notifySave();
                  }}
                  className="w-full text-xs bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-slate-200 outline-none focus:border-emerald-500/50"
                >
                  <option value="flexible">Flexible (Detected in conversation)</option>
                  <option value="strict">Strict (Isolated phrase exact match)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Right: Live Voice Testing Sandbox */}
          <div className="md:col-span-5 bg-slate-950 border border-slate-850 rounded-2xl p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Radio className={`w-3.5 h-3.5 ${isVoiceTesting ? 'text-emerald-400 animate-pulse' : 'text-slate-500'}`} />
                  Wake-Word Sandbox Tester
                </span>
                
                <button
                  onClick={() => {
                    setIsRecordingCustomWakeWord(false);
                    setIsVoiceTesting(!isVoiceTesting);
                    setVoiceTestTranscript('');
                    setVoiceMatchSuccess(false);
                  }}
                  disabled={!speechApiSupported}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    isVoiceTesting
                      ? 'bg-red-500/20 text-red-400 border border-red-500/40 hover:bg-red-500/30'
                      : 'bg-emerald-600 text-white hover:bg-emerald-500'
                  }`}
                >
                  {isVoiceTesting ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  <span>{isVoiceTesting ? 'Stop Test' : 'Test Mic'}</span>
                </button>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Test whether your microphone picks up "{settings.triggerPhrase}" safely without triggering actual emergency broadcasts.
              </p>
            </div>

            {/* Audio Waveform / Volume Level */}
            {isVoiceTesting && (
              <div className="space-y-2 bg-slate-900/60 p-2.5 rounded-xl border border-slate-800">
                <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                  <span>Mic Input Level</span>
                  <span>{micVolume}%</span>
                </div>
                <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden flex">
                  <div 
                    className="bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-400 h-full transition-all duration-75"
                    style={{ width: `${micVolume}%` }}
                  />
                </div>

                {voiceTestTranscript && (
                  <div className="text-[11px] text-slate-300 font-mono bg-slate-950 p-2 rounded border border-slate-850">
                    <span className="text-slate-500">Heard: </span>
                    <span>"{voiceTestTranscript}"</span>
                  </div>
                )}
              </div>
            )}

            {/* Match feedback banner */}
            <AnimatePresence>
              {voiceMatchSuccess && (
                <motion.div 
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="bg-emerald-500/20 border border-emerald-500/40 p-2.5 rounded-xl text-center space-y-0.5"
                >
                  <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    WAKE-WORD DETECTED!
                  </div>
                  <p className="text-[10px] text-emerald-300">
                    "{settings.triggerPhrase}" recognized successfully.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {voiceError && (
              <p className="text-[10px] text-amber-400 bg-amber-500/10 p-2 rounded border border-amber-500/20">
                {voiceError}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 2. REFINED SHAKE-TO-SOS SENSITIVITY CALIBRATOR */}
      <div className="bg-slate-900/40 border border-slate-800 rounded-3xl p-5 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100 uppercase tracking-wider font-display">
                Shake-to-SOS Force Calibrator
              </h3>
              <p className="text-xs text-slate-400">
                Calibrate the physical force and consecutive shake repetitions required to trigger emergency sequence.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded-full border ${
              motionSupported 
                ? 'bg-amber-500/10 text-amber-400 border-amber-500/30' 
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}>
              {motionSupported ? '● Motion Sensor Ready' : '⚠ Accelerometer Inactive'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Left: Physical Force Slider and Safeguard Repetitions */}
          <div className="md:col-span-7 space-y-5">
            {/* Slider with Force Gauge */}
            <div className="space-y-2.5 bg-slate-950 p-4 rounded-2xl border border-slate-850">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-amber-400" />
                  Physical Force Threshold
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-extrabold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                    {settings.shakeSensitivity} m/s²
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    (~{(settings.shakeSensitivity / 9.81).toFixed(1)} G)
                  </span>
                </div>
              </div>

              {/* Force Range Slider */}
              <input
                type="range"
                min="10"
                max="50"
                step="1"
                value={settings.shakeSensitivity}
                onChange={(e) => {
                  onUpdateSettings({ ...settings, shakeSensitivity: Number(e.target.value) });
                  notifySave();
                }}
                className="w-full accent-amber-500 bg-slate-900 h-2 rounded-lg outline-none cursor-pointer transition"
              />

              <div className="flex justify-between text-[9px] text-slate-400 font-mono">
                <span>10 m/s² (GENTLE)</span>
                <span>25 m/s² (RECOMMENDED)</span>
                <span>50 m/s² (VIOLENT)</span>
              </div>

              {/* Category indicator */}
              <div className="pt-2 border-t border-slate-900 flex items-start gap-2">
                <div className="w-2 h-2 rounded-full bg-amber-400 mt-1 shrink-0" />
                <div>
                  <span className={`text-xs font-bold ${sensInfo.color}`}>
                    {sensInfo.label}
                  </span>
                  <p className="text-[10px] text-slate-400 leading-normal">
                    {sensInfo.desc}
                  </p>
                </div>
              </div>
            </div>

            {/* Consecutive Shake Repetitions Filter (Accidental Activation Prevention) */}
            <div className="space-y-2 bg-slate-950 p-4 rounded-2xl border border-slate-850">
              <div className="flex justify-between items-center">
                <div>
                  <label className="text-xs font-bold text-slate-200 block">
                    Consecutive Shakes Filter
                  </label>
                  <p className="text-[10px] text-slate-400">
                    Requires multiple sharp back-and-forth shakes within 2.5 seconds to reject single drops.
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-indigo-400 bg-indigo-500/10 px-2.5 py-1 rounded-lg border border-indigo-500/20">
                  {settings.shakeCountRequired || 3} Reversals
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2 pt-1">
                {[2, 3, 4, 5].map((count) => (
                  <button
                    key={count}
                    onClick={() => {
                      onUpdateSettings({ ...settings, shakeCountRequired: count });
                      notifySave();
                    }}
                    className={`py-2 text-xs font-bold rounded-xl transition ${
                      (settings.shakeCountRequired || 3) === count
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'bg-slate-900 hover:bg-slate-850 text-slate-400 border border-slate-800'
                    }`}
                  >
                    {count} Shakes
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Live Accelerometer Real-Time Test Meter */}
          <div className="md:col-span-5 bg-slate-950 border border-slate-850 rounded-2xl p-4 space-y-4 flex flex-col justify-between">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Zap className={`w-3.5 h-3.5 ${isShakeTesting ? 'text-amber-400 animate-pulse' : 'text-slate-500'}`} />
                  Live Accelerometer Sandbox
                </span>

                <button
                  onClick={() => {
                    setIsShakeTesting(!isShakeTesting);
                    setLiveShakeCount(0);
                    setPeakLiveAccel(0);
                  }}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    isShakeTesting
                      ? 'bg-red-500/20 text-red-400 border border-red-500/40 hover:bg-red-500/30'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400 font-extrabold'
                  }`}
                >
                  {isShakeTesting ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  <span>{isShakeTesting ? 'Stop Test' : 'Calibrate Device'}</span>
                </button>
              </div>

              <p className="text-[11px] text-slate-400">
                Shake your phone or laptop in test mode to observe live G-force spikes and tune your ideal threshold safely.
              </p>
            </div>

            {/* Live Readout Gauge */}
            {isShakeTesting ? (
              <div className="space-y-3 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="bg-slate-950 p-2 rounded-lg border border-slate-850">
                    <span className="text-[10px] text-slate-500 uppercase font-mono block">Current Force</span>
                    <span className="text-sm font-extrabold font-mono text-slate-100">
                      {currentLiveAccel} <span className="text-[10px] text-slate-400">m/s²</span>
                    </span>
                  </div>

                  <div className="bg-slate-950 p-2 rounded-lg border border-slate-850">
                    <span className="text-[10px] text-slate-500 uppercase font-mono block">Session Peak</span>
                    <span className="text-sm font-extrabold font-mono text-amber-400">
                      {peakLiveAccel} <span className="text-[10px] text-slate-400">m/s²</span>
                    </span>
                  </div>
                </div>

                {/* Progress bar toward configured threshold */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>Force Meter (Target: {settings.shakeSensitivity})</span>
                    <span>{Math.min(100, Math.round((currentLiveAccel / settings.shakeSensitivity) * 100))}%</span>
                  </div>
                  <div className="w-full bg-slate-950 h-2.5 rounded-full overflow-hidden flex">
                    <div 
                      className={`h-full transition-all duration-75 ${
                        currentLiveAccel >= settings.shakeSensitivity
                          ? 'bg-red-500'
                          : 'bg-amber-400'
                      }`}
                      style={{ width: `${Math.min(100, (currentLiveAccel / 60) * 100)}%` }}
                    />
                  </div>
                </div>

                {/* Shake Counter Meter */}
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-slate-400 font-medium">Consecutive Shakes:</span>
                  <div className="flex gap-1.5">
                    {Array.from({ length: settings.shakeCountRequired || 3 }).map((_, i) => (
                      <div 
                        key={i}
                        className={`w-5 h-5 rounded-md flex items-center justify-center font-mono text-[10px] font-bold ${
                          i < liveShakeCount
                            ? 'bg-amber-500 text-slate-950 animate-bounce'
                            : 'bg-slate-850 text-slate-500'
                        }`}
                      >
                        {i + 1}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-slate-900/30 rounded-xl border border-slate-850 text-center space-y-1">
                <Smartphone className="w-6 h-6 text-slate-500 mx-auto" />
                <p className="text-xs text-slate-400 font-medium">Sandbox Inactive</p>
                <p className="text-[10px] text-slate-500">
                  Tap "Calibrate Device" above to start live force meter testing.
                </p>
              </div>
            )}

            {/* Test Trigger Banner */}
            <AnimatePresence>
              {shakeTestSuccess && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="bg-amber-500/20 border border-amber-500/40 p-2.5 rounded-xl text-center space-y-0.5"
                >
                  <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-amber-400">
                    <CheckCircle2 className="w-4 h-4" />
                    SHAKE TRIGGER VERIFIED!
                  </div>
                  <p className="text-[10px] text-amber-300">
                    Calibration successful ({settings.shakeCountRequired || 3} shakes @ {settings.shakeSensitivity} m/s²).
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* 3. BEACON, ACOUSTIC SIREN & HARDWARE PREFERENCES */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Siren & Feedback */}
        <div className="bg-slate-900/40 border border-slate-800 rounded-3xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
            <Volume2 className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-slate-100 uppercase tracking-wider font-display">
              Acoustic Siren & Beacons
            </h3>
          </div>

          <div className="space-y-3">
            <label className="flex items-start gap-3 p-3 bg-slate-950 rounded-2xl border border-slate-850 cursor-pointer group hover:border-slate-800 transition">
              <input
                type="checkbox"
                checked={settings.useSirensOnSOS}
                onChange={(e) => {
                  onUpdateSettings({ ...settings, useSirensOnSOS: e.target.checked });
                  notifySave();
                }}
                className="w-4 h-4 mt-0.5 rounded text-emerald-500 bg-slate-900 border-slate-800 focus:ring-0 cursor-pointer"
              />
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-slate-200 group-hover:text-emerald-400 transition block">
                  High-Decibel Emergency Siren
                </span>
                <p className="text-[10px] text-slate-400 leading-normal">
                  Blasts acoustic pulsing siren during active SOS to scare off attackers. Leave disabled for purely silent SOS.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 bg-slate-950 rounded-2xl border border-slate-850 cursor-pointer group hover:border-slate-800 transition">
              <input
                type="checkbox"
                checked={settings.useBeepOnTriggers}
                onChange={(e) => {
                  onUpdateSettings({ ...settings, useBeepOnTriggers: e.target.checked });
                  notifySave();
                }}
                className="w-4 h-4 mt-0.5 rounded text-emerald-500 bg-slate-900 border-slate-800 focus:ring-0 cursor-pointer"
              />
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-slate-200 group-hover:text-emerald-400 transition block">
                  Haptic Vibration & Confirmation Tones
                </span>
                <p className="text-[10px] text-slate-400 leading-normal">
                  Vibrates device and sounds discrete tone upon detecting gestures, wake-words, or countdown initiation.
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Blackbox Duration & Cloak */}
        <div className="bg-slate-900/40 border border-slate-800 rounded-3xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
            <Shield className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-slate-100 uppercase tracking-wider font-display">
              Blackbox Duration & Cloak
            </h3>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs">
                <label className="font-semibold text-slate-300">
                  Blackbox Ambient Audio Recording
                </label>
                <span className="font-mono text-emerald-400 font-bold">
                  {settings.autoRecordDurationSec} Seconds
                </span>
              </div>
              <input
                type="range"
                min="10"
                max="180"
                step="5"
                value={settings.autoRecordDurationSec}
                onChange={(e) => {
                  onUpdateSettings({ ...settings, autoRecordDurationSec: Number(e.target.value) });
                  notifySave();
                }}
                className="w-full accent-emerald-500 bg-slate-950 h-2 rounded-lg outline-none cursor-pointer"
              />
              <div className="flex justify-between text-[9px] text-slate-500 font-mono">
                <span>10s (Quick clip)</span>
                <span>60s (Standard)</span>
                <span>180s (Comprehensive)</span>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="text-xs font-semibold text-slate-300 block">
                Stealth Cloak Disguise Type
              </label>
              <select
                value={settings.decoyType}
                onChange={(e) => {
                  onUpdateSettings({ ...settings, decoyType: e.target.value as 'calculator' | 'news' });
                  notifySave();
                }}
                className="w-full text-xs bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-slate-200 outline-none focus:border-emerald-500/50"
              >
                <option value="calculator">🔢 Daily Calculator Decoy</option>
                <option value="news">📰 Daily Chronicle News Portal Decoy</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
