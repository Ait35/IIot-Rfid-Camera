import React, { useEffect, useRef, useState } from 'react';
import JSMpeg, { type Player as JSMpegPlayer } from '@cycjimmy/jsmpeg-player';
import {
  Play,
  Square,
  RotateCcw,
  Maximize2,
  Camera,
  VideoOff,
  Loader2,
  WifiOff,
} from 'lucide-react';
import { getToken } from '../../../services/api';

export type StreamStatus = 'idle' | 'connecting' | 'streaming' | 'error';

interface CameraStreamPlayerProps {
  camId: number;
  camName: string;
  rtspUrl?: string | null;
  isOnline?: boolean;
  autoPlay?: boolean;
  minHeight?: number;
}

const STREAM_TIMEOUT_MS = 25_000;

function buildWsStreamUrl(camId: number, token: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/ip_cam/${camId}?token=${encodeURIComponent(token)}`;
}

function mapCloseReason(code?: number, reason?: string): string {
  if (reason) {
    if (reason === 'Camera not found') return 'ไม่พบกล้องหรือยังไม่ได้ตั้งค่า RTSP URL';
    if (reason === 'Stream error') return 'FFmpeg ไม่สามารถเชื่อมต่อสตรีม RTSP จากกล้องได้';
    return reason;
  }
  if (code === 1006) return 'เชื่อมต่อ WebSocket ไม่สำเร็จ (ตรวจสอบ Session หรือการเชื่อมต่อกล้อง)';
  return 'การเชื่อมต่อสตรีมกล้องถูกปิดลง';
}

/**
 * Reusable live MPEG-TS WebSocket camera player backed by JSMpeg.
 * Destroys the player & closes the WebSocket cleanly on stop or unmount
 * so the backend terminates the corresponding FFmpeg process immediately.
 */
export const CameraStreamPlayer: React.FC<CameraStreamPlayerProps> = ({
  camId,
  camName,
  rtspUrl,
  isOnline,
  autoPlay = false,
  minHeight = 260,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerRef = useRef<JSMpegPlayer | null>(null);

  const [isPlaying, setIsPlaying] = useState(autoPlay);
  const [streamAttempt, setStreamAttempt] = useState(0);
  const [status, setStatus] = useState<StreamStatus>(autoPlay && rtspUrl ? 'connecting' : 'idle');
  const [errorMsg, setErrorMsg] = useState('');

  const [prevCamKey, setPrevCamKey] = useState(`${camId}|${autoPlay}`);
  const currentCamKey = `${camId}|${autoPlay}`;
  if (currentCamKey !== prevCamKey) {
    setPrevCamKey(currentCamKey);
    setIsPlaying(autoPlay);
    setStatus(autoPlay && rtspUrl ? 'connecting' : 'idle');
    setErrorMsg('');
  }

  useEffect(() => {
    if (!isPlaying) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!rtspUrl) {
      setStatus('error');
      setErrorMsg('กล้องนี้ยังไม่ได้ตั้งค่า RTSP URL');
      setIsPlaying(false);
      return;
    }

    const token = getToken();
    if (!token) {
      setStatus('error');
      setErrorMsg('Session หมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      setIsPlaying(false);
      return;
    }

    let cancelled = false;
    let receivedFirstFrame = false;
    setStatus('connecting');
    setErrorMsg('');

    const timeoutId = window.setTimeout(() => {
      if (!cancelled && !receivedFirstFrame) {
        setStatus('error');
        setErrorMsg(`หมดเวลาเชื่อมต่อกล้อง (RTSP ไม่ตอบสนองภายใน ${STREAM_TIMEOUT_MS / 1000} วินาที)`);
        setIsPlaying(false);
      }
    }, STREAM_TIMEOUT_MS);

    class TrackedWsSource extends JSMpeg.Source.WebSocket {
      override onClose(ev?: CloseEvent) {
        super.onClose(ev);
        if (cancelled) return;
        window.clearTimeout(timeoutId);
        const closeCode = ev && 'code' in ev ? ev.code : undefined;
        const closeReason = ev && 'reason' in ev ? ev.reason : undefined;
        setStatus('error');
        setErrorMsg(mapCloseReason(closeCode, closeReason));
        setIsPlaying(false);
      }
    }

    const wsUrl = buildWsStreamUrl(camId, token);
    const player = new JSMpeg.Player(wsUrl, {
      canvas,
      audio: false,
      pauseWhenHidden: false,
      preserveDrawingBuffer: true,
      reconnectInterval: 0,
      source: TrackedWsSource,
      onSourceEstablished: () => {
        if (cancelled) return;
        receivedFirstFrame = true;
        window.clearTimeout(timeoutId);
        setStatus('streaming');
      },
      onVideoDecode: () => {
        if (cancelled || receivedFirstFrame) return;
        receivedFirstFrame = true;
        window.clearTimeout(timeoutId);
        setStatus('streaming');
      },
    });

    playerRef.current = player;

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      try {
        player.destroy();
      } catch {
        // Ignore cleanup errors if WASM/socket was mid-teardown
      }
      if (playerRef.current === player) {
        playerRef.current = null;
      }
    };
  }, [camId, rtspUrl, isPlaying, streamAttempt]);

  const handleStart = () => {
    setErrorMsg('');
    setStatus('connecting');
    setStreamAttempt((n) => n + 1);
    setIsPlaying(true);
  };

  const handleStop = () => {
    setIsPlaying(false);
    setStatus('idle');
    setErrorMsg('');
  };

  const handleSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas || status !== 'streaming') return;
    const link = document.createElement('a');
    link.download = `${camName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  return (
    <div ref={stageRef} className="camera-player-stage" style={{ minHeight: `${minHeight}px` }}>
      <canvas
        ref={canvasRef}
        className="camera-player-canvas"
        style={{ opacity: status === 'streaming' ? 1 : 0 }}
      />

      {/* Top HUD Badges */}
      <div className="camera-player-hud-top">
        {status === 'streaming' ? (
          <span className="hud-pill">
            <span className="hud-dot-pulse" />
            <span>LIVE · WebSocket MPEG1</span>
          </span>
        ) : status === 'connecting' ? (
          <span className="hud-pill">
            <Loader2 size={13} className="spin" />
            <span>กำลังเชื่อมต่อสตรีม...</span>
          </span>
        ) : (
          <span className="hud-pill">
            <span>{rtspUrl ? 'พร้อมถ่ายทอดสด' : 'ไม่มี RTSP URL'}</span>
          </span>
        )}

        {isOnline !== undefined && (
          <span className="hud-pill hud-pill-right">
            <span
              className="led"
              style={{ background: isOnline ? 'var(--green-bright)' : 'var(--red-bright)' }}
            />
            <span>{isOnline ? 'Camera Online' : 'Camera Offline'}</span>
          </span>
        )}
      </div>

      {/* Center Idle / Connecting / Error Overlay */}
      {status !== 'streaming' && (
        <div className="camera-player-placeholder">
          {status === 'connecting' ? (
            <>
              <Loader2 size={36} className="spin text-pink" />
              <p>กำลังดึงภาพสดจากกล้อง #{camId}...</p>
              <small>FFmpeg กำลังแปลงสัญญาณ RTSP ผ่าน WebSocket</small>
            </>
          ) : status === 'error' ? (
            <>
              <WifiOff size={36} style={{ color: '#f87171' }} />
              <p style={{ color: '#fecaca' }}>ไม่สามารถเล่นสตรีมได้</p>
              <small>{errorMsg}</small>
              {rtspUrl && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ marginTop: '10px' }}
                  onClick={handleStart}
                >
                  <RotateCcw size={14} />
                  <span>ลองเชื่อมต่อใหม่</span>
                </button>
              )}
            </>
          ) : !rtspUrl ? (
            <>
              <VideoOff size={36} />
              <p>ยังไม่ได้ตั้งค่า RTSP URL</p>
              <small>กรุณาระบุ RTSP URL หรือกด Probe กล้องในหน้า Manager</small>
            </>
          ) : (
            <>
              <button
                type="button"
                className="camera-big-play-btn"
                onClick={handleStart}
                title={`เปิดดูสตรีมสด ${camName}`}
              >
                <Play size={26} fill="currentColor" />
              </button>
              <p>คลิกเพื่อดูภาพสดจาก {camName}</p>
            </>
          )}
        </div>
      )}

      {/* Bottom Control Bar */}
      <div className="camera-player-controls">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {isPlaying ? (
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(239, 68, 68, 0.9)', color: '#fff' }}
              onClick={handleStop}
            >
              <Square size={13} fill="currentColor" />
              <span>หยุดสตรีม</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleStart}
              disabled={!rtspUrl}
            >
              <Play size={13} fill="currentColor" />
              <span>เริ่มดูสตรีม</span>
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {status === 'streaming' && (
            <button
              type="button"
              className="hud-icon-btn"
              onClick={handleSnapshot}
              title="บันทึกภาพหน้าจอ (PNG)"
            >
              <Camera size={15} />
            </button>
          )}
          <button
            type="button"
            className="hud-icon-btn"
            onClick={handleFullscreen}
            title="เต็มหน้าจอ (Fullscreen)"
          >
            <Maximize2 size={15} />
          </button>
        </div>
      </div>
    </div>
  );
};
