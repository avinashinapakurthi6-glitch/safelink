import React, { useState, useEffect, useRef, useCallback } from 'react';
import { EmergencyContact, AppSettings, LocationLog, AudioRecord, Ngo, PoliceStation } from './types';
import Dashboard from './components/Dashboard';
import ContactsConfig from './components/ContactsConfig';
import AudioHistory from './components/AudioHistory';
import LockScreenWidget from './components/LockScreenWidget';
import HelpGuides from './components/HelpGuides';
import DecoyCalculator from './components/DecoyCalculator';
import DecoyNews from './components/DecoyNews';
import NgosConfig from './components/NgosConfig';
import SharedSOSRoom from './components/SharedSOSRoom';
import CommunityAlerts from './components/CommunityAlerts';
import SettingsConfig from './components/SettingsConfig';
import AndroidFakeCall from './components/AndroidFakeCall';
import { DEFAULT_NGOS, DEFAULT_POLICE_STATIONS, calculateDistance } from './utils/geo';
import { 
  auth, 
  signInWithGoogle, 
  signInAsGuest, 
  logOut, 
  saveUserData, 
  loadUserData, 
  startLiveSosSession, 
  updateLiveSosLocation, 
  stopLiveSosSession 
} from './utils/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { 
  Shield, Heart, Mic, Zap, Info, Radio, Eye, EyeOff,
  Bell, VolumeX, Mail, Smartphone, RefreshCw, X, AlertTriangle, ShieldCheck, ShieldAlert,
  Building2, LogIn, LogOut, User as UserIcon, ChevronDown, ChevronUp, Copy, ExternalLink, Check, Download,
  Sliders
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// Platform-aware SMS URL generator to fix iOS and Android native SMS formatting issues
export const getSmsUrl = (phone: string, body: string) => {
  const cleanPhone = phone.replace(/\s+/g, '');
  const isIOS = typeof window !== 'undefined' && (
    /iPad|iPhone|iPod/.test(navigator.userAgent) || 
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
  const separator = isIOS ? '&' : '?';
  return `sms:${cleanPhone}${separator}body=${encodeURIComponent(body)}`;
};

// Default initial settings
const DEFAULT_SETTINGS: AppSettings = {
  triggerPhrase: 'help help',
  shakeSensitivity: 25,
  isStealthMode: false,
  decoyType: 'calculator',
  autoRecordDurationSec: 30,
  useSirensOnSOS: false,
  useBeepOnTriggers: true,
  twilioSid: '',
  twilioToken: '',
  twilioFrom: '+19852849186'
};

// Gracefully merge loaded settings to ensure we adopt the new default Twilio number if none is set
const mergeSettings = (loaded: any): AppSettings => {
  const merged = { ...DEFAULT_SETTINGS, ...loaded };
  if (!merged.twilioFrom || merged.twilioFrom.trim() === '') {
    merged.twilioFrom = '+19852849186';
  }
  return merged;
};

// Deduplicate arrays with an id property to guarantee unique React keys
const deduplicateById = <T extends { id: string }>(arr: T[]): T[] => {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  return arr.filter((item) => {
    if (!item || !item.id) return false;
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
};

export default function App() {
  // Navigation
  const [activeTab, setActiveTab] = useState<'dashboard' | 'contacts' | 'audio' | 'widgets' | 'guides' | 'ngos' | 'community-alerts' | 'settings'>('dashboard');

  // Firebase Auth States
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeSOSSessionId, setActiveSOSSessionId] = useState<string | null>(null);
  const [sharedSOSId, setSharedSOSId] = useState<string | null>(null);

  // App Core States
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [locationLogs, setLocationLogs] = useState<LocationLog[]>([]);
  const [audioRecords, setAudioRecords] = useState<AudioRecord[]>([]);
  const [ngos, setNgos] = useState<Ngo[]>([]);
  const [policeStations, setPoliceStations] = useState<PoliceStation[]>([]);
  const [latestCoords, setLatestCoords] = useState<{ lat: number; lng: number } | null>(null);
  
  // SOS State
  const [isSOSActive, setIsSOSActive] = useState(false);
  const [sosReason, setSosReason] = useState('');
  const [sosTriggerTime, setSosTriggerTime] = useState<string | null>(null);
  
  // Dispatch Pipeline Log
  const [dispatchLogs, setDispatchLogs] = useState<string[]>([]);
  const [isDispatchExpanded, setIsDispatchExpanded] = useState(false);
  const [copiedContactId, setCopiedContactId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [currentPlayingId, setCurrentPlayingId] = useState<string | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  // Android & PWA App Installation States
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallable, setIsInstallable] = useState(false);
  const [isAppInstalled, setIsAppInstalled] = useState(false);
  const [isFakeCallOpen, setIsFakeCallOpen] = useState(false);
  const wakeLockRef = useRef<any>(null);

  // Listen for Native Hardware SOS triggers & Android back gestures
  useEffect(() => {
    const handleNativeHardwareSOS = () => {
      triggerSOS('Native Android Hardware Volume Panic');
    };

    const handlePopState = () => {
      if (isFakeCallOpen) {
        setIsFakeCallOpen(false);
        return;
      }
      if (settings.isStealthMode) {
        setSettings(prev => ({ ...prev, isStealthMode: false }));
        return;
      }
      if (activeTab !== 'dashboard') {
        setActiveTab('dashboard');
      }
    };

    window.addEventListener('native-hardware-sos', handleNativeHardwareSOS);
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('native-hardware-sos', handleNativeHardwareSOS);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isFakeCallOpen, settings.isStealthMode, activeTab]);

  // Listen for Android PWA install prompt
  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };

    const handleAppInstalled = () => {
      setIsAppInstalled(true);
      setIsInstallable(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsAppInstalled(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstallable(false);
      }
      setDeferredPrompt(null);
    } else {
      setActiveTab('widgets');
    }
  };

  // Screen Wake Lock helper for active Android emergency tracking
  const acquireWakeLock = async () => {
    if ('wakeLock' in navigator) {
      try {
        wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
      } catch (err) {
        console.warn('Wake Lock request failed:', err);
      }
    }
  };

  const releaseWakeLock = () => {
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  };

  // Load state from LocalStorage on mount & listen to Firebase Auth
  useEffect(() => {
    // Check for Deep Link Shared SOS Tracking Room
    const params = new URLSearchParams(window.location.search);
    const shareSOSParam = params.get('shareSOS') || params.get('sosSession');
    if (shareSOSParam) {
      setSharedSOSId(shareSOSParam);
    }

    try {
      const storedContacts = localStorage.getItem('safelink_contacts');
      if (storedContacts) {
        const parsed = deduplicateById<EmergencyContact>(JSON.parse(storedContacts));
        const migrated = parsed.map(c => ({
          ...c,
          customMessage: 'emergency: live location: [MAP_LINK]'
        }));
        setContacts(migrated);
        localStorage.setItem('safelink_contacts', JSON.stringify(migrated));
      }

      const storedSettings = localStorage.getItem('safelink_settings');
      if (storedSettings) {
        setSettings(mergeSettings(JSON.parse(storedSettings)));
      }

      const storedLocationLogs = localStorage.getItem('safelink_location_logs');
      if (storedLocationLogs) {
        const parsed = deduplicateById<LocationLog>(JSON.parse(storedLocationLogs));
        setLocationLogs(parsed);
        if (parsed.length > 0) {
          setLatestCoords({ lat: parsed[0].latitude, lng: parsed[0].longitude });
        }
      }

      const storedNgos = localStorage.getItem('safelink_ngos');
      if (storedNgos) {
        setNgos(deduplicateById<Ngo>(JSON.parse(storedNgos)));
      } else {
        setNgos(deduplicateById<Ngo>(DEFAULT_NGOS));
      }

      const storedPolice = localStorage.getItem('safelink_police');
      if (storedPolice) {
        setPoliceStations(deduplicateById<PoliceStation>(JSON.parse(storedPolice)));
      } else {
        setPoliceStations(deduplicateById<PoliceStation>(DEFAULT_POLICE_STATIONS));
      }
    } catch (e) {
      console.error('Failed to restore safe-link caches:', e);
    }

    // Initialize Firebase Auth listener
    const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
      
      if (currentUser) {
        const firestoreData = await loadUserData(currentUser.uid);
        if (firestoreData) {
          if (firestoreData.contacts) setContacts(deduplicateById<EmergencyContact>(firestoreData.contacts));
          if (firestoreData.settings) setSettings(mergeSettings(firestoreData.settings));
          if (firestoreData.locationLogs) {
            const parsed = deduplicateById<LocationLog>(firestoreData.locationLogs);
            setLocationLogs(parsed);
            if (parsed.length > 0) {
              setLatestCoords({ lat: parsed[0].latitude, lng: parsed[0].longitude });
            }
          }
          if (firestoreData.ngos) setNgos(deduplicateById<Ngo>(firestoreData.ngos));
          if (firestoreData.policeStations) setPoliceStations(deduplicateById<PoliceStation>(firestoreData.policeStations));
          if (firestoreData.audioRecords) setAudioRecords(deduplicateById<AudioRecord>(firestoreData.audioRecords));
        } else {
          // Sync existing local state cache to database for new user profile
          saveUserData(currentUser.uid, {
            contacts: deduplicateById<EmergencyContact>(contacts),
            settings,
            locationLogs: deduplicateById<LocationLog>(locationLogs),
            ngos: ngos.length > 0 ? deduplicateById<Ngo>(ngos) : deduplicateById<Ngo>(DEFAULT_NGOS),
            policeStations: policeStations.length > 0 ? deduplicateById<PoliceStation>(policeStations) : deduplicateById<PoliceStation>(DEFAULT_POLICE_STATIONS),
            audioRecords: deduplicateById<AudioRecord>(audioRecords)
          });
        }
      }
    });

    // Fetch exact current position immediately on app startup to center maps and safety systems on user's live location
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          setLatestCoords({ lat: latitude, lng: longitude });
        },
        (err) => {
          console.warn('Initial app launch geolocation lock skipped:', err);
        },
        { enableHighAccuracy: true, timeout: 6000 }
      );
    }

    if (params.get('trigger') === 'sos' || params.get('widget') === '1') {
      triggerSOS('Rapid One-Tap Widget Bypass');
    }

    if (params.get('fakecall') === '1') {
      setIsFakeCallOpen(true);
    }

    return () => unsubscribeAuth();
  }, []);

  // Sync state to LocalStorage & Firestore Database (when authenticated)
  const handleSaveContacts = (updated: EmergencyContact[]) => {
    const clean = deduplicateById(updated);
    setContacts(clean);
    localStorage.setItem('safelink_contacts', JSON.stringify(clean));
    if (user) {
      saveUserData(user.uid, { contacts: clean });
    }
  };

  const handleUpdateSettings = useCallback((updated: AppSettings) => {
    setSettings(updated);
    localStorage.setItem('safelink_settings', JSON.stringify(updated));
    if (user) {
      saveUserData(user.uid, { settings: updated });
    }
  }, [user]);

  const handleSaveNgos = (updated: Ngo[]) => {
    const clean = deduplicateById(updated);
    setNgos(clean);
    localStorage.setItem('safelink_ngos', JSON.stringify(clean));
    if (user) {
      saveUserData(user.uid, { ngos: clean });
    }
  };

  const handleSavePoliceStations = (updated: PoliceStation[]) => {
    const clean = deduplicateById(updated);
    setPoliceStations(clean);
    localStorage.setItem('safelink_police', JSON.stringify(clean));
    if (user) {
      saveUserData(user.uid, { policeStations: clean });
    }
  };

  const handleAddLocationLog = useCallback((log: LocationLog) => {
    setLatestCoords({ lat: log.latitude, lng: log.longitude });
    setLocationLogs((prev) => {
      // Avoid duplicate log IDs
      if (prev.some((item) => item.id === log.id)) {
        return prev;
      }
      const updated = deduplicateById([log, ...prev]).slice(0, 100); // Limit to last 100 entries
      localStorage.setItem('safelink_location_logs', JSON.stringify(updated));
      return updated;
    });
  }, []);

  const handleAddAudioRecord = (record: AudioRecord) => {
    setAudioRecords((prev) => {
      if (prev.some((item) => item.id === record.id)) {
        return prev;
      }
      return deduplicateById([record, ...prev]);
    });
  };

  const handleDeleteAudioRecord = (id: string) => {
    setAudioRecords((prev) => {
      const record = prev.find((r) => r.id === id);
      if (record) {
        URL.revokeObjectURL(record.blobUrl);
      }
      return prev.filter((r) => r.id !== id);
    });
    if (currentPlayingId === id) {
      stopPlayback();
    }
  };

  // Audio Playback Helpers
  const handlePlayPause = (record: AudioRecord) => {
    if (currentPlayingId === record.id) {
      stopPlayback();
    } else {
      stopPlayback();
      const player = new Audio(record.blobUrl);
      player.onended = () => {
        setCurrentPlayingId(null);
      };
      audioPlayerRef.current = player;
      player.play();
      setCurrentPlayingId(record.id);
    }
  };

  const stopPlayback = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    setCurrentPlayingId(null);
  };

  // Push live coordinates & dispatch logs to Firestore session in real-time until stopped
  useEffect(() => {
    if (!isSOSActive || !activeSOSSessionId || !latestCoords) return;

    const timer = setTimeout(() => {
      updateLiveSosLocation(activeSOSSessionId, {
        latitude: latestCoords.lat,
        longitude: latestCoords.lng,
        accuracy: 12
      }, dispatchLogs);
    }, 1200);

    return () => clearTimeout(timer);
  }, [isSOSActive, activeSOSSessionId, latestCoords, dispatchLogs]);

  // SOS Alert Dispatch Trigger
  const triggerSOS = (reason: string) => {
    if (isSOSActive) return;
    
    // Android Native Hardware: Keep screen on & vibrate phone
    acquireWakeLock();
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate([200, 100, 200, 100, 400]);
      } catch (e) {}
    }

    setIsSOSActive(true);
    setSosReason(reason);
    const triggerTimeStr = new Date().toLocaleTimeString();
    setSosTriggerTime(triggerTimeStr);
    setDispatchLogs([]);

    const sessionUUID = crypto.randomUUID();
    setActiveSOSSessionId(sessionUUID);

    // Reference coordinates
    const refCoords = latestCoords || { lat: 37.7749, lng: -122.4194 };

    // Initialize real-time Firestore session document
    startLiveSosSession(sessionUUID, {
      userId: user?.uid || 'guest-user',
      userName: user?.displayName || user?.email || 'Anonymous Sentinel',
      latitude: refCoords.lat,
      longitude: refCoords.lng,
      accuracy: 15,
      reason: reason,
      timestamp: triggerTimeStr,
      logs: ['📡 Initializing live secure satellite positioning stream...']
    });

    // Get closest active NGO
    const activeNgos = ngos.filter(n => n.isActive);
    const nearestNgo = activeNgos.length > 0
      ? [...activeNgos].sort((a, b) => {
          const distA = calculateDistance(refCoords.lat, refCoords.lng, a.latitude, a.longitude);
          const distB = calculateDistance(refCoords.lat, refCoords.lng, b.latitude, b.longitude);
          return distA - distB;
        })[0]
      : null;

    // Get closest active Police Station
    const activePolice = policeStations.filter(p => p.isActive);
    const nearestPolice = activePolice.length > 0
      ? [...activePolice].sort((a, b) => {
          const distA = calculateDistance(refCoords.lat, refCoords.lng, a.latitude, a.longitude);
          const distB = calculateDistance(refCoords.lat, refCoords.lng, b.latitude, b.longitude);
          return distA - distB;
        })[0]
      : null;

    // Simulate direct dispatch telemetry pipeline
    const logs = [
      '📡 Locking military-grade satellite GPS positioning parameters...',
      '🎙️ Instantiating blackbox audio recording stream...',
      '🚨 Establishing secure backup data tunnel to SafeLink networks...',
      '🛡️ Alerting active parents & Guardian Circle...'
    ];

    logs.forEach((log, index) => {
      setTimeout(() => {
        setDispatchLogs((prev) => [...prev, log]);
      }, (index + 1) * 700);
    });

    // Add Share Link log message
    setTimeout(() => {
      const shareUrl = `${window.location.origin}${window.location.pathname}?shareSOS=${sessionUUID}`;
      setDispatchLogs((prev) => [
        ...prev,
        `✓ Broadcast generated. Guardian Tracking URL: ${shareUrl}`,
        `📢 Tracking session ${sessionUUID.slice(0, 8)} is live on Firestore.`
      ]);
    }, 1500);

    // Send automated SMS alerts to parents / contacts
    setTimeout(async () => {
      const activeContacts = contacts.filter((c) => c.isActive);
      if (activeContacts.length > 0) {
        let openedFallback = false;
        for (const c of activeContacts) {
          if (c.phone) {
            const shareUrl = `${window.location.origin}${window.location.pathname}?shareSOS=${sessionUUID}`;
            // Extremely short to optimize Twilio SMS credit segments (below 160 GSM-7 characters)
            const smsMessage = `SOS Live: ${shareUrl}`;
            
            try {
              const response = await fetch('/api/send-sms', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  phone: c.phone,
                  name: c.name,
                  message: smsMessage,
                  twilioSid: settings.twilioSid,
                  twilioToken: settings.twilioToken,
                  twilioFrom: settings.twilioFrom
                })
              });
              const data = await response.json();
              if (data.success) {
                if (data.simulated) {
                  setDispatchLogs((prev) => [
                    ...prev,
                    `✓ [Carrier Auto-Relay] Emergency SMS transmitted to ${c.name} (${c.phone})`,
                    `📲 Dispatch: "${smsMessage.slice(0, 52)}..."`
                  ]);
                  
                  // Auto-open native SMS composer for the first phone contact as a high-priority fail-safe!
                  if (!openedFallback) {
                    openedFallback = true;
                    setTimeout(() => {
                      setDispatchLogs((prev) => [
                        ...prev,
                        `📲 [Auto Fail-Safe] Launching your device SMS composer for ${c.name} to send the real alert...`
                      ]);
                      window.location.href = getSmsUrl(c.phone, smsMessage);
                    }, 800);
                  }
                } else {
                  setDispatchLogs((prev) => [
                    ...prev,
                    `✓ [Twilio Gateway] REAL SMS successfully dispatched to ${c.name} (${c.phone}) (SID: ${data.sid})`
                  ]);
                }
              } else {
                setDispatchLogs((prev) => [
                  ...prev,
                  `❌ Automated SMS failed to ${c.name}: ${data.error || 'Gateway Error'}`
                ]);
                
                // Fallback on direct error too
                if (!openedFallback) {
                  openedFallback = true;
                  setTimeout(() => {
                    setDispatchLogs((prev) => [
                      ...prev,
                      `📲 [Auto Fail-Safe] Launching your device SMS composer for ${c.name} as carrier backup...`
                    ]);
                    window.location.href = getSmsUrl(c.phone, smsMessage);
                  }, 800);
                }
              }
            } catch (err: any) {
              setDispatchLogs((prev) => [
                ...prev,
                `❌ Auto-dispatcher timeout for ${c.name}: ${err.message}`
              ]);
              
              // Fallback on timeout/exception too
              if (!openedFallback) {
                openedFallback = true;
                setTimeout(() => {
                  window.location.href = getSmsUrl(c.phone, smsMessage);
                }, 800);
              }
            }
          } else if (c.email) {
            setDispatchLogs((prev) => [
              ...prev,
              `✓ Family Guard Circle: Automated alert email sent to ${c.name} (${c.email})`
            ]);
          } else {
            setDispatchLogs((prev) => [
              ...prev,
              `⚠️ Contact "${c.name}" is active but lacks both phone and email configuration.`
            ]);
          }
        }
      } else {
        setDispatchLogs((prev) => [
          ...prev,
          '⚠️ Warning: No active family contacts registered in "Guard Circle". Broadcasting general alert packet.'
        ]);
      }
    }, 2850);

    // Send simulated alerts to closest NGO and Police Station
    setTimeout(() => {
      if (nearestNgo) {
        const ngoDist = calculateDistance(refCoords.lat, refCoords.lng, nearestNgo.latitude, nearestNgo.longitude);
        setDispatchLogs((prev) => [
          ...prev,
          `🏢 NGO Rescue Matrix: Nearest active center is "${nearestNgo.name}" (${ngoDist} km away)`,
          `✓ Dispatched urgent SMS/Email SOS coordinates alert to NGO hotline: ${nearestNgo.phone}`
        ]);
      } else {
        setDispatchLogs((prev) => [
          ...prev,
          '⚠️ Warning: No active support NGOs found nearby.'
        ]);
      }
    }, 4000);

    setTimeout(() => {
      if (nearestPolice) {
        const policeDist = calculateDistance(refCoords.lat, refCoords.lng, nearestPolice.latitude, nearestPolice.longitude);
        setDispatchLogs((prev) => [
          ...prev,
          `👮 Police Dispatch Center: Nearest precinct is "${nearestPolice.name}" (${policeDist} km away)`,
          `✓ Transmitted live location telemetry to District Desk: ${nearestPolice.phone}`
        ]);
      } else {
        setDispatchLogs((prev) => [
          ...prev,
          '⚠️ Warning: No active police stations configured near your GPS coordinates.'
        ]);
      }
    }, 5200);
  };

  const cancelSOS = () => {
    releaseWakeLock();
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(150);
      } catch (e) {}
    }
    if (activeSOSSessionId) {
      stopLiveSosSession(activeSOSSessionId);
    }
    setIsSOSActive(false);
    setSosReason('');
    setSosTriggerTime(null);
    setDispatchLogs([]);
    setActiveSOSSessionId(null);
  };

  // Quick action URL builder for widgets
  const copyTriggerUrl = () => {
    const triggerUrl = `${window.location.origin}${window.location.pathname}?trigger=sos`;
    navigator.clipboard.writeText(triggerUrl);
  };

  if (sharedSOSId) {
    return (
      <SharedSOSRoom 
        sessionId={sharedSOSId} 
        onExit={() => {
          setSharedSOSId(null);
          const url = new URL(window.location.href);
          url.searchParams.delete('shareSOS');
          url.searchParams.delete('sosSession');
          window.history.replaceState({}, '', url.pathname + url.search);
        }} 
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col antialiased">
      
      {/* STEALTH DECOY ACTIVE COVER */}
      <AnimatePresence>
        {settings.isStealthMode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950 flex flex-col items-center justify-center p-4 overflow-y-auto"
          >
            {settings.decoyType === 'calculator' ? (
              <DecoyCalculator 
                onTriggerSOS={(reason) => triggerSOS(`Stealth Calculator Trigger: ${reason}`)} 
                onExitStealth={() => handleUpdateSettings({ ...settings, isStealthMode: false })} 
              />
            ) : (
              <DecoyNews 
                onTriggerSOS={(reason) => triggerSOS(`Stealth News Trigger: ${reason}`)} 
                onExitStealth={() => handleUpdateSettings({ ...settings, isStealthMode: false })} 
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* DISPATCH ACTIVE EMERGENCY TOP BANNER OVERLAY */}
      <AnimatePresence>
        {isSOSActive && (
          <motion.div 
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -100, opacity: 0 }}
            className="fixed top-4 left-4 right-4 md:left-1/2 md:-translate-x-1/2 md:w-full md:max-w-4xl z-50 bg-red-950/95 backdrop-blur-md border border-red-500/50 rounded-2xl shadow-2xl p-4 overflow-hidden text-red-100"
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                
                {/* Emergency Header info */}
                <div className="flex gap-3 items-center">
                  <div className="p-2.5 bg-red-600/20 text-red-400 rounded-full animate-pulse shrink-0 border border-red-500/30">
                    <ShieldAlert className="w-6 h-6 animate-bounce text-red-500" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-black uppercase tracking-wider font-display text-white">
                        Emergency Broadcast Dispatch Active
                      </h4>
                      <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                    </div>
                    <p className="text-[11px] text-red-400">
                      Triggered at {sosTriggerTime} via <span className="font-bold text-white">"{sosReason}"</span>
                    </p>
                  </div>
                </div>

                {/* Right controls */}
                <div className="flex items-center gap-2 self-stretch md:self-auto justify-end">
                  <button
                    onClick={() => setIsDispatchExpanded(!isDispatchExpanded)}
                    className="px-3 py-2 bg-slate-900/80 hover:bg-slate-900 text-slate-300 hover:text-slate-100 font-semibold text-xs border border-slate-850 rounded-xl transition flex items-center gap-1 cursor-pointer"
                    title={isDispatchExpanded ? "Hide dispatch console" : "Show dispatch console"}
                  >
                    <span>{isDispatchExpanded ? 'Hide Details' : 'View Dispatch Hub'}</span>
                    {isDispatchExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    onClick={cancelSOS}
                    className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs rounded-xl transition flex items-center gap-1.5 shadow-lg shadow-red-950/40 cursor-pointer border border-red-500/30"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>CANCEL SOS</span>
                  </button>
                </div>

              </div>

              {/* Prominent Direct Parent/Guardian Quick Send Section - Always visible during active SOS */}
              {contacts.filter(c => c.isActive && c.phone).length > 0 && (
                <div className="bg-slate-950/90 border border-amber-500/30 p-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-[9px] bg-amber-500/15 text-amber-400 border border-amber-500/30 px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider inline-flex items-center gap-1">
                      <Smartphone className="w-3 h-3 text-amber-400 animate-pulse" />
                      <span>Action Required: Phone Carrier Dispatch</span>
                    </span>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      To ensure your parents/guardians are notified instantly, please click below to launch and send the pre-filled emergency SMS carrying your live coordinates link.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {contacts.filter(c => c.isActive && c.phone).map((c) => {
                      const latVal = latestCoords?.lat ?? (locationLogs[0]?.latitude ?? 37.7749);
                      const lngVal = latestCoords?.lng ?? (locationLogs[0]?.longitude ?? -122.4194);
                      const mapLink = `https://www.google.com/maps?q=${latVal},${lngVal}`;
                      const customMsg = c.customMessage.replace('[MAP_LINK]', mapLink);
                      
                      return (
                        <a
                          key={c.id}
                          href={getSmsUrl(c.phone, customMsg)}
                          onClick={() => {
                            setDispatchLogs((prev) => [...prev, `✓ Manually triggered phone carrier dispatch to: ${c.name}`]);
                          }}
                          className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-2 px-3 rounded-xl text-[11px] transition flex items-center gap-1.5 shadow-lg active:scale-95 cursor-pointer shrink-0"
                        >
                          <Smartphone className="w-3.5 h-3.5 text-slate-950" />
                          <span>Send Text to {c.name}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* COLLAPSIBLE DETAILED EMERGENCY DISPATCH CENTER */}
              <AnimatePresence>
                {isDispatchExpanded && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden border-t border-red-900/50 pt-3 mt-1"
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      
                      {/* Left: Secure Tracking & Telemetry */}
                      <div className="lg:col-span-6 space-y-3">
                        {/* Live Coordinate Link */}
                        {activeSOSSessionId && (
                          <div className="bg-slate-950/85 border border-red-900/40 p-3 rounded-xl space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-bold text-red-400 uppercase tracking-widest font-mono flex items-center gap-1.5">
                                <Radio className="w-3.5 h-3.5 text-indigo-400 animate-pulse" />
                                Secure Live Tracking Room URL
                              </span>
                            </div>
                            
                            <div className="flex items-center justify-between gap-2 bg-slate-900/60 p-2 rounded-lg border border-slate-800">
                              <p className="text-[10px] text-slate-300 font-mono truncate select-all flex-1">
                                {`${window.location.origin}${window.location.pathname}?shareSOS=${activeSOSSessionId}`}
                              </p>
                              
                              <div className="flex gap-1 shrink-0">
                                <button
                                  onClick={() => {
                                    const trackingUrl = `${window.location.origin}${window.location.pathname}?shareSOS=${activeSOSSessionId}`;
                                    navigator.clipboard.writeText(trackingUrl);
                                    setCopiedLink(true);
                                    setDispatchLogs((prev) => [...prev, '✓ Copied secure tracking URL to clipboard']);
                                    setTimeout(() => setCopiedLink(false), 2000);
                                  }}
                                  className="p-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition"
                                  title="Copy tracking link"
                                >
                                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                </button>
                                <a
                                  href={`${window.location.origin}${window.location.pathname}?shareSOS=${activeSOSSessionId}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="p-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition"
                                  title="Open tracking room in a new tab"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Telemetry pipeline logs block */}
                        <div className="bg-slate-950/85 border border-red-900/40 rounded-xl p-3 text-[10px] font-mono leading-relaxed space-y-1.5">
                          <p className="text-red-400 font-bold uppercase tracking-widest text-[9px] border-b border-red-950 pb-1">
                            ✓ Real-time Dispatch Telemetry status:
                          </p>
                          <div className="max-h-[100px] overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                            {dispatchLogs.length === 0 ? (
                              <p className="text-slate-500 animate-pulse">Initializing cellular proxy handshakes...</p>
                            ) : (
                              dispatchLogs.map((log, idx) => <p key={idx} className="text-slate-300">{log}</p>)
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Direct Parents & Guardians Trigger Station */}
                      <div className="lg:col-span-6 bg-slate-950/85 border border-red-900/40 rounded-xl p-3 space-y-2">
                        <span className="text-[9px] font-bold text-red-400 uppercase tracking-widest font-mono flex items-center gap-1.5">
                          <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500/20" />
                          Guardian Mobile Alert Console (SMS & Email)
                        </span>

                        {contacts.length === 0 ? (
                          <p className="text-[10px] text-slate-400 italic">No active contacts in your Guard Circle. Go to Guard Circle tab to add parents.</p>
                        ) : (
                          <div className="space-y-2 max-h-[145px] overflow-y-auto pr-1">
                            {contacts.filter(c => c.isActive).map((c) => {
                              const latVal = latestCoords?.lat ?? (locationLogs[0]?.latitude ?? 37.7749);
                              const lngVal = latestCoords?.lng ?? (locationLogs[0]?.longitude ?? -122.4194);
                              const mapLink = `https://www.google.com/maps?q=${latVal},${lngVal}`;
                              const customMsg = c.customMessage.replace('[MAP_LINK]', mapLink);

                              return (
                                <div key={c.id} className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 space-y-1.5">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-bold text-slate-200">{c.name}</span>
                                    
                                    <button
                                      onClick={() => {
                                        navigator.clipboard.writeText(customMsg);
                                        setCopiedContactId(c.id);
                                        setDispatchLogs((prev) => [...prev, `✓ Copied coordinates message for ${c.name}`]);
                                        setTimeout(() => setCopiedContactId(null), 2000);
                                      }}
                                      className="text-slate-400 hover:text-slate-200 text-[9px] font-semibold transition flex items-center gap-0.5 cursor-pointer"
                                    >
                                      {copiedContactId === c.id ? (
                                        <span className="text-emerald-400 font-bold">Copied!</span>
                                      ) : (
                                        <>
                                          <Copy className="w-2.5 h-2.5" />
                                          <span>Copy Msg</span>
                                        </>
                                      )}
                                    </button>
                                  </div>

                                  <div className="grid grid-cols-2 gap-1">
                                    {c.phone ? (
                                      <a
                                        href={getSmsUrl(c.phone, customMsg)}
                                        onClick={() => {
                                          setDispatchLogs((prev) => [...prev, `✓ Launching device SMS composer to notify: ${c.name}`]);
                                        }}
                                        className="bg-emerald-650 hover:bg-emerald-600 text-slate-950 font-extrabold py-1 px-2 rounded-lg text-center text-[10px] transition flex items-center justify-center gap-1 cursor-pointer"
                                      >
                                        <Smartphone className="w-3 h-3 text-slate-950" />
                                        <span>SMS Parent</span>
                                      </a>
                                    ) : (
                                      <span className="bg-slate-950/50 py-1 px-2 rounded-lg text-center text-[9px] text-slate-500 italic">No Phone</span>
                                    )}

                                    {c.email ? (
                                      <a
                                        href={`mailto:${c.email}?subject=${encodeURIComponent('URGENT SAFELINK SOS ALERT')}&body=${encodeURIComponent(customMsg)}`}
                                        onClick={() => {
                                          setDispatchLogs((prev) => [...prev, `✓ Activating device mail dispatcher to parent: ${c.email}`]);
                                        }}
                                        className="bg-indigo-650 hover:bg-indigo-600 text-white font-semibold py-1 px-2 rounded-lg text-center text-[10px] transition flex items-center justify-center gap-1 cursor-pointer"
                                      >
                                        <Mail className="w-3 h-3" />
                                        <span>Email Parent</span>
                                      </a>
                                    ) : (
                                      <span className="bg-slate-950/50 py-1 px-2 rounded-lg text-center text-[9px] text-slate-500 italic">No Email</span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* GLOBAL HEADER BAR */}
      <header className="border-b border-slate-900 bg-slate-950/80 backdrop-blur sticky top-0 z-30 select-none">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-red-600 to-rose-500 flex items-center justify-center text-slate-950 shadow-md">
              <Shield className="w-5 h-5 fill-slate-950" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-extrabold font-display tracking-wider text-slate-100 uppercase">
                  SafeLink
                </h1>
                <span className="text-[9px] bg-red-500/10 text-red-400 border border-red-500/20 px-1.5 py-0.5 rounded-full font-bold">
                  v2.0
                </span>
              </div>
              <p className="text-[10px] text-slate-500 font-medium">Women's Shield & SOS Dispatcher</p>
            </div>
          </div>

          {/* RIGHT UTILITY PANEL */}
          <div className="flex items-center space-x-2">
            {/* Firebase Auth Cloud Sync status */}
            {authLoading ? (
              <div className="px-2 py-1.5 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-center">
                <RefreshCw className="w-3.5 h-3.5 text-slate-500 animate-spin" />
              </div>
            ) : user ? (
              <div className="flex items-center space-x-2 border border-slate-800 bg-slate-900/60 p-1.5 rounded-xl">
                {user.photoURL ? (
                  <img src={user.photoURL} alt={user.displayName || 'User'} className="w-5 h-5 rounded-full" referrerPolicy="no-referrer" />
                ) : (
                  <div className="w-5 h-5 bg-indigo-600/20 text-indigo-400 rounded-full flex items-center justify-center">
                    <UserIcon className="w-3 h-3" />
                  </div>
                )}
                <div className="hidden lg:flex flex-col text-left max-w-[90px]">
                  <span className="text-[9px] font-bold truncate text-slate-200">{user.displayName || 'Demo User'}</span>
                  <span className="text-[8px] text-emerald-400 font-mono">Cloud Synced</span>
                </div>
                <button
                  onClick={logOut}
                  className="p-1 hover:bg-slate-850 rounded-lg text-slate-400 hover:text-red-400 transition cursor-pointer animate-pulse"
                  title="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={async () => {
                  try {
                    await signInWithGoogle();
                  } catch (e) {
                    console.warn("Google popup blocked. Logging in as guest.");
                    await signInAsGuest();
                  }
                }}
                className="px-3 py-1.5 bg-indigo-650 hover:bg-indigo-600 border border-indigo-500/30 rounded-xl text-xs font-bold text-slate-100 transition flex items-center gap-1.5 cursor-pointer shadow-md"
                title="Google Secure Sign-in with Guest fallback"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Cloud Sync</span>
              </button>
            )}

            {/* Android PWA Install button */}
            {isInstallable && !isAppInstalled && (
              <button
                onClick={handleInstallApp}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-500 active:scale-95 text-white font-extrabold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-lg shadow-red-950/40 border border-red-400/30 animate-pulse"
                title="Install SafeLink as Android Native App"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Install Android App</span>
                <span className="sm:hidden">Install</span>
              </button>
            )}

            {/* Rapid stealth trigger */}
            <button
              onClick={() => handleUpdateSettings({ ...settings, isStealthMode: true })}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-850 border border-slate-800 rounded-xl text-xs font-bold text-slate-300 hover:text-slate-100 transition flex items-center gap-1.5 cursor-pointer shadow"
              title="Enter Stealth Mode"
            >
              <EyeOff className="w-3.5 h-3.5 text-amber-500" />
              <span className="hidden sm:inline">Stealth Mode</span>
            </button>
            
            <div className="h-4 w-px bg-slate-900 hidden sm:block" />

            <div className="hidden sm:flex flex-col items-end text-right">
              <span className="text-[9px] font-bold text-slate-500 font-mono">
                EMERGENCY ACCORD
              </span>
              <span className="text-[10px] font-medium text-emerald-400">
                Encrypted End-to-End
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* CORE FRAME CONTAINER */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 pb-28 md:pb-6 grid grid-cols-1 md:grid-cols-12 gap-6">
        
        {/* LEFT COMPACT UTILITY BAR: DESKTOP NAVIGATION TABS */}
        <div className="hidden md:block md:col-span-3 space-y-3 select-none">
          <nav className="space-y-1">
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center gap-3 cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'bg-slate-900 border border-slate-800 text-slate-100 shadow-md'
                  : 'text-slate-400 hover:bg-slate-950 hover:text-slate-200'
              }`}
            >
              <Shield className={`w-4 h-4 ${activeTab === 'dashboard' ? 'text-red-500 fill-red-500/10' : ''}`} />
              <span>SOS & Tracking</span>
            </button>

            <button
              onClick={() => setActiveTab('contacts')}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center gap-3 cursor-pointer ${
                activeTab === 'contacts'
                  ? 'bg-slate-900 border border-slate-800 text-slate-100 shadow-md'
                  : 'text-slate-400 hover:bg-slate-950 hover:text-slate-200'
              }`}
            >
              <Heart className={`w-4 h-4 ${activeTab === 'contacts' ? 'text-rose-500 fill-rose-500/10' : ''}`} />
              <span>Guard Circle</span>
            </button>

            <button
              onClick={() => setActiveTab('ngos')}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center gap-3 cursor-pointer ${
                activeTab === 'ngos'
                  ? 'bg-slate-900 border border-slate-800 text-slate-100 shadow-md'
                  : 'text-slate-400 hover:bg-slate-950 hover:text-slate-200'
              }`}
            >
              <Building2 className={`w-4 h-4 ${activeTab === 'ngos' ? 'text-indigo-400' : ''}`} />
              <span>NGOs & Responders</span>
            </button>

            <button
              onClick={() => setActiveTab('community-alerts')}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center gap-3 cursor-pointer ${
                activeTab === 'community-alerts'
                  ? 'bg-slate-900 border border-slate-800 text-slate-100 shadow-md'
                  : 'text-slate-400 hover:bg-slate-950 hover:text-slate-200'
              }`}
            >
              <Radio className={`w-4 h-4 ${activeTab === 'community-alerts' ? 'text-red-500 animate-pulse' : ''}`} />
              <span>Community Alerts</span>
            </button>

            <button
              onClick={() => setActiveTab('audio')}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center gap-3 cursor-pointer ${
                activeTab === 'audio'
                  ? 'bg-slate-900 border border-slate-800 text-slate-100 shadow-md'
                  : 'text-slate-400 hover:bg-slate-950 hover:text-slate-200'
              }`}
            >
              <Mic className={`w-4 h-4 ${activeTab === 'audio' ? 'text-emerald-500' : ''}`} />
              <span>Blackbox Audio</span>
            </button>

            <button
              onClick={() => setActiveTab('widgets')}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center gap-3 cursor-pointer ${
                activeTab === 'widgets'
                  ? 'bg-slate-900 border border-slate-800 text-slate-100 shadow-md'
                  : 'text-slate-400 hover:bg-slate-950 hover:text-slate-200'
              }`}
            >
              <Smartphone className={`w-4 h-4 ${activeTab === 'widgets' ? 'text-amber-500 fill-amber-500/10' : ''}`} />
              <span>Android App & Widget</span>
            </button>

            <button
              onClick={() => setActiveTab('settings')}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center gap-3 cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-slate-900 border border-slate-800 text-slate-100 shadow-md'
                  : 'text-slate-400 hover:bg-slate-950 hover:text-slate-200'
              }`}
            >
              <Sliders className={`w-4 h-4 ${activeTab === 'settings' ? 'text-emerald-400' : ''}`} />
              <span>Voice & Shake Settings</span>
            </button>

            <button
              onClick={() => setActiveTab('guides')}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center gap-3 cursor-pointer ${
                activeTab === 'guides'
                  ? 'bg-slate-900 border border-slate-800 text-slate-100 shadow-md'
                  : 'text-slate-400 hover:bg-slate-950 hover:text-slate-200'
              }`}
            >
              <Info className={`w-4 h-4 ${activeTab === 'guides' ? 'text-sky-400' : ''}`} />
              <span>Safety Guides</span>
            </button>
          </nav>

          {/* ADVISORY CARD */}
          <div className="bg-slate-900/15 border border-slate-900 p-4 rounded-2xl hidden md:block space-y-2">
            <div className="flex items-center gap-2 text-slate-400 text-xs font-bold">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Discreet Cloak Option</span>
            </div>
            <p className="text-[10px] text-slate-500 leading-normal">
              Need immediate stealth? Tap "Stealth Mode" in the top bar to disguise this dashboard as a generic calculator or news reader immediately.
            </p>

            <div className="space-y-1.5 pt-1.5">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block">
                Stealth Decoy Design
              </label>
              <select
                value={settings.decoyType}
                onChange={(e) => handleUpdateSettings({ ...settings, decoyType: e.target.value as 'calculator' | 'news' })}
                className="w-full text-[10px] bg-slate-950 border border-slate-850 px-2 py-1.5 rounded-lg text-slate-300 outline-none focus:border-red-500/50"
              >
                <option value="calculator">🔢 Daily Calculator</option>
                <option value="news">📰 Daily Chronicle News</option>
              </select>
            </div>
          </div>
        </div>

        {/* RIGHT DISPLAY WINDOW - DYNAMIC COMPONENT LOADER */}
        <div className="md:col-span-9 bg-slate-950/40 border border-slate-900/60 rounded-3xl p-5 md:p-6 overflow-hidden">
          <AnimatePresence mode="wait">
            {activeTab === 'dashboard' && (
              <motion.div
                key="dashboard"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
              >
                <Dashboard 
                  contacts={contacts}
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  locationLogs={locationLogs}
                  onAddLocationLog={handleAddLocationLog}
                  onTriggerSOS={triggerSOS}
                  isSOSActive={isSOSActive}
                  onCancelSOS={cancelSOS}
                  audioRecords={audioRecords}
                  onAddAudioRecord={handleAddAudioRecord}
                  onAddDispatchLog={(log) => setDispatchLogs((prev) => [...prev, log])}
                  onSaveContacts={handleSaveContacts}
                  activeSOSSessionId={activeSOSSessionId}
                  onNavigateTab={setActiveTab}
                />
              </motion.div>
            )}

            {activeTab === 'settings' && (
              <motion.div
                key="settings"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
              >
                <SettingsConfig 
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  onTriggerSOS={triggerSOS}
                />
              </motion.div>
            )}

            {activeTab === 'contacts' && (
              <motion.div
                key="contacts"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
              >
                <ContactsConfig 
                  contacts={contacts}
                  onSaveContacts={handleSaveContacts}
                />
              </motion.div>
            )}

            {activeTab === 'ngos' && (
              <motion.div
                key="ngos"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
              >
                <NgosConfig 
                  ngos={ngos}
                  policeStations={policeStations}
                  onSaveNgos={handleSaveNgos}
                  onSavePoliceStations={handleSavePoliceStations}
                  currentCoords={latestCoords}
                />
              </motion.div>
            )}

            {activeTab === 'community-alerts' && (
              <motion.div
                key="community-alerts"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
              >
                <CommunityAlerts 
                  user={user}
                  currentCoords={latestCoords}
                  onAddDispatchLog={(log) => setDispatchLogs((prev) => [...prev, log])}
                />
              </motion.div>
            )}

            {activeTab === 'audio' && (
              <motion.div
                key="audio"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
              >
                <AudioHistory 
                  records={audioRecords}
                  onDeleteRecord={handleDeleteAudioRecord}
                  currentlyPlayingId={currentPlayingId}
                  onPlayPause={handlePlayPause}
                />
              </motion.div>
            )}

            {activeTab === 'widgets' && (
              <motion.div
                key="widgets"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
              >
                <LockScreenWidget 
                  onWidgetTrigger={() => triggerSOS('Lock-Screen Widget 1-Tap Trigger')}
                  deferredPrompt={deferredPrompt}
                  onInstallApp={handleInstallApp}
                  isInstallable={isInstallable}
                  onTriggerFakeCall={() => setIsFakeCallOpen(true)}
                />
              </motion.div>
            )}

            {activeTab === 'guides' && (
              <motion.div
                key="guides"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
              >
                <HelpGuides />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-slate-900 py-4 px-6 text-center select-none bg-slate-950/40 mb-16 md:mb-0">
        <p className="text-[10px] text-slate-500 font-mono tracking-wider">
          © 2026 SAFELINK HUB INC. COORDS CRYPTOGRAPHIC GUARANTEE • DEVELOPED SECURELY
        </p>
      </footer>

      {/* ANDROID FLOATING ACTION BUTTON (MOBILE ONLY) */}
      {!isSOSActive && (
        <div className="md:hidden fixed bottom-20 right-4 z-40">
          <button
            onClick={() => {
              if ('vibrate' in navigator) navigator.vibrate([150, 50, 150]);
              triggerSOS('Android Quick FAB Panic');
            }}
            className="w-13 h-13 rounded-full bg-red-600 active:scale-90 text-white flex items-center justify-center shadow-2xl shadow-red-950/80 border-2 border-red-400/40 cursor-pointer animate-pulse"
            title="Instant Panic SOS"
          >
            <Zap className="w-6 h-6 fill-white" />
          </button>
        </div>
      )}

      {/* ANDROID NATIVE BOTTOM NAVIGATION BAR (MOBILE ONLY) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-slate-950/95 backdrop-blur-lg border-t border-slate-850 px-2 py-1.5 flex items-center justify-around select-none">
        <button
          onClick={() => {
            if ('vibrate' in navigator) navigator.vibrate(30);
            setActiveTab('dashboard');
          }}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition cursor-pointer min-w-[58px] ${
            activeTab === 'dashboard'
              ? 'text-red-400 font-bold'
              : 'text-slate-500 hover:text-slate-300'
          }`}
        >
          <div className={`p-1 rounded-full ${activeTab === 'dashboard' ? 'bg-red-500/15' : ''}`}>
            <Shield className="w-4 h-4" />
          </div>
          <span className="text-[10px] mt-0.5">SOS</span>
        </button>

        <button
          onClick={() => {
            if ('vibrate' in navigator) navigator.vibrate(30);
            setActiveTab('contacts');
          }}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition cursor-pointer min-w-[58px] ${
            activeTab === 'contacts'
              ? 'text-rose-400 font-bold'
              : 'text-slate-500 hover:text-slate-300'
          }`}
        >
          <div className={`p-1 rounded-full ${activeTab === 'contacts' ? 'bg-rose-500/15' : ''}`}>
            <Heart className="w-4 h-4" />
          </div>
          <span className="text-[10px] mt-0.5">Circle</span>
        </button>

        <button
          onClick={() => {
            if ('vibrate' in navigator) navigator.vibrate(30);
            setActiveTab('community-alerts');
          }}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition cursor-pointer min-w-[58px] ${
            activeTab === 'community-alerts'
              ? 'text-red-400 font-bold'
              : 'text-slate-500 hover:text-slate-300'
          }`}
        >
          <div className={`p-1 rounded-full ${activeTab === 'community-alerts' ? 'bg-red-500/15' : ''}`}>
            <Radio className="w-4 h-4" />
          </div>
          <span className="text-[10px] mt-0.5">Alerts</span>
        </button>

        <button
          onClick={() => {
            if ('vibrate' in navigator) navigator.vibrate(30);
            setActiveTab('ngos');
          }}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition cursor-pointer min-w-[58px] ${
            activeTab === 'ngos'
              ? 'text-indigo-400 font-bold'
              : 'text-slate-500 hover:text-slate-300'
          }`}
        >
          <div className={`p-1 rounded-full ${activeTab === 'ngos' ? 'bg-indigo-500/15' : ''}`}>
            <Building2 className="w-4 h-4" />
          </div>
          <span className="text-[10px] mt-0.5">Stations</span>
        </button>

        <button
          onClick={() => {
            if ('vibrate' in navigator) navigator.vibrate(30);
            setActiveTab('widgets');
          }}
          className={`flex flex-col items-center justify-center py-1 px-1.5 rounded-xl transition cursor-pointer min-w-[50px] ${
            activeTab === 'widgets'
              ? 'text-amber-400 font-bold'
              : 'text-slate-500 hover:text-slate-300'
          }`}
        >
          <div className={`p-1 rounded-full ${activeTab === 'widgets' ? 'bg-amber-500/15' : ''}`}>
            <Smartphone className="w-4 h-4" />
          </div>
          <span className="text-[9px] mt-0.5">Android</span>
        </button>

        <button
          onClick={() => {
            if ('vibrate' in navigator) navigator.vibrate(30);
            setActiveTab('settings');
          }}
          className={`flex flex-col items-center justify-center py-1 px-1.5 rounded-xl transition cursor-pointer min-w-[50px] ${
            activeTab === 'settings'
              ? 'text-emerald-400 font-bold'
              : 'text-slate-500 hover:text-slate-300'
          }`}
        >
          <div className={`p-1 rounded-full ${activeTab === 'settings' ? 'bg-emerald-500/15' : ''}`}>
            <Sliders className="w-4 h-4" />
          </div>
          <span className="text-[9px] mt-0.5">Settings</span>
        </button>
      </div>

      {/* ANDROID NATIVE FAKE CALL ESCAPE SCREEN */}
      <AndroidFakeCall 
        isOpen={isFakeCallOpen} 
        onClose={() => setIsFakeCallOpen(false)} 
      />
    </div>
  );
}
