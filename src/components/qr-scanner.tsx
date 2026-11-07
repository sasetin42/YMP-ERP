
'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { BrowserQRCodeReader, NotFoundException, ChecksumException, FormatException, DecodeHintType, BarcodeFormat } from '@zxing/library';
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

type ScanStatus = 'idle' | 'success' | 'error' | 'detected' | 'warning';

interface QrScannerProps {
  onScan: (data: string) => void;
  antiSpamActive: boolean;
  videoConstraints?: MediaTrackConstraints;
  isFullScreen?: boolean;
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

export function QrScanner({ onScan, antiSpamActive, videoConstraints, isFullScreen }: QrScannerProps) {
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean | null>(null);
  const [cameraErrorMsg, setCameraErrorMsg] = useState<string>('');
  const [isScannerActive, setIsScannerActive] = useState(true);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [lastScannedData, setLastScannedData] = useState<string>('');
  const [lastScanTime, setLastScanTimeState] = useState<number>(0);
  const lastScanTimeRef = useRef<number>(0);
  const setLastScanTime = useCallback((time: number) => {
    lastScanTimeRef.current = time;
    setLastScanTimeState(time);
  }, []);
  const [scanStatus, setScanStatusState] = useState<ScanStatus>('idle');
  const scanStatusRef = useRef<ScanStatus>('idle');
  const setScanStatus = useCallback((status: ScanStatus) => {
    scanStatusRef.current = status;
    setScanStatusState(status);
  }, []);
  const [scanCountdown, setScanCountdown] = useState<number>(0);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [maxZoom, setMaxZoom] = useState(1);
  const [torchSupported, setTorchSupported] = useState(false);

  const SCAN_COOLDOWN = 0;
  const MIN_DATA_LENGTH = 3;
  const MAX_DATA_LENGTH = 50;

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<any>(null);
  const codeReader = useRef<BrowserQRCodeReader | null>(null);
  const mountedRef = useRef(true);
  const activeDeviceIdRef = useRef<string>('');

  const { toast } = useToast();

  const isValidQRData = useCallback((data: string): boolean => {
    if (!data || typeof data !== 'string') return false;
    const trimmedData = data.trim();
    if (trimmedData.length < MIN_DATA_LENGTH || trimmedData.length > MAX_DATA_LENGTH) return false;

    // Allow standard alphanumeric and common symbols for IDs
    const validPattern = /^[a-zA-Z0-9_-]+$/;
    if (!validPattern.test(trimmedData)) return false;

    const invalidPatterns = [
      /^https?:\/\//i, /^www\./i, /^mailto:/i, /^tel:/i, /^sms:/i,
    ];
    return !invalidPatterns.some(p => p.test(trimmedData));
  }, []);

  // Initialize ZXing Reader with high-precision hints
  useEffect(() => {
    mountedRef.current = true;
    codeReader.current = new BrowserQRCodeReader(100);
    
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
    initCamera();
  }, [initCamera]);

  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  const handleScanResult = useCallback((result: any) => {
    if (!result) return;
    const scannedData = result.getText().trim();
    const now = Date.now();
    
    if (scanStatusRef.current !== 'idle') return;

    // Cooldown check for multi-scan prevention
    if (now - lastScanTimeRef.current < SCAN_COOLDOWN) return;

    if (!isValidQRData(scannedData)) {
      setScanStatus('error');
      audioFeedback.playError();
      setTimeout(() => setScanStatus('idle'), 1000);
      return;
    }

    setScanStatus('success');
    setLastScannedData(scannedData);
    setLastScanTime(Date.now());
    
    // Premium Sensory Feedback
    audioFeedback.playSuccess();
    if ('vibrate' in navigator) {
      try { navigator.vibrate([100, 50, 100]); } catch (e) {}
    }

    // Immediate callback
    onScanRef.current(scannedData);
    
    // Quick reset to allow fast consecutive scans
    setTimeout(() => setScanStatus('idle'), 800);
  }, [isValidQRData, setScanStatus, setLastScanTime]);


  // Start Scanning with fallback chain and auto-recovery
  const startScanning = useCallback(async (deviceId: string) => {
    if (!codeReader.current || !videoRef.current) return;

    // Always stop existing stream first to prevent "already playing" error
    if (controlsRef.current) {
      try {
        await controlsRef.current.stop();
        controlsRef.current = null;
        activeDeviceIdRef.current = '';
      } catch (e) {
        console.debug('[Scanner] Error stopping previous controls:', e);
      }
    }

    // Ensure video element is fully stopped before proceeding
    if (videoRef.current.srcObject) {
      const oldStream = videoRef.current.srcObject as MediaStream;
      oldStream.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }

    if (activeDeviceIdRef.current === deviceId) {
      console.debug('[Scanner] Already scanning with device:', deviceId);
      return;
    }

    const isMobile = isMobileOrTablet();
    let capabilitiesRead = false;
    let errorCount = 0;
    const MAX_FRAME_ERRORS = 10;
    
    const onFrame = (result: any, error: any) => {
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
        handleScanResult(result);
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
      try {
        console.log('[Scanner] Attempting constraints:', JSON.stringify(constraints));
        const controls = await codeReader.current.decodeFromConstraints(constraints, videoRef.current, onFrame);
        controlsRef.current = controls;
        activeDeviceIdRef.current = deviceId;
        setHasCameraPermission(true);
        console.log('[Scanner] Started successfully.');
        return;
      } catch (err: any) {
        console.debug('[Scanner] Attempt failed:', err?.message);
        await new Promise(r => setTimeout(r, 300));
      }
    }

    setHasCameraPermission(false);
    setCameraErrorMsg('Failed to start camera. Please ensure it is not used by another app.');
  }, [handleScanResult]);


  // Effect to manage scanning state
  useEffect(() => {
    const currentVideo = videoRef.current;
    if (isScannerActive && selectedDeviceId) {
      startScanning(selectedDeviceId);
    } else {
      if (controlsRef.current) {
        controlsRef.current.stop();
        controlsRef.current = null;
        activeDeviceIdRef.current = '';
      }
    }
    return () => {
      if (controlsRef.current) {
        controlsRef.current.stop();
        controlsRef.current = null;
        activeDeviceIdRef.current = '';
      }
      if (currentVideo && currentVideo.srcObject) {
        const stream = currentVideo.srcObject as MediaStream;
        stream.getTracks().forEach(track => track.stop());
        currentVideo.srcObject = null;
      }
    }
  }, [isScannerActive, selectedDeviceId, startScanning]);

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
                <p className="text-[13px] font-semibold leading-none text-foreground">QR Scanner</p>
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
                {/* Glass Corner Brackets */}
                <div className={cn(
                  "absolute top-0 left-0 w-16 h-16 border-t-[6px] border-l-[6px] rounded-tl-3xl transition-colors duration-300",
                  scanStatus === 'success' ? "border-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.7)]" :
                  scanStatus === 'warning' ? "border-amber-500 shadow-[0_0_20px_rgba(245,158,11,0.7)]" :
                  scanStatus === 'error' ? "border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.7)]" :
                  scanStatus === 'detected' ? "border-primary shadow-[0_0_20px_rgba(var(--primary),0.7)]" : "border-white/50 shadow-[0_0_15px_rgba(255,255,255,0.2)]"
                )} />
                <div className={cn(
                  "absolute top-0 right-0 w-16 h-16 border-t-[6px] border-r-[6px] rounded-tr-3xl transition-colors duration-300",
                  scanStatus === 'success' ? "border-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.7)]" :
                  scanStatus === 'warning' ? "border-amber-500 shadow-[0_0_20px_rgba(245,158,11,0.7)]" :
                  scanStatus === 'error' ? "border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.7)]" :
                  scanStatus === 'detected' ? "border-primary shadow-[0_0_20px_rgba(var(--primary),0.7)]" : "border-white/50 shadow-[0_0_15px_rgba(255,255,255,0.2)]"
                )} />
                <div className={cn(
                  "absolute bottom-0 left-0 w-16 h-16 border-b-[6px] border-l-[6px] rounded-bl-3xl transition-colors duration-300",
                  scanStatus === 'success' ? "border-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.7)]" :
                  scanStatus === 'warning' ? "border-amber-500 shadow-[0_0_20px_rgba(245,158,11,0.7)]" :
                  scanStatus === 'error' ? "border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.7)]" :
                  scanStatus === 'detected' ? "border-primary shadow-[0_0_20px_rgba(var(--primary),0.7)]" : "border-white/50 shadow-[0_0_15px_rgba(255,255,255,0.2)]"
                )} />
                <div className={cn(
                  "absolute bottom-0 right-0 w-16 h-16 border-b-[6px] border-r-[6px] rounded-br-3xl transition-colors duration-300",
                  scanStatus === 'success' ? "border-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.7)]" :
                  scanStatus === 'warning' ? "border-amber-500 shadow-[0_0_20px_rgba(245,158,11,0.7)]" :
                  scanStatus === 'error' ? "border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.7)]" :
                  scanStatus === 'detected' ? "border-primary shadow-[0_0_20px_rgba(var(--primary),0.7)]" : "border-white/50 shadow-[0_0_15px_rgba(255,255,255,0.2)]"
                )} />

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
            {!hasCameraPermission && (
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

            {/* Paused State Overlay */}
            {!isScannerActive && hasCameraPermission && (
              <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-black/80 p-8 text-center backdrop-blur-2xl transition-all duration-700">
                <div className="grid h-20 w-20 place-items-center rounded-3xl bg-white/5 ring-1 ring-white/10">
                  <Scan className="h-9 w-9 animate-pulse text-white/40" />
                </div>
                <div>
                  <p className="text-base font-semibold text-white">Scanner paused</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-white/50">
                    Resume to keep the attendance terminal live.
                  </p>
                </div>
                <Button
                  className="h-10 gap-2 rounded-xl bg-primary px-4 text-[12px] font-semibold text-primary-foreground shadow-lg shadow-primary/25 hover:bg-primary/90"
                  onClick={() => setIsScannerActive(true)}
                >
                  <RefreshCw className="h-4 w-4" /> Resume scanning
                </Button>
              </div>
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


