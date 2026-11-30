
'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { BrowserMultiFormatReader, NotFoundException, ChecksumException, FormatException, DecodeHintType, BarcodeFormat } from '@zxing/library';
import Image from 'next/image';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { motion, AnimatePresence } from 'framer-motion';
import { Camera, Video, VideoOff, CheckCircle, QrCode, ShieldCheck, Zap, ZapOff, ZoomIn, ZoomOut, CheckCircle2, AlertCircle, CameraOff, RefreshCw, Scan, Maximize } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from './ui/alert';
import { cn } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Slider } from './ui/slider';
import { audioFeedback } from '@/lib/audio-feedback';
import { trackBadgeFrame, type BadgeLatchState } from '@/lib/badge-latch';

type ScanStatus = 'idle' | 'success' | 'error' | 'detected' | 'warning';

interface LastTimedInEmployee {
  name: string;
  profilePicture?: string;
  empNo?: string;
  employeeId: string;
  designation?: string;
  time: string;
  timeIn?: string;
  timeOut?: string;
  type?: 'in' | 'out';
  shift?: string;
  isLate?: boolean;
}

interface QrScannerProps {
  onScan: (data: string) => void;
  antiSpamActive: boolean;
  videoConstraints?: MediaTrackConstraints;
  isFullScreen?: boolean;
  lastTimedInEmployee?: LastTimedInEmployee | null;
}

function isMobileOrTablet(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isSmallScreen = window.innerWidth <= 1024;
  const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  return isMobileUA || (isSmallScreen && hasTouch);
}

/**
 * Premium QR Scanner component with HUD/Terminal interface
 */

