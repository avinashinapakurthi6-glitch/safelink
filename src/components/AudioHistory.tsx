import React from 'react';
import { AudioRecord } from '../types';
import { Mic, Volume2, Trash2, Download, AlertCircle, Play, Pause, Calendar, Clock, Disc } from 'lucide-react';

interface AudioHistoryProps {
  records: AudioRecord[];
  onDeleteRecord: (id: string) => void;
  currentlyPlayingId: string | null;
  onPlayPause: (record: AudioRecord) => void;
}

export default function AudioHistory({ 
  records, 
  onDeleteRecord, 
  currentlyPlayingId, 
  onPlayPause 
}: AudioHistoryProps) {

  const handleDownload = (record: AudioRecord) => {
    // Standard file download
    const link = document.createElement('a');
    link.href = record.blobUrl;
    link.download = record.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4 font-sans">
      <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-5">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-2 mb-2 font-display">
          <Mic className="w-4 h-4 text-emerald-400" />
          Blackbox Audio Log ({records.length})
        </h3>
        <p className="text-xs text-slate-400 mb-4">
          Automatic audio recordings captured during active SOS alerts, voice triggers, or gesture shaking. This audio serves as evidence and is saved locally.
        </p>

        {records.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center bg-slate-950/40 rounded-xl border border-dashed border-slate-800 p-4">
            <Disc className="w-8 h-8 text-slate-600 mb-2 animate-spin-slow" />
            <p className="text-xs font-medium text-slate-400">No Audio Logs Found</p>
            <p className="text-[10px] text-slate-600 mt-1 max-w-[240px]">
              Audio captures automatically trigger when the SOS beacon is active.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
            {records.map((record) => {
              const isPlaying = currentlyPlayingId === record.id;
              return (
                <div 
                  key={record.id}
                  className="p-3 bg-slate-950/60 border border-slate-850 hover:border-slate-800 rounded-xl transition flex items-center justify-between"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1 pr-2">
                    {/* Play Button */}
                    <button
                      onClick={() => onPlayPause(record)}
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition shrink-0 cursor-pointer ${
                        isPlaying 
                          ? 'bg-red-500/10 text-red-400 border border-red-500/30' 
                          : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20'
                      }`}
                    >
                      {isPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-red-400/20" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-emerald-400/20 translate-x-0.5" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-200 truncate">
                        {record.name}
                      </p>
                      
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-400 mt-0.5">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-2.5 h-2.5 text-slate-500" />
                          {record.timestamp}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5 text-slate-500" />
                          {record.durationSec}s duration
                        </span>
                        <span>•</span>
                        <span className="text-slate-500">
                          {record.sizeStr}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => handleDownload(record)}
                      className="p-1.5 bg-slate-900 border border-slate-850 hover:border-slate-800 rounded-lg text-slate-400 hover:text-slate-200 transition"
                      title="Download audio recording"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onDeleteRecord(record.id)}
                      className="p-1.5 bg-slate-900 border border-slate-850 hover:border-red-950 rounded-lg text-slate-500 hover:text-red-400 transition"
                      title="Delete recording"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Mic permission status advisory */}
      <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-2xl p-4 flex gap-3 items-start">
        <Volume2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <h4 className="text-xs font-bold text-slate-300">How Audio Capture Safeguards You</h4>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Recordings are encrypted inside your browser cache. In dangerous circumstances, our voice listener analyzes trigger phases like <strong className="text-red-400">"help help"</strong> to deploy immediate SOS packets and record the ambient feed concurrently.
          </p>
        </div>
      </div>
    </div>
  );
}