export function QrScanner({ onScan, antiSpamActive, videoConstraints, isFullScreen, lastTimedInEmployee }: QrScannerProps) {
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean | null>(null);
  const [cameraErrorMsg, setCameraErrorMsg] = useState<string>('');
  const [isScannerActive, setIsScannerActive] = useState(false);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [lastScannedData, setLastScannedData] = useState<string>('');
  const [lastScanTime, setLastScanTimeState] = useState<number>(0);
  const lastScanTimeRef = useRef<number>(0);
  const setLastScanTime = useCallback((time: number) => {
    lastScanTimeRef.current = time;
    setLastScanTimeState(time);
  }, []);
  // The code the cooldown belongs to. Only the badge that was just read is
  // rate-limited: the next employee in the queue must scan straight away.
  const lastScannedCodeRef = useRef<string>('');
  const scanStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [scanStatus, setScanStatusState] = useState<ScanStatus>('idle');
  const setScanStatus = useCallback((status: ScanStatus) => {
    setScanStatusState(status);
  }, []);
  const [scanCountdown, setScanCountdown] = useState<number>(0);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [maxZoom, setMaxZoom] = useState(1);
  const [torchSupported, setTorchSupported] = useState(false);

  const SCAN_COOLDOWN = 1500;
  const MIN_DATA_LENGTH = 2;
  const MAX_DATA_LENGTH = 1024;

  const videoRef = useRef<HTMLVideoElement>(null);
  const codeReader = useRef<BrowserMultiFormatReader | null>(null);
  const mountedRef = useRef(true);
  const activeDeviceIdRef = useRef<string>('');
  const scanSessionRef = useRef(0);
  // A badge must leave the frame before the same code may punch again.
  const badgeLatchRef = useRef<BadgeLatchState | null>(null);

  const { toast } = useToast();

  const isValidQRData = useCallback((data: string): boolean => {
    if (!data || typeof data !== 'string') return false;
    const trimmedData = data.trim();
    if (trimmedData.length < MIN_DATA_LENGTH || trimmedData.length > MAX_DATA_LENGTH) return false;

    // Employee badges can be raw IDs, JSON, or URL payloads. Let the shared
    // employee resolver validate the contents instead of rejecting them here.
    return /[a-z0-9]/i.test(trimmedData);
  }, []);

  // Initialize the ZXing reader. Besides QR badges we also decode the 1D/2D
  // symbologies a LogicOwl gun prints (Code 128/39/93, EAN/UPC, ITF, Data
  // Matrix, PDF417, Aztec) so paper and screen barcodes both work on camera.
  useEffect(() => {
    mountedRef.current = true;
    const hints = new Map<DecodeHintType, any>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.QR_CODE,
      BarcodeFormat.DATA_MATRIX,
      BarcodeFormat.PDF_417,
      BarcodeFormat.AZTEC,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.CODE_93,
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.ITF,
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    const reader = new BrowserMultiFormatReader(hints, 100);
    // ZXing's playVideoOnLoad triggers tryPlayVideo both synchronously and via
    // 'canplay', which emits "Trying to play video that is already playing."
    (reader as any).tryPlayVideo = async (videoElement: HTMLVideoElement) => {
      if (reader.isVideoPlaying(videoElement)) return;
      try {
        await videoElement.play();
      } catch {
        // Ignore play interruptions when switching streams or pausing
      }
    };
    codeReader.current = reader;
    
    if (videoRef.current) {
      const originalPlay = videoRef.current.play;
      videoRef.current.play = function() {
        // @ts-ignore
        return originalPlay.apply(this, arguments).catch((err: any) => {
          if (
            err.name !== 'AbortError' && 
            !err.message.includes('play() request was interrupted') && 
            !err.message.includes('already playing')
          ) {
            console.warn('[Scanner] Play error caught:', err);
          }
        });
      };
    }
    
    return () => {
      if (scanStatusTimerRef.current) {
        clearTimeout(scanStatusTimerRef.current);
        scanStatusTimerRef.current = null;
      }
      codeReader.current?.reset();
      codeReader.current = null;
      mountedRef.current = false;
    };
  }, []);

  // Load Devices - with improved fallback chain
  const initCamera = useCallback(async () => {
    if (!codeReader.current) return;
    
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setHasCameraPermission(false);
      setCameraErrorMsg('Browser does not support camera access or it is disabled.');
      return;
    }

    setHasCameraPermission(null);
    setCameraErrorMsg('');

    let stream: MediaStream | null = null;
    const isMobileInit = isMobileOrTablet();

    try {
      // Step 1: Request access to probe permissions
      stream = await navigator.mediaDevices.getUserMedia({ 
        video: isMobileInit ? { facingMode: { ideal: 'user' } } : true 
      });

      if (!mountedRef.current) return;

      if (stream) {
        stream.getTracks().forEach(track => track.stop());
        setHasCameraPermission(true);

        const reader = codeReader.current;
        if (!reader) return;
        const videoInputDevices = await reader.listVideoInputDevices();
        setVideoDevices(videoInputDevices);

        if (videoInputDevices.length > 0) {
          // Robust selection: find 'front' or 'user' for kiosks
          const preferred = videoInputDevices.find(d =>
            /front|user|integrated|facing/i.test(d.label)
          ) || videoInputDevices[0];

          console.log(`[Scanner] Initializing with: ${preferred.label}`);
          setSelectedDeviceId(preferred.deviceId);
        } else {
          setSelectedDeviceId('__facingMode_user__');
        }
      }
    } catch (err: any) {
      console.error('[Scanner] Init failed:', err);
      setHasCameraPermission(false);
      setCameraErrorMsg(err?.name === 'NotAllowedError' ? "Camera access was denied." : "System could not initialize the camera hardware.");
    }
  }, []);

  useEffect(() => {
    if (isScannerActive && hasCameraPermission === null) {
      initCamera();
    }
  }, [isScannerActive, hasCameraPermission, initCamera]);

  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  const handleScanResult = useCallback((result: any) => {
    if (!result) return;
    const scannedData = result.getText().trim();
    const now = Date.now();

    // Only the same code is rate-limited. Gating the whole scanner on its own
    // status used to swallow the next employee's badge while the previous one
    // was still flashing on screen.
    if (lastScannedCodeRef.current === scannedData && now - lastScanTimeRef.current < SCAN_COOLDOWN) return;

    if (!isValidQRData(scannedData)) {
      setScanStatus('error');
      audioFeedback.playError();
      if (scanStatusTimerRef.current) clearTimeout(scanStatusTimerRef.current);
      scanStatusTimerRef.current = setTimeout(() => {
        scanStatusTimerRef.current = null;
        setScanStatus('idle');
      }, 1000);
      return;
    }

    lastScannedCodeRef.current = scannedData;
    setScanStatus('success');
    setLastScannedData(scannedData);
    setLastScanTime(now);
    
    // Premium Sensory Feedback
    audioFeedback.playSuccess();
    if ('vibrate' in navigator) {
      try { navigator.vibrate([100, 50, 100]); } catch (e) {}
    }

    // Immediate callback
    // Arm the latch so the same badge cannot punch again while it stays in view.
    badgeLatchRef.current = { code: scannedData, lastSeenAt: Date.now() };
    onScanRef.current(scannedData);
    
    // Quick reset so the next scan is visible immediately
    if (scanStatusTimerRef.current) clearTimeout(scanStatusTimerRef.current);
    scanStatusTimerRef.current = setTimeout(() => {
      scanStatusTimerRef.current = null;
      setScanStatus('idle');
    }, 1500);
  }, [isValidQRData, setScanStatus, setLastScanTime]);


  const stopVideoElement = useCallback((video: HTMLVideoElement | null) => {
    if (!video) return;
    try {
      video.pause();
    } catch {
      // Ignore pause errors on unmounted elements
    }
    if (video.srcObject) {
      const oldStream = video.srcObject as MediaStream;
      oldStream.getTracks().forEach(track => track.stop());
      video.srcObject = null;
    }
  }, []);

  // Start Scanning with fallback chain and auto-recovery
  const startScanning = useCallback(async (deviceId: string) => {
    if (!codeReader.current || !videoRef.current) return;

    const sessionId = ++scanSessionRef.current;

    if (activeDeviceIdRef.current === deviceId) {
      console.debug('[Scanner] Already scanning with device:', deviceId);
      return;
    }

    // Reset existing ZXing session and stream before starting a new one
    codeReader.current.reset();
    activeDeviceIdRef.current = '';

    // Ensure video element is fully paused and cleared before proceeding
    stopVideoElement(videoRef.current);

    if (sessionId !== scanSessionRef.current || !mountedRef.current) {
      return;
    }

    const isMobile = isMobileOrTablet();
    let capabilitiesRead = false;
    let errorCount = 0;
    const MAX_FRAME_ERRORS = 10;
    
    const onFrame = (result: any, error: any) => {
      // One badge, one punch: feed every frame — including the empty ones — to
      // the time-based latch, so a badge left in front of the lens is released
      // by elapsed time rather than by how many frames the decoder managed.
      const decoded = result ? result.getText().trim() : null;
      const badgeLatch = trackBadgeFrame(badgeLatchRef.current, { code: decoded, now: Date.now() });
      badgeLatchRef.current = badgeLatch.state;
      if (error && !(error instanceof NotFoundException)) {
        // Only log critical errors
        if (!(error instanceof ChecksumException) && !(error instanceof FormatException)) {
          console.debug('[Scanner] Frame decode error:', error);
          errorCount++;
          
          // Self-healing: if too many critical errors, restart scanner
          if (errorCount > MAX_FRAME_ERRORS) {
            console.error('[Scanner] Too many critical errors, triggering auto-restart...');
            errorCount = 0;
            setIsScannerActive(false);
            setTimeout(() => setIsScannerActive(true), 1000);
          }
        }
      } else {
        errorCount = 0; // Reset on successful frame read (even if no QR found)
        
      }

        if (result) {
          // Read capabilities only once per successful stream start
          if (!capabilitiesRead && videoRef.current?.srcObject instanceof MediaStream) {
          const track = (videoRef.current.srcObject as MediaStream).getVideoTracks()[0];
          if (track) {
            const caps = track.getCapabilities() as any;
            setTorchSupported(!!caps.torch);
            if (caps.zoom) setMaxZoom(caps.zoom.max || 1);
            capabilitiesRead = true;
          }
        }
        if (!badgeLatch.latched) handleScanResult(result);
      }
    };

    // Build a list of constraint attempts - Ultra High Resolution for professional Kiosk hardware
    const attempts: MediaStreamConstraints[] = [];
    const highResConstraints = {
      video: {
        facingMode: 'environment',
        width: { ideal: 1920, min: 1280 },
        height: { ideal: 1080, min: 720 },
        frameRate: { ideal: 60, min: 30 },
        aspectRatio: { ideal: 1.7777777778 },
        // Optimization for kiosk hardware
        exposureMode: 'continuous',
        focusMode: 'continuous',
        whiteBalanceMode: 'continuous'
      }
    };

    if (deviceId && deviceId !== '__facingMode_user__') {
      attempts.push({ video: { ...highResConstraints.video, deviceId: { exact: deviceId } } as any });
      attempts.push({ video: { deviceId: { ideal: deviceId } } });
    }
    
    if (isMobile) {
      // For tablets, we prefer the 'user' facing camera for kiosks
      attempts.push({ video: { ...highResConstraints.video, facingMode: 'user' } as any });
    }
    attempts.push({ video: true });

    for (const constraints of attempts) {
      if (sessionId !== scanSessionRef.current || !mountedRef.current || !videoRef.current) {
        return;
      }
      stopVideoElement(videoRef.current);
      try {
        console.log('[Scanner] Attempting constraints:', JSON.stringify(constraints));
        await codeReader.current.decodeFromConstraints(constraints, videoRef.current, onFrame);
        if (sessionId !== scanSessionRef.current || !mountedRef.current) {
          codeReader.current?.reset();
          stopVideoElement(videoRef.current);
          return;
        }
        activeDeviceIdRef.current = deviceId;
        setHasCameraPermission(true);
        console.log('[Scanner] Started successfully.');
        return;
      } catch (err: any) {
        console.debug('[Scanner] Attempt failed:', err?.message);
        await new Promise(r => setTimeout(r, 300));
      }
    }

    if (sessionId !== scanSessionRef.current || !mountedRef.current) {
      return;
    }

    setHasCameraPermission(false);
    setCameraErrorMsg('Failed to start camera. Please ensure it is not used by another app.');
  }, [handleScanResult, stopVideoElement]);


  // Effect to manage scanning state
  useEffect(() => {
    const currentVideo = videoRef.current;
    if (isScannerActive && selectedDeviceId) {
      startScanning(selectedDeviceId);
    } else {
      scanSessionRef.current += 1;
      codeReader.current?.reset();
      activeDeviceIdRef.current = '';
      stopVideoElement(currentVideo);
    }
    return () => {
      scanSessionRef.current += 1;
      codeReader.current?.reset();
      activeDeviceIdRef.current = '';
      stopVideoElement(currentVideo);
    }
  }, [isScannerActive, selectedDeviceId, startScanning, stopVideoElement]);

  const toggleTorch = async () => {
    const track = videoRef.current?.srcObject instanceof MediaStream
      ? (videoRef.current.srcObject as MediaStream).getVideoTracks()[0]
      : null;

    if (track && torchSupported) {
      try {
        const newStatus = !torchEnabled;
        // @ts-ignore
        await track.applyConstraints({ advanced: [{ torch: newStatus }] });
        setTorchEnabled(newStatus);
      } catch (e) {
        console.error("Failed to toggle torch", e);
        toast({ title: "Error", description: "Flashlight control failed." });
      }
    }
  };

  const handleZoom = async (value: number[]) => {
    const newZoom = value[0];
    setZoomLevel(newZoom);
    const track = videoRef.current?.srcObject instanceof MediaStream
      ? (videoRef.current.srcObject as MediaStream).getVideoTracks()[0]
      : null;

    if (track) {
      try {
        // @ts-ignore
        await track.applyConstraints({ advanced: [{ zoom: newZoom }] });
      } catch (e) {
        console.error("Zoom failed", e);
      }
    }
  };

  return (
    <Card className={cn(
      "h-full flex flex-col overflow-hidden transition-all duration-500",
      isFullScreen
        ? "bg-black border-none shadow-none rounded-none"
        : "rounded-2xl border-border/70 bg-card shadow-card"
    )}>
      {!isFullScreen && (
        <CardHeader className="border-b border-border/70 bg-muted/30 px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-card ring-1 ring-border/70">
                <Image src="/ymp_logo_blue.png" alt="YMP Logo" fill className="object-contain p-1.5" />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold leading-none text-foreground">QR / Barcode Scanner</p>
                <p className="mt-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  <span className={cn('h-1.5 w-1.5 rounded-full', isScannerActive ? 'bg-success' : 'bg-muted-foreground/40')} />
                  {isScannerActive ? 'Camera live' : 'Camera paused'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {videoDevices.length > 1 && (
                <Select onValueChange={setSelectedDeviceId} value={selectedDeviceId}>
                  <SelectTrigger className="h-8 w-[130px] rounded-lg border-border/70 bg-card text-[11px] font-semibold text-foreground sm:w-[150px]">
                    <SelectValue placeholder="Select camera" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {videoDevices.map(device => (
                      <SelectItem key={device.deviceId} value={device.deviceId} className="text-[11px] font-semibold">
                        {device.label || `Camera ${device.deviceId.substring(0, 5)}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Button
                size="icon"
                variant="outline"
                onClick={() => setIsScannerActive(!isScannerActive)}
                className="h-8 w-8 rounded-lg"
              >
                {isScannerActive ? <VideoOff className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
              </Button>
            </div>
          </div>
        </CardHeader>
      )}

      <CardContent className={cn(
        "p-0 relative flex-1 overflow-hidden",
        isFullScreen ? "bg-transparent" : "bg-[#050608]"
      )}>
        <div className="relative w-full h-full flex items-center justify-center">
          <motion.div 
            className="relative w-full h-full overflow-hidden"
            animate={scanStatus === 'error' ? { x: [-4, 4, -4, 4, 0] } : {}}
            transition={{ duration: 0.4 }}
          >
            <video
              ref={videoRef}
              className={cn(
                "w-full h-full object-cover transition-all duration-700",
                scanStatus === 'success' ? 'scale-[1.03] brightness-125 saturate-150' : 'scale-100',
                !isScannerActive && "filter blur-2xl opacity-20 grayscale",
                isFullScreen && "brightness-[1.15] contrast-[1.1]"
              )}
              muted
            />

            <DigitalNoise />

            {/* Idle hint */}
            {isFullScreen && scanStatus === 'idle' && (
              <div className="pointer-events-none absolute inset-x-0 top-5 z-20 flex justify-center">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/45 px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/70 backdrop-blur-md">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  </span>
                  Ready to scan
                </span>
              </div>
            )}

            {/* Clean Overlay (No CRT effects) */}
            {isFullScreen && (
              <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
                <div className="absolute inset-0 shadow-[inset_0_0_100px_rgba(0,0,0,0.4)]" />
              </div>
            )}

            {/* Premium Flash Effect */}
            <AnimatePresence>
              {scanStatus === 'success' && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: [0, 0.8, 0] }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.6 }}
                  className="absolute inset-0 bg-white z-20 pointer-events-none mix-blend-overlay"
                />
              )}
            </AnimatePresence>

            {/* Main Scanner Frame Overlay */}
            <div className="absolute inset-0 flex items-center justify-center">
              {/* Outer Glass Ring */}
              <div className={cn(
                "relative w-[90%] h-[90%] max-w-[85vh] max-h-[85vh] border transition-all duration-700 ease-out rounded-[5rem] overflow-hidden backdrop-blur-[2px]",
                scanStatus === 'idle' && "border-white/30 bg-white/[0.02] shadow-[inset_0_0_100px_rgba(255,255,255,0.05)]",
                scanStatus === 'success' && "border-emerald-400 bg-emerald-400/15 scale-95 shadow-[0_0_200px_rgba(16,185,129,0.5)]",
                scanStatus === 'error' && "border-red-400 bg-red-400/15 scale-95 shadow-[0_0_200px_rgba(239,68,68,0.5)]",
                scanStatus === 'detected' && "border-info bg-info/15"
              )}>
                {/* Minimalist Overlay */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  {/* Scanning Intensity Bar */}
                  <div className="absolute bottom-6 left-1/2 -translate-x-1/2 w-48 h-1 bg-white/10 rounded-full overflow-hidden">
                    <motion.div
                      animate={{ width: ['0%', '100%'] }}
                      transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                      className="h-full bg-emerald-500/50"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none px-6">
              <AnimatePresence>
                {scanStatus !== 'idle' && (
                  <motion.div
                    initial={{ scale: 0.8, opacity: 0, y: 20 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 1.1, opacity: 0, y: -20 }}
                    className={cn(
                      "flex flex-col items-center gap-6 px-12 py-10 rounded-[3rem] shadow-[0_40px_100px_rgba(0,0,0,0.5)] backdrop-blur-3xl border transition-colors duration-500",
                      scanStatus === 'success' 
                        ? "bg-emerald-500/10 border-emerald-400/30 shadow-emerald-500/20" 
                        : scanStatus === 'detected'
                        ? "bg-info/10 border-info/30 shadow-info/20"
                        : "bg-red-500/10 border-red-400/30 shadow-red-500/20"
                    )}
                  >
                    <div className="relative flex flex-col items-center justify-center">
                      {/* Pulsing Outer Ring */}
                      <motion.div 
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: [1, 1.4], opacity: [0.5, 0] }}
                        transition={{ repeat: Infinity, duration: 1.5, ease: "easeOut" }}
                        className={cn(
                          "absolute inset-0 rounded-full border-2",
                          scanStatus === 'success' ? "border-emerald-500" : scanStatus === 'detected' ? "border-info" : "border-red-500"
                        )}
                      />
                      
                      <motion.div 
                        key={scanStatus === 'detected' ? scanCountdown : scanStatus}
                        initial={{ rotate: -90, scale: 0 }}
                        animate={{ rotate: 0, scale: 1 }}
                        transition={{ type: "spring", stiffness: 260, damping: 20 }}
                        className={cn(
                          "relative z-10 p-6 rounded-full flex items-center justify-center min-w-[6rem] min-h-[6rem]",
                          scanStatus === 'success' ? "bg-emerald-500 shadow-[0_0_40px_rgba(16,185,129,0.5)]" : 
                          scanStatus === 'detected' ? "bg-info/100 shadow-[0_0_40px_rgba(59,130,246,0.5)]" : 
                          "bg-red-500 shadow-[0_0_40px_rgba(239,68,68,0.5)]"
                        )}
                      >
                        {scanStatus === 'success' ? (
                          <CheckCircle2 className="h-12 w-12 text-white" />
                        ) : scanStatus === 'detected' ? (
                          <span className="text-4xl font-bold text-white tracking-tighter">{scanCountdown}</span>
                        ) : (
                          <AlertCircle className="h-12 w-12 text-white" />
                        )}
                      </motion.div>

                      {scanStatus === 'detected' && (
                        <motion.div 
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="absolute -bottom-10 whitespace-nowrap text-info/80 font-medium text-sm tracking-widest uppercase"
                        >
                          Scanning...
                        </motion.div>
                      )}
                    </div>

                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Camera controls dock */}
            <div className="absolute bottom-5 right-5 z-30 flex items-center gap-1.5 rounded-2xl border border-white/10 bg-black/55 p-1.5 shadow-2xl backdrop-blur-2xl">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsScannerActive(!isScannerActive)}
                className={cn(
                  'h-9 gap-2 rounded-xl px-3 text-[11px] font-semibold transition-all duration-300',
                  isScannerActive
                    ? 'text-white/75 hover:bg-white/10 hover:text-white'
                    : 'bg-primary text-primary-foreground shadow-lg shadow-primary/30 hover:bg-primary/90'
                )}
              >
                {isScannerActive ? <VideoOff className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
                {isScannerActive ? 'Pause' : 'Resume'}
              </Button>

              {hasCameraPermission && isScannerActive && torchSupported && (
                <Button
                  size="icon"
                  variant="ghost"
                  title={torchEnabled ? 'Turn flashlight off' : 'Turn flashlight on'}
                  className={cn(
                    'h-9 w-9 rounded-xl transition-all duration-300',
                    torchEnabled
                      ? 'bg-amber-400 text-slate-900 hover:bg-amber-300'
                      : 'text-white/75 hover:bg-white/10 hover:text-white'
                  )}
                  onClick={toggleTorch}
                >
                  {torchEnabled ? <Zap className="h-4 w-4 fill-current" /> : <ZapOff className="h-4 w-4" />}
                </Button>
              )}
            </div>

            {/* Permissions Screen */}
            {isScannerActive && hasCameraPermission === false && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-black/85 p-8 text-center backdrop-blur-xl"
              >
                <div className="grid h-20 w-20 place-items-center rounded-3xl bg-red-500/10 ring-1 ring-red-500/25">
                  <CameraOff className="h-9 w-9 text-red-400" />
                </div>
                <div>
                  <p className="text-base font-semibold text-white">Camera access required</p>
                  <p className="mt-1 max-w-[260px] text-[12px] leading-relaxed text-white/50">
                    Allow camera access to start scanning employee QR codes.
                  </p>
                </div>
                <Button
                  className="h-10 gap-2 rounded-xl bg-primary px-4 text-[12px] font-semibold text-primary-foreground shadow-lg shadow-primary/25 hover:bg-primary/90"
                  onClick={initCamera}
                >
                  <RefreshCw className="h-4 w-4" /> Enable camera
                </Button>
              </motion.div>
            )}

            {/* Paused / Kiosk Standby State Overlay */}
            {!isScannerActive && (
              isFullScreen ? (
                <div className="absolute inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-slate-950 p-6 text-center transition-all duration-700">
                  <img
                    src="/kiosk-attendance-bg.jpg"
                    alt=""
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/60 to-slate-950/85" />

                  <div className="relative z-10 flex w-full max-w-md flex-col items-center">
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={lastTimedInEmployee ? `${lastTimedInEmployee.employeeId}-${lastTimedInEmployee.type || 'in'}-${lastTimedInEmployee.time}` : 'standby'}
                        initial={{ opacity: 0, scale: 0.95, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.97, y: -8 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                        className="w-full"
                      >
                        {lastTimedInEmployee ? (
                          <div className="flex w-full flex-col items-center gap-4 rounded-[2rem] border border-cyan-400/25 bg-slate-950/65 p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
                            <div className="flex w-full items-center justify-between">
                              <div className="grid h-9 w-9 place-items-center rounded-xl border border-cyan-400/25 bg-white/95 p-1 shadow-sm">
                                <img src="/ymp_logo_blue.png" alt="YMP Logo" className="h-7 w-7 object-contain" />
                              </div>
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest',
                                  lastTimedInEmployee.type === 'out'
                                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                                    : lastTimedInEmployee.isLate
                                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                                      : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                                )}
                              >
                                <span
                                  className={cn(
                                    'h-2 w-2 rounded-full animate-pulse',
                                    lastTimedInEmployee.type === 'out'
                                      ? 'bg-sky-400'
                                      : lastTimedInEmployee.isLate
                                        ? 'bg-amber-400'
                                        : 'bg-emerald-400'
                                  )}
                                />
                                {lastTimedInEmployee.type === 'out'
                                  ? 'Last Time Out'
                                  : `Last Time In${lastTimedInEmployee.isLate ? ' • Late' : ''}`}
                              </span>
                            </div>

                            <p
                              className={cn(
                                'text-xs font-extrabold uppercase tracking-[0.28em]',
                                lastTimedInEmployee.type === 'out'
                                  ? 'text-sky-300'
                                  : lastTimedInEmployee.isLate
                                    ? 'text-amber-300'
                                    : 'text-emerald-300'
                              )}
                            >
                              {lastTimedInEmployee.type === 'out' ? 'GOODBYE' : 'WELCOME'}
                            </p>

                            <div className="relative">
                              <div
                                className={cn(
                                  'absolute -inset-2 rounded-full blur-xl opacity-45',
                                  lastTimedInEmployee.type === 'out'
                                    ? 'bg-sky-400'
                                    : lastTimedInEmployee.isLate
                                      ? 'bg-amber-400'
                                      : 'bg-cyan-400'
                                )}
                              />
                              {lastTimedInEmployee.profilePicture ? (
                                <img
                                  src={lastTimedInEmployee.profilePicture}
                                  alt={lastTimedInEmployee.name}
                                  className={cn(
                                    'relative h-44 w-44 rounded-full border-4 object-cover shadow-2xl sm:h-52 sm:w-52',
                                    lastTimedInEmployee.type === 'out'
                                      ? 'border-sky-400/70'
                                      : lastTimedInEmployee.isLate
                                        ? 'border-amber-400/70'
                                        : 'border-cyan-400/70'
                                  )}
                                />
                              ) : (
                                <div
                                  className={cn(
                                    'relative flex h-44 w-44 items-center justify-center rounded-full border-4 bg-gradient-to-br from-slate-800 to-slate-900 text-6xl font-bold text-white shadow-2xl sm:h-52 sm:w-52',
                                    lastTimedInEmployee.type === 'out'
                                      ? 'border-sky-400/70'
                                      : lastTimedInEmployee.isLate
                                        ? 'border-amber-400/70'
                                        : 'border-cyan-400/70'
                                  )}
                                >
                                  {lastTimedInEmployee.name.charAt(0).toUpperCase()}
                                </div>
                              )}
                            </div>

                            <div className="space-y-1.5">
                              <h3 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                                {lastTimedInEmployee.name}
                              </h3>
                              <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-wider">
                                <span className="rounded-full border border-white/15 bg-white/10 px-3 py-0.5 text-slate-200">
                                  {lastTimedInEmployee.empNo ? `Emp. No. ${lastTimedInEmployee.empNo}` : lastTimedInEmployee.employeeId}
                                </span>
                                {lastTimedInEmployee.designation && (
                                  <span className="rounded-full border border-cyan-400/25 bg-cyan-500/15 px-3 py-0.5 text-cyan-200">
                                    {lastTimedInEmployee.designation}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="grid w-full grid-cols-3 gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 text-left">
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                                  Time In
                                </p>
                                <p className="mt-0.5 font-mono text-base font-bold text-emerald-300 sm:text-lg">
                                  {lastTimedInEmployee.timeIn || (lastTimedInEmployee.type !== 'out' ? lastTimedInEmployee.time : '—')}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                                  Time Out
                                </p>
                                <p className="mt-0.5 font-mono text-base font-bold text-sky-300 sm:text-lg">
                                  {lastTimedInEmployee.timeOut || (lastTimedInEmployee.type === 'out' ? lastTimedInEmployee.time : '—')}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                                  Shift
                                </p>
                                <p className="mt-0.5 truncate text-sm font-semibold text-cyan-200">
                                  {lastTimedInEmployee.shift || 'Regular'}
                                </p>
                              </div>
                            </div>

                            <div className="flex w-full items-center justify-center pt-1">
                              <span className="text-[11px] font-medium text-slate-300/80">
                                Live • Ready for next scan
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="flex w-full flex-col items-center gap-5 rounded-[2rem] border border-cyan-400/20 bg-slate-950/60 p-8 shadow-[0_24px_80px_rgba(0,0,0,0.6)] backdrop-blur-2xl">
                            <div className="grid h-24 w-24 place-items-center rounded-3xl border border-cyan-400/30 bg-white/95 p-3 shadow-[0_0_30px_rgba(34,211,238,0.25)]">
                              <img src="/ymp_logo_blue.png" alt="YMP Logo" className="h-16 w-16 object-contain" />
                            </div>
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-300/90">
                                Time In • Time Out
                              </p>
                              <h3 className="text-xl font-bold tracking-tight text-white">
                                Digital Attendance Terminal
                              </h3>
                              <p className="text-[12px] leading-relaxed text-slate-300/80">
                                Scan your employee badge to record attendance
                              </p>
                            </div>
                            <Button
                              className="h-10 gap-2 rounded-xl bg-cyan-500 px-5 text-[12px] font-semibold text-slate-950 shadow-lg shadow-cyan-500/25 hover:bg-cyan-400"
                              onClick={() => setIsScannerActive(true)}
                            >
                              <RefreshCw className="h-4 w-4" /> Resume scanning
                            </Button>
                          </div>
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </div>
              ) : (
                <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-black/80 p-8 text-center backdrop-blur-2xl transition-all duration-700">
                  <div className="grid h-20 w-20 place-items-center rounded-3xl bg-white/5 ring-1 ring-white/10">
                    <Scan className="h-9 w-9 animate-pulse text-white/40" />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-white">Camera paused</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-white/50">
                      The LogicOwl barcode scanner is still live — scan a badge, or resume the camera for QR codes.
                    </p>
                  </div>
                  <Button
                    className="h-10 gap-2 rounded-xl bg-primary px-4 text-[12px] font-semibold text-primary-foreground shadow-lg shadow-primary/25 hover:bg-primary/90"
                    onClick={() => setIsScannerActive(true)}
                  >
                    <RefreshCw className="h-4 w-4" /> Resume scanning
                  </Button>
                </div>
              )
            )}
          </motion.div>
        </div>

        {/* Floating Zoom Controls - Kiosk Optimized */}
        {hasCameraPermission && isScannerActive && maxZoom > 1 && (
          <div className="absolute bottom-5 left-5 z-20 hidden w-full max-w-[320px] sm:block">
            <div className="bg-black/60 backdrop-blur-3xl p-5 rounded-[2.5rem] border border-white/10 flex items-center gap-6 shadow-[0_40px_80px_rgba(0,0,0,0.4)]">
              <ZoomOut className="h-6 w-6 text-white/40" />
              <Slider
                value={[zoomLevel]}
                min={1}
                max={Math.min(maxZoom, 5)}
                step={0.1}
                onValueChange={handleZoom}
                className="flex-1"
              />
              <ZoomIn className="h-6 w-6 text-white/40" />

            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// --- Cyber-HUD Helper Components ---

function DigitalNoise() {
  return (
    <div className="absolute inset-0 pointer-events-none z-0 opacity-[0.03]">
      <svg width="100%" height="100%">
        <filter id="noiseFilter">
          <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#noiseFilter)" />
      </svg>
    </div>
  );
}


